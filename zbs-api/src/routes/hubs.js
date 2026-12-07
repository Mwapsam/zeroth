/**
 * routes/hub.js — unified hub router
 *
 * Mount:   app.use('/api', require('./routes/hub'));
 *
 * Serves both API generations off the same SQLite tables:
 *   /api/hubs/...                    — v1 (envelope { ok, data }, status transitions, wallet orders)
 *   /api/<legacy path>/...           — legacy CRUD shim ({ data, meta }), per LEGACY_COLLECTIONS
 *
 * Extra exports:
 *   .HUB_KINDS            — catalogue (extend as new kinds appear)
 *   .LEGACY_COLLECTIONS   — mount path → { path, hub, kind }
 *   .migrateLegacyHubs(x) — x = JSON object or path to JSON file; one-shot import
 *
 * The file also runs the migrator if invoked directly:
 *   node routes/hub.js ./old-db.json
 */
'use strict';

const express = require('express');
const fs = require('fs');
const db = require('../db');
const { requireAuth, optionalAuth } = require('../middleware');
const { debitWallet } = require('../services/wallet');
const { bad, ref, parseJSON, round2, clampInt } = require('../utils');

/* ============================================================================
 * 1. Catalogue
 * ========================================================================== */

const HUB_KINDS = {
  agriculture: ['produce', 'livestock', 'inputs', 'equipment', 'services', 'order', 'permit'],
  market: ['electronics', 'fashion', 'home', 'vehicles', 'services', 'product', 'order'],
  education: ['course', 'scholarship', 'institution', 'material', 'enrollment'],
  prohire: ['plumber', 'electrician', 'builder', 'designer', 'mechanic', 'other', 'worker', 'job'],
  construction: ['survey', 'architecture', 'materials', 'contractor', 'service', 'request'],
  social: ['group', 'event', 'cause', 'post'],
  chess: ['tournament', 'club', 'lesson', 'entry'],
  // hubs that previously lived only in the JSON blob
  financial: ['loan', 'application'],
  brokerage: ['order'],
  entertainment: ['cartoon', 'music', 'movie', 'sport', 'tvstation'],
  betting: ['event', 'bet'],
  etf: ['asset', 'order'],
  rental: ['property', 'booking'],
  consultation: ['expert', 'booking'],
};

