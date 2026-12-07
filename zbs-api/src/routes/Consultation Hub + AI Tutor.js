const router = require('express').Router();
const db = require('../db');
const { requireAuth } = require('../middleware');
const { bad } = require('../utils');

/* -------------------------- CONSULTATION HUB ------------------------ */

router.post('/consultations', requireAuth, (req, res, next) => {
  try {
    const { topic, notes, scheduledAt, durationMin = 30, price = 0 } = req.body || {};
    if (!topic) throw bad('Topic is required');
    const info = db.prepare(`
      INSERT INTO consultations (user_id, topic, notes, scheduled_at, duration_min, price)
      VALUES (?,?,?,?,?,?)
    `).run(req.user.id, topic, notes || null, scheduledAt || null, Number(durationMin) || 30, Number(price) || 0);
    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, status: 'pending' } });
  } catch (e) { next(e); }
});

router.get('/consultations/mine', requireAuth, (req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM consultations WHERE user_id = ? ORDER BY id DESC').all(req.user.id) });
});

/* ------------------------------ AI TUTOR ---------------------------- */

router.post('/tutor/sessions', requireAuth, (req, res, next) => {
  try {
    const { subject, topic, level, message } = req.body || {};
    if (!subject) throw bad('Subject is required');
    const info = db.prepare(`
      INSERT INTO tutor_sessions (user_id, subject, topic, level, message)
      VALUES (?,?,?,?,?)
    `).run(req.user.id, subject, topic || null, level || null, message || null);
    res.status(201).json({
      ok: true,
      data: {
        id: info.lastInsertRowid,
        status: 'open',
        reply: `A ZBS tutor for "${subject}" will reach out shortly. You can also try the AI assistant for an instant answer.`,
      },
    });
  } catch (e) { next(e); }
});

router.get('/tutor/sessions/mine', requireAuth, (req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM tutor_sessions WHERE user_id = ? ORDER BY id DESC').all(req.user.id) });
});

module.exports = router;