const LEGACY_COLLECTIONS = {
  '/agriculture/products':     { path: 'agriculture.products',     hub: 'agriculture',   kind: 'produce' },
  '/agriculture/orders':       { path: 'agriculture.orders',       hub: 'agriculture',   kind: 'order' },
  '/agriculture/permits':      { path: 'agriculture.permits',      hub: 'agriculture',   kind: 'permit' },
  '/financial/loans':          { path: 'financial.loans',          hub: 'financial',     kind: 'loan' },
  '/financial/applications':   { path: 'financial.applications',   hub: 'financial',     kind: 'application' },
  '/brokerage/orders':         { path: 'brokerage.orders',         hub: 'brokerage',     kind: 'order' },
  '/entertainment/cartoons':   { path: 'entertainment.cartoons',   hub: 'entertainment', kind: 'cartoon' },
  '/entertainment/music':      { path: 'entertainment.music',      hub: 'entertainment', kind: 'music' },
  '/entertainment/movies':     { path: 'entertainment.movies',     hub: 'entertainment', kind: 'movie' },
  '/entertainment/sports':     { path: 'entertainment.sports',     hub: 'entertainment', kind: 'sport' },
  '/entertainment/tvstations': { path: 'entertainment.tvStations', hub: 'entertainment', kind: 'tvstation' },
  '/education/courses':        { path: 'education.courses',        hub: 'education',     kind: 'course' },
  '/education/enrollments':    { path: 'education.enrollments',    hub: 'education',     kind: 'enrollment' },
  '/betting/events':           { path: 'betting.events',           hub: 'betting',       kind: 'event' },
  '/betting/bets':             { path: 'betting.bets',             hub: 'betting',       kind: 'bet' },
  '/etf/assets':               { path: 'etf.assets',               hub: 'etf',           kind: 'asset' },
  '/etf/orders':               { path: 'etf.orders',               hub: 'etf',           kind: 'order' },
  '/chess/tournaments':        { path: 'chess.tournaments',        hub: 'chess',         kind: 'tournament' },
  '/chess/entries':            { path: 'chess.entries',            hub: 'chess',         kind: 'entry' },
  '/rental/properties':        { path: 'rental.properties',        hub: 'rental',        kind: 'property' },
  '/rental/bookings':          { path: 'rental.bookings',          hub: 'rental',        kind: 'booking' },
  '/market/products':          { path: 'market.products',          hub: 'market',        kind: 'product' },
  '/market/orders':            { path: 'market.orders',            hub: 'market',        kind: 'order' },
  '/consultation/experts':     { path: 'consultation.experts',     hub: 'consultation',  kind: 'expert' },
  '/consultation/bookings':    { path: 'consultation.bookings',    hub: 'consultation',  kind: 'booking' },
  '/prohire/workers':          { path: 'prohire.workers',          hub: 'prohire',       kind: 'worker' },
  '/prohire/jobs':             { path: 'prohire.jobs',             hub: 'prohire',       kind: 'job' },
  '/construction/services':    { path: 'construction.services',    hub: 'construction',  kind: 'service' },
  '/construction/requests':    { path: 'construction.requests',    hub: 'construction',  kind: 'request' },
  '/social/posts':             { path: 'social.posts',             hub: 'social',        kind: 'post' },
};

/* ============================================================================
 * 2. Store internals (SQLite is the single source of truth)
 * ========================================================================== */

const hydrate = (r) => r && { ...r, meta: parseJSON(r.meta, {}) };

function assertHub(hub) {
  const kinds = HUB_KINDS[hub];
  if (!kinds) throw bad('Unknown hub', 404);
  return kinds;
}

function assertKind(hub, kind) {
  const kinds = assertHub(hub);
  if (!kinds.includes(kind)) throw bad(`kind must be one of: ${kinds.join(', ')}`);
}

function where({ hub, kind, q, status } = {}) {
  const clauses = [];
  const args = [];
  if (hub)    { clauses.push('hub = ?');    args.push(hub); }
  if (status) { clauses.push('status = ?'); args.push(status); }
  if (kind)   { clauses.push('kind = ?');   args.push(kind); }
  if (q) {
    clauses.push('(title LIKE ? OR description LIKE ?)');
    args.push(`%${q}%`, `%${q}%`);
  }
  return { sql: clauses.length ? clauses.join(' AND ') : '1=1', args };
}

function catalogue() {
  return Object.entries(HUB_KINDS).map(([hub, kinds]) => ({
    hub,
    kinds,
    count: db.prepare(
      "SELECT COUNT(*) AS n FROM hub_items WHERE hub = ? AND status = 'active'"
    ).get(hub).n,
  }));
}

function listItems({ hub, kind, q, limit, offset, status = 'active' } = {}) {
  const lim = clampInt(limit, 1, 1000) || 20;
  const off = Math.max(0, parseInt(offset, 10) || 0);
  const { sql, args } = where({ hub, kind, q, status });

  const rows = db.prepare(
    `SELECT * FROM hub_items WHERE ${sql} ORDER BY featured DESC, id DESC LIMIT ? OFFSET ?`
  ).all(...args, lim, off);

  const total = db.prepare(
    `SELECT COUNT(*) AS n FROM hub_items WHERE ${sql}`
  ).get(...args).n;

  return { rows: rows.map(hydrate), total, limit: lim, offset: off };
}

function getItem(id, { hub, kind, status } = {}) {
  const { sql, args } = where({ hub, kind, status });
  const row = db.prepare(`SELECT * FROM hub_items WHERE id = ? AND ${sql}`).get(id, ...args);
  return row ? hydrate(row) : null;
}

function createItem({
  hub, kind, title, description, price = 0, imageUrl, location,
  ownerId = null, status = 'pending', featured = 0, meta = {},
}) {
  assertKind(hub, kind);
  if (!title) throw bad('Title is required');

  const info = db.prepare(`
    INSERT INTO hub_items
      (hub, kind, title, description, price, image_url, location, owner_id, status, featured, meta)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    hub, kind, title, description || null, round2(price),
    imageUrl || null, location || null, ownerId, status, featured,
    JSON.stringify(meta || {})
  );

  return getItem(info.lastInsertRowid);
}

function ownedOrAdmin(id, user) {
  const row = db.prepare('SELECT * FROM hub_items WHERE id = ?').get(id);
  if (!row) throw bad('Item not found', 404);
  if (row.owner_id && row.owner_id !== user.id && user.role !== 'admin') {
    throw bad('Forbidden', 403);
  }
  return row;
}

function updateItem(id, patch, user) {
  const row = ownedOrAdmin(id, user);
  const kind = patch.kind ?? row.kind;
  assertKind(row.hub, kind);

  db.prepare(`
    UPDATE hub_items
       SET kind = ?, title = ?, description = ?, price = ?,
           image_url = ?, location = ?, meta = ?
     WHERE id = ?
  `).run(
    kind,
    patch.title ?? row.title,
    patch.description ?? row.description,
    patch.price != null ? round2(patch.price) : row.price,
    patch.imageUrl ?? row.image_url,
    patch.location ?? row.location,
    patch.meta ? JSON.stringify(patch.meta) : row.meta,
    id
  );

  return getItem(id);
}

function deleteItem(id, user) {
  ownedOrAdmin(id, user);
  db.prepare('DELETE FROM hub_items WHERE id = ?').run(id);
  return { id, deleted: true };
}

/* ============================================================================
 * 3. Router + shared order transaction
 * ========================================================================== */

const router = express.Router();

const placeOrder = db.transaction(({ user, hub, item, qty, payWith }) => {
  const total = round2(item.price * qty);
  const reference = ref('ORD');
  const paid = payWith === 'wallet' && total > 0;

  db.prepare(`
    INSERT INTO orders (user_id, hub, item_id, title, quantity, unit_price, total, status, reference)
    VALUES (?,?,?,?,?,?,?,?,?)
  `).run(user.id, hub, item.id, item.title, qty, item.price, total, paid ? 'paid' : 'pending', reference);

  if (paid) {
    debitWallet(user.id, total, {
      type: 'payment', reference, description: `Order — ${item.title}`,
    });
  }

  return { reference, total, status: paid ? 'paid' : 'pending' };
});

/* ============================================================================
 * 4. v1 API — mounted under /hubs
 * ========================================================================== */

const v1 = express.Router();

/* GET /api/hubs — catalogue + active counts */
v1.get('/', (_req, res) => {
  res.json({ ok: true, data: catalogue() });
});

/* GET /api/hubs/orders/mine — declared before /:hub/... for clarity */
v1.get('/orders/mine', requireAuth, (req, res) => {
  res.json({
    ok: true,
    data: db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id),
  });
});

/* GET /api/hubs/:hub/items?kind=&q=&limit=&offset= */
v1.get('/:hub/items', (req, res, next) => {
  try {
    const { hub } = req.params;
    assertHub(hub);
    const { kind, q } = req.query;
    if (kind) assertKind(hub, kind);

    const { rows, total, limit, offset } = listItems({
      hub, kind, q, limit: req.query.limit, offset: req.query.offset,
    });

    res.json({ ok: true, data: rows, meta: { total, limit, offset } });
  } catch (e) { next(e); }
});

/* GET /api/hubs/:hub/items/:id */
v1.get('/:hub/items/:id', optionalAuth, (req, res, next) => {
  try {
    assertHub(req.params.hub);
    const item = getItem(req.params.id, { hub: req.params.hub });
    if (!item) throw bad('Item not found', 404);

    db.prepare('UPDATE hub_items SET views = views + 1 WHERE id = ?').run(item.id);
    res.json({ ok: true, data: item });
  } catch (e) { next(e); }
});

/* POST /api/hubs/:hub/items */
v1.post('/:hub/items', requireAuth, (req, res, next) => {
  try {
    const { hub } = req.params;
    const kinds = assertHub(hub);

    const {
      kind = kinds[0], title, description, price = 0,
      imageUrl, location, meta = {},
    } = req.body || {};

    const item = createItem({
      hub, kind, title, description, price, imageUrl, location, meta,
      ownerId: req.user.id,
      status: req.user.role === 'admin' ? 'active' : 'pending',
    });

    res.status(201).json({ ok: true, data: item });
  } catch (e) { next(e); }
});

/* PUT /api/hubs/:hub/items/:id — parity with legacy PUT */
v1.put('/:hub/items/:id', requireAuth, (req, res, next) => {
  try {
    assertHub(req.params.hub);
    if (!getItem(req.params.id, { hub: req.params.hub })) throw bad('Item not found', 404);

    res.json({ ok: true, data: updateItem(req.params.id, req.body || {}, req.user) });
  } catch (e) { next(e); }
});

/* DELETE /api/hubs/:hub/items/:id — parity with legacy DELETE */
v1.delete('/:hub/items/:id', requireAuth, (req, res, next) => {
  try {
    assertHub(req.params.hub);
    if (!getItem(req.params.id, { hub: req.params.hub })) throw bad('Item not found', 404);

    res.json({ ok: true, data: deleteItem(req.params.id, req.user) });
  } catch (e) { next(e); }
});

/* POST /api/hubs/:hub/items/:id/order { quantity, payWith: 'wallet'|'cash' } */
v1.post('/:hub/items/:id/order', requireAuth, (req, res, next) => {
  try {
    const { hub } = req.params;
    assertHub(hub);

    const item = getItem(req.params.id, { hub, status: 'active' });
    if (!item) throw bad('Item not found', 404);

    const qty = Math.max(1, parseInt(req.body?.quantity, 10) || 1);

    res.status(201).json({
      ok: true,
      data: placeOrder({ user: req.user, hub, item, qty, payWith: req.body?.payWith }),
    });
  } catch (e) { next(e); }
});

router.use('/hubs', v1);

/* ============================================================================
 * 5. Legacy CRUD shim — mounted at each original path
 * ========================================================================== */

const toLegacy = (row) => {
  const meta = row.meta || {};
  const body = meta.legacy && typeof meta.legacy === 'object' ? meta.legacy : {};
  return {
    ...body,
    id: String(row.id),
    ownerId: row.owner_id ?? null,
    createdAt: meta.createdAt ?? null,
    updatedAt: meta.updatedAt ?? null,
    title: row.title,
    description: row.description,
    price: row.price,
    imageUrl: row.image_url,
    location: row.location,
  };
};

function legacyCrud(mountPath, { readOnly = false } = {}) {
  const target = LEGACY_COLLECTIONS[mountPath];
  if (!target) throw new Error(`No legacy mapping registered for ${mountPath}`);
  const { hub, kind } = target;

  const r = express.Router();

  r.get('/', (req, res, next) => {
    try {
      const { rows } = listItems({
        hub, kind, q: req.query.q, limit: 500, offset: req.query.offset,
      });
      res.json({ data: rows.map(toLegacy), meta: { total: rows.length } });
    } catch (e) { next(e); }
  });

  r.get('/:id', (req, res, next) => {
    try {
      const row = getItem(req.params.id, { hub, kind });
      if (!row) throw bad('Not found', 404);
      res.json({ data: toLegacy(row) });
    } catch (e) { next(e); }
  });

  if (!readOnly) {
    r.post('/', optionalAuth, (req, res, next) => {
      try {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const row = createItem({
          hub, kind,
          title: body.title || body.name || '(untitled)',
          description: body.description,
          price: body.price ?? 0,
          imageUrl: body.imageUrl ?? body.image_url,
          location: body.location,
          ownerId: req.user?.id ?? null,
          status: 'active',          // legacy collections published immediately
          meta: { legacy: body, createdAt: new Date().toISOString() },
        });
        res.status(201).json({ data: toLegacy(row) });
      } catch (e) { next(e); }
    });

    r.put('/:id', requireAuth, (req, res, next) => {
      try {
        const row = getItem(req.params.id, { hub, kind });
        if (!row) throw bad('Not found', 404);

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const meta = { ...(row.meta || {}) };
        meta.legacy = { ...(meta.legacy || {}), ...body };
        meta.updatedAt = new Date().toISOString();

        const updated = updateItem(req.params.id, {
          title: body.title ?? row.title,
          description: body.description ?? row.description,
          price: body.price ?? row.price,
          imageUrl: body.imageUrl ?? row.image_url,
          location: body.location ?? row.location,
          meta,
        }, req.user);

        res.json({ data: toLegacy(updated) });
      } catch (e) { next(e); }
    });

    r.delete('/:id', requireAuth, (req, res, next) => {
      try {
        const row = getItem(req.params.id, { hub, kind });
        if (!row) throw bad('Not found', 404);
        deleteItem(req.params.id, req.user);
        res.json({ data: toLegacy(row), deleted: true });
      } catch (e) { next(e); }
    });
  }

  router.use(mountPath, r);
}

for (const mountPath of Object.keys(LEGACY_COLLECTIONS)) {
  legacyCrud(mountPath);
}

/* ============================================================================
 * 6. Migration — JSON blob → hub_items
 * ========================================================================== */

/**
 * Import every legacy collection from an old JSON snapshot into hub_items.
 * Idempotent only in the sense of "don't run twice" — no dedup. Call once.
 *
 * @param {object|string} rawDb  parsed JSON object, or path to the JSON file
 * @returns {number} number of documents migrated
 */
function migrateLegacyHubs(rawDb) {
  const raw = typeof rawDb === 'string'
    ? JSON.parse(fs.readFileSync(rawDb, 'utf8'))
    : rawDb;

  let n = 0;

  const run = db.transaction(() => {
    for (const [mount, { path, hub, kind }] of Object.entries(LEGACY_COLLECTIONS)) {
      let node = raw;
      for (const p of path.split('.')) node = node?.[p];
      if (!Array.isArray(node)) continue;

      for (const doc of node) {
        createItem({
          hub, kind,
          title: doc.title || doc.name || '(untitled)',
          description: doc.description,
          price: doc.price ?? 0,
          imageUrl: doc.imageUrl ?? doc.image_url,
          location: doc.location,
          ownerId: doc.ownerId ?? null,
          status: 'active',
          meta: {
            legacy: doc,
            createdAt: doc.createdAt || new Date().toISOString(),
            migratedFrom: mount,
          },
        });
        n++;
      }
    }
  });

  run();
  return n;
}

/* ============================================================================
 * 7. Exports (also runnable as a migration script)
 * ========================================================================== */

module.exports = router;
module.exports.HUB_KINDS = HUB_KINDS;
module.exports.LEGACY_COLLECTIONS = LEGACY_COLLECTIONS;
module.exports.migrateLegacyHubs = migrateLegacyHubs;

if (require.main === module) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: node routes/hub.js <old-db.json>');
    process.exit(1);
  }
  const count = migrateLegacyHubs(file);
  console.log(`migrated ${count} legacy hub documents into hub_items`);
}