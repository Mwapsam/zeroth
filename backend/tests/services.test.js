const { startDb, stopDb, getApp, registerUser, makeAdmin, setBalance, balanceOf, request } = require('./helpers');

let app;
let admin;
beforeAll(async () => {
  await startDb();
  app = getApp();
  admin = await makeAdmin(app);
});
afterAll(stopDb);

const auth = (u) => ({ Authorization: `Bearer ${u.token}` });
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const PDF = Buffer.from('%PDF-1.4\n%%EOF\n');

describe('rentals', () => {
  test('create (frontend field names), list, filter, update, apply, favorite, delete', async () => {
    const owner = await registerUser(app);
    const create = await request(app).post('/api/rentals').set(auth(owner)).send({
      title: '2BR in Kabulonga', type: 'apartment', description: 'Nice', address: 'Plot 1', city: 'Lusaka',
      rent: 8500, bedrooms: 2, bathrooms: 1, landlordPhone: '+260970000000', pets: true, availableFrom: '2026-12-10'
    });
    expect(create.status).toBe(201);
    const id = create.body.item._id;
    expect(create.body.item.amenities.pets).toBe(true);
    expect(create.body.item.contact.phone).toBe('+260970000000');

    const list = await request(app).get('/api/rentals').query({ city: 'Lusaka', beds: 2, maxRent: 9000, pets: 'true' });
    expect(list.status).toBe(200);
    expect(list.body.items.map((r) => r._id)).toContain(id);
    expect((await request(app).get('/api/rentals').query({ maxRent: 100 })).body.items.map((r) => r._id)).not.toContain(id);
    expect((await request(app).get('/api/rentals/cities')).body.cities).toContain('Lusaka');

    const other = await registerUser(app);
    expect((await request(app).patch(`/api/rentals/${id}`).set(auth(other)).send({ rent: 1 })).status).toBe(403);
    const upd = await request(app).patch(`/api/rentals/${id}`).set(auth(owner)).send({ rent: 9000, landlord: other.user._id });
    expect(upd.status).toBe(200);
    expect(upd.body.item.rent).toBe(9000);
    expect(String(upd.body.item.landlord)).toBe(String(owner.user._id));

    const apply = await request(app).post(`/api/rentals/${id}/apply`).set(auth(other)).send({
      fullName: 'A B', phone: '0970000001', email: 'ab@test.local', idNumber: '111/11/1'
    });
    expect(apply.status).toBe(201);
    const received = await request(app).get('/api/rentals/applications/received').set(auth(owner));
    expect(received.body.applications.length).toBe(1);

    const fav = await request(app).post(`/api/rentals/${id}/favorite`).set(auth(other));
    expect(fav.body.favorited).toBe(true);
    const favs = await request(app).get('/api/rentals/favorites/mine').set(auth(other));
    expect(favs.body.items.map((r) => r._id)).toContain(id);

    expect((await request(app).delete(`/api/rentals/${id}`).set(auth(other))).status).toBe(403);
    expect((await request(app).delete(`/api/rentals/${id}`).set(auth(owner))).status).toBe(200);
  });

  test('create rejects a missing city', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/rentals').set(auth(u)).send({ title: 'x', rent: 10, address: 'a', phone: '1' });
    expect(r.status).toBe(422);
  });
});

describe('agriculture permits', () => {
  test('submit, owner-only read, seller reply requires the one-time token', async () => {
    const u = await registerUser(app);
    const sub = await request(app).post('/api/agriculture/permits').set(auth(u)).send({
      from: 'Mumbwa', to: 'Lusaka', zbsRep: 'Rep Name',
      sellers: [{ name: 'S', nrc: '1', phone: '097', animalDesc: 'Bull', village: 'V', district: 'D', province: 'P' }]
    });
    expect(sub.status).toBe(201);
    const id = sub.body.permit._id;
    expect(sub.body.permit.status).toBe('submitted');

    const stranger = await registerUser(app);
    expect((await request(app).get(`/api/agriculture/permits/${id}`).set(auth(stranger))).status).toBe(403);

    const n = await request(app).post(`/api/agriculture/permits/${id}/animals/0/notify`).set(auth(u));
    expect(n.status).toBe(200);
    expect(n.body.sent).toBe(false);
    const token = new URL(n.body.replyUrl, 'http://x').searchParams.get('token');

    const forged = await request(app).post(`/api/agriculture/permits/${id}/animals/0/reply`).send({ reply: 'yes', token: 'f'.repeat(48) });
    expect(forged.status).toBe(400);
    const ok = await request(app).post(`/api/agriculture/permits/${id}/animals/0/reply`).send({ reply: 'yes', token });
    expect(ok.status).toBe(200);
    expect(ok.body.confirmState).toBe('confirmed');
    const reused = await request(app).post(`/api/agriculture/permits/${id}/animals/0/reply`).send({ reply: 'no', token });
    expect(reused.status).toBe(400);

    const get = await request(app).get(`/api/agriculture/permits/${id}`).set(auth(u));
    expect(get.body.permit.animals[0].replyTokenHash).toBeUndefined();
  });

  test('listing accepts frontend aliases', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/agriculture').set(auth(u)).send({ name: 'Maize', price: 200, desc: 'Dry', qty: 50, category: 'grains', city: 'Chipata' });
    expect(r.status).toBe(201);
    expect(r.body.item).toMatchObject({ description: 'Dry', quantity: 50, category: 'other', location: 'Chipata' });
  });
});

describe('bets', () => {
  async function makeEvent(extra = {}) {
    const r = await request(app).post('/api/bets/events').set(auth(admin)).send({
      sport: 'football', eventName: 'A vs B', startTime: new Date(Date.now() + 3600e3).toISOString(),
      outcomes: [{ key: 'home', odds: 2 }, { key: 'away', odds: 3 }], pvpEnabled: true, ...extra
    });
    expect(r.status).toBe(201);
    return r.body.event;
  }

  test('only admins create events', async () => {
    const u = await registerUser(app);
    expect((await request(app).post('/api/bets/events').set(auth(u)).send({})).status).toBe(403);
  });

  test('company + pvp settle once and pay the right people', async () => {
    const ev = await makeEvent();
    const a = await registerUser(app);
    const b = await registerUser(app);
    const c = await registerUser(app);
    await Promise.all([setBalance(a.user._id, 100), setBalance(b.user._id, 100), setBalance(c.user._id, 100)]);

    expect((await request(app).post('/api/bets/company').set(auth(a)).send({ eventId: ev._id, pick: 'home', stake: 20 })).status).toBe(201);
    expect((await request(app).post('/api/bets/company').set(auth(b)).send({ eventId: ev._id, pick: 'away', stake: 10 })).status).toBe(201);
    // PvP: b picks away, c takes home -> matched.
    expect((await request(app).post('/api/bets/pvp').set(auth(b)).send({ eventId: ev._id, pick: 'away', stake: 30 })).body.role).toBe('initiator');
    expect((await request(app).post('/api/bets/pvp').set(auth(c)).send({ eventId: ev._id, pick: 'home', stake: 30 })).body.role).toBe('opponent');
    expect(await balanceOf(a.user._id)).toBe(80);
    expect(await balanceOf(b.user._id)).toBe(60);
    expect(await balanceOf(c.user._id)).toBe(70);

    const [s1, s2] = await Promise.all([
      request(app).post(`/api/bets/events/${ev._id}/settle`).set(auth(admin)).send({ result: 'home' }),
      request(app).post(`/api/bets/events/${ev._id}/settle`).set(auth(admin)).send({ result: 'home' })
    ]);
    expect([s1.status, s2.status]).toEqual([200, 200]);
    expect(await balanceOf(a.user._id)).toBe(120); // 80 + 20*2
    expect(await balanceOf(b.user._id)).toBe(60); // lost both
    expect(await balanceOf(c.user._id)).toBe(130); // 70 + 60 pot

    const conflict = await request(app).post(`/api/bets/events/${ev._id}/settle`).set(auth(admin)).send({ result: 'away' });
    expect(conflict.status).toBe(409);
    const hist = await request(app).get('/api/bets/history').set(auth(c));
    expect(hist.body.stats.totalWon).toBe(60);
  });

  test('cancelling an event refunds every open stake once', async () => {
    const ev = await makeEvent();
    const a = await registerUser(app);
    await setBalance(a.user._id, 50);
    await request(app).post('/api/bets/company').set(auth(a)).send({ eventId: ev._id, pick: 'home', stake: 10 });
    await request(app).post('/api/bets/pvp').set(auth(a)).send({ eventId: ev._id, pick: 'home', stake: 15 });
    expect(await balanceOf(a.user._id)).toBe(25);
    expect((await request(app).post(`/api/bets/events/${ev._id}/cancel`).set(auth(admin))).status).toBe(200);
    expect((await request(app).post(`/api/bets/events/${ev._id}/cancel`).set(auth(admin))).status).toBe(200);
    expect(await balanceOf(a.user._id)).toBe(50);
  });

  test('cancelling an unmatched pvp bet refunds once', async () => {
    const ev = await makeEvent();
    const a = await registerUser(app);
    await setBalance(a.user._id, 40);
    const bet = await request(app).post('/api/bets/pvp').set(auth(a)).send({ eventId: ev._id, pick: 'home', stake: 40 });
    const [x, y] = await Promise.all([
      request(app).post(`/api/bets/pvp/${bet.body.bet._id}/cancel`).set(auth(a)),
      request(app).post(`/api/bets/pvp/${bet.body.bet._id}/cancel`).set(auth(a))
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 404]);
    expect(await balanceOf(a.user._id)).toBe(40);
  });
});

describe('education library', () => {
  test('upload with cover, paid download requires purchase, purchase charges once and pays uploader', async () => {
    const author = await registerUser(app);
    const up = await request(app).post('/api/education/library').set(auth(author))
      .field('title', 'My Book').field('price', '50')
      .attach('pdf', PDF, { filename: 'b.pdf', contentType: 'application/pdf' })
      .attach('cover', PNG, { filename: 'c.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    expect(up.body.item.pdfUrl).toBeUndefined();
    expect(up.body.item.coverUrl).toMatch(/^\/uploads\/images\//);
    const id = up.body.item._id;

    // Direct static access to PDFs is blocked.
    const Res = require('../models/EducationResource');
    const doc = await Res.findById(id);
    expect((await request(app).get(doc.pdfUrl)).status).toBe(404);

    const buyer = await registerUser(app);
    expect((await request(app).get(`/api/education/library/${id}/download`)).status).toBe(401);
    expect((await request(app).get(`/api/education/library/${id}/download`).set(auth(buyer))).status).toBe(402);
    expect((await request(app).post(`/api/education/library/${id}/purchase`).set(auth(buyer))).status).toBe(400);

    await setBalance(buyer.user._id, 120);
    const [p1, p2] = await Promise.all([
      request(app).post(`/api/education/library/${id}/purchase`).set(auth(buyer)),
      request(app).post(`/api/education/library/${id}/purchase`).set(auth(buyer))
    ]);
    expect([p1.status, p2.status].sort()).toEqual([200, 201]);
    expect(await balanceOf(buyer.user._id)).toBe(70);
    expect(await balanceOf(author.user._id)).toBe(50);

    const dl = await request(app).get(`/api/education/library/${id}/download`).set(auth(buyer));
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(/attachment/);
  });

  test('rejects a non-PDF in the pdf field', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/education/library').set(auth(u))
      .field('title', 'x').attach('pdf', PNG, { filename: 'x.png', contentType: 'image/png' });
    expect(r.status).toBe(415);
  });
});

describe('entertainment', () => {
  test('upload media + thumbnail; non-admin uploads wait for approval', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/entertainment/items').set(auth(u))
      .field('title', 'Song').field('category', 'music')
      .attach('media', Buffer.from('ID3'), { filename: 's.mp3', contentType: 'audio/mpeg' })
      .attach('thumbnail', PNG, { filename: 't.png', contentType: 'image/png' });
    expect(r.status).toBe(201);
    expect(r.body.item.isApproved).toBe(false);
    expect(r.body.item.thumbnailUrl).toMatch(/^\/uploads\/images\//);
    const pub = await request(app).get('/api/entertainment/items');
    expect(pub.body.items.map((i) => i._id)).not.toContain(r.body.item._id);
    expect((await request(app).patch(`/api/entertainment/items/${r.body.item._id}/approve`).set(auth(admin))).status).toBe(200);
    const pub2 = await request(app).get('/api/entertainment/items');
    expect(pub2.body.items.map((i) => i._id)).toContain(r.body.item._id);
  });
});

describe('users', () => {
  test('search returns public fields only; email matches exactly', async () => {
    const me = await registerUser(app);
    const target = await registerUser(app, { fullName: 'Zebediah Phiri' });
    const byName = await request(app).get('/api/users/search').set(auth(me)).query({ q: 'zebed' });
    expect(byName.status).toBe(200);
    expect(byName.body.users.length).toBe(1);
    expect(byName.body.users[0].email).toBeUndefined();
    expect(byName.body.users[0].phone).toBeUndefined();
    const partialEmail = await request(app).get('/api/users/search').set(auth(me)).query({ q: '@test.local' });
    expect(partialEmail.body.users.length).toBe(0);
    const exact = await request(app).get('/api/users/search').set(auth(me)).query({ q: target.user.email });
    expect(exact.body.users.length).toBe(1);
    expect((await request(app).get('/api/users/search').query({ q: 'zeb' })).status).toBe(401);
  });

  test('country change syncs an empty wallet and refuses a funded one', async () => {
    const u = await registerUser(app);
    await request(app).get('/api/wallet').set(auth(u));
    const ok = await request(app).patch('/api/users/me').set(auth(u)).send({ country: 'KE' });
    expect(ok.status).toBe(200);
    const Wallet = require('../models/Wallet');
    expect((await Wallet.findOne({ user: u.user._id })).currency).toBe('KES');
    await setBalance(u.user._id, 10);
    expect((await request(app).patch('/api/users/me').set(auth(u)).send({ country: 'ZM' })).status).toBe(409);
  });

  test('admin deactivation signs the user out', async () => {
    const u = await registerUser(app);
    const r = await request(app).patch(`/api/users/admin/users/${u.user._id}/active`).set(auth(admin)).send({ active: false });
    expect(r.status).toBe(200);
    expect((await request(app).get('/api/auth/me').set(auth(u))).status).toBe(401);
  });

  test('avatar must be a safe URL', async () => {
    const u = await registerUser(app);
    expect((await request(app).patch('/api/users/me').set(auth(u)).send({ avatar: 'javascript:alert(1)' })).status).toBe(422);
  });
});

describe('messages', () => {
  test('send text, reject foreign attachments and non-string text, notify recipient', async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const ok = await request(app).post(`/api/messages/${b.user._id}`).set(auth(a)).send({ text: 'hi' });
    expect(ok.status).toBe(201);
    expect(ok.body.message.from.email).toBeUndefined();
    expect((await request(app).post(`/api/messages/${b.user._id}`).set(auth(a)).send({ text: { x: 1 } })).status).toBe(400);
    expect((await request(app).post(`/api/messages/${b.user._id}`).set(auth(a))
      .send({ attachments: [{ kind: 'image', url: 'https://evil.example/x.png' }] })).status).toBe(400);
    expect((await request(app).post('/api/messages/notanid').set(auth(a)).send({ text: 'x' })).status).toBe(404);

    const unread = await request(app).get('/api/messages/unread-count').set(auth(b));
    expect(unread.body.unread).toBe(1);
    const Notification = require('../models/Notification');
    expect(await Notification.countDocuments({ user: b.user._id, category: 'social' })).toBe(1);

    const conv = await request(app).get('/api/messages/conversations').set(auth(b));
    expect(conv.body.conversations[0].other.email).toBeUndefined();
  });

  test('attachment upload returns a usable URL', async () => {
    const a = await registerUser(app);
    const b = await registerUser(app);
    const up = await request(app).post('/api/messages/upload').set(auth(a)).attach('file', PNG, { filename: 'p.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    expect(up.body.attachment.url).toMatch(/^\/uploads\/(images|media)\//);
    const send = await request(app).post(`/api/messages/${b.user._id}`).set(auth(a)).send({ attachments: [up.body.attachment] });
    expect(send.status).toBe(201);
  });
});

describe('social + applications', () => {
  test('broadcast is reported as queued, not sent', async () => {
    const u = await registerUser(app);
    await request(app).post('/api/social/accounts').set(auth(u)).send({ platform: 'facebook', handle: 'me' });
    const r = await request(app).post('/api/social/broadcast').set(auth(u)).send({ platforms: ['facebook', 'twitter'], content: 'Hello' });
    expect(r.status).toBe(202);
    expect(r.body.sent).toBe(0);
    expect(r.body.queued).toBe(1);
    expect(r.body.skipped).toEqual(['twitter']);
  });

  test('application type alias + reviewing status alias + applicant notification', async () => {
    const u = await registerUser(app);
    const a = await request(app).post('/api/applications').set(auth(u)).send({
      type: 'share', applicantName: 'A', applicantEmail: 'a@test.local', applicantPhone: '1'
    });
    expect(a.status).toBe(201);
    expect(a.body.application.type).toBe('share-purchase');
    const s = await request(app).patch(`/api/applications/${a.body.application._id}/status`).set(auth(admin)).send({ status: 'reviewing' });
    expect(s.status).toBe(200);
    expect(s.body.application.status).toBe('under-review');
    const Notification = require('../models/Notification');
    expect(await Notification.countDocuments({ user: u.user._id, category: 'application' })).toBe(1);
  });
});

describe('prohire', () => {
  test('apply stores documents privately; booking requests are applications', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/prohire/apply').set(auth(u))
      .field('fullName', 'Jane Pro').field('phone', '+260971111111').field('category', 'plumber')
      .field('occasions', 'weddings').field('occasions', 'funerals')
      .attach('id', PNG, { filename: 'id.png', contentType: 'image/png' })
      .attach('certificate', PDF, { filename: 'c.pdf', contentType: 'application/pdf' });
    expect(r.status).toBe(201);
    expect(r.body.reference).toMatch(/^PROH-/);
    const Application = require('../models/Application');
    const app1 = await Application.findById(r.body.application._id);
    expect(app1.data.documents.id).toBeTruthy();
    expect(app1.data.occasions).toEqual(['weddings', 'funerals']);
    expect((await request(app).get(`/uploads/kyc/${app1.data.documents.id}`)).status).toBe(404);

    const bad = await request(app).post('/api/prohire/apply').field('fullName', 'X');
    expect(bad.status).toBe(422);

    const listing = await request(app).post('/api/prohire').set(auth(u))
      .send({ title: 'Jane Pro', category: 'plumber', specialty: 'Pipes', price: 100, unit: 'hour', city: 'lusaka', lat: -15.4, lng: 28.3 });
    expect(listing.status).toBe(201);
    expect(listing.body.item.specialty).toBe('Pipes');

    const book = await request(app).post('/api/applications').set(auth(u))
      .send({ type: 'prohire-booking', applicantName: 'Client', applicantPhone: '+260972222222', data: { proId: listing.body.item._id } });
    expect(book.status).toBe(201);
  });
});

describe('rentals image link', () => {
  test('an https image link is kept when no file is uploaded; other schemes are dropped', async () => {
    const u = await registerUser(app);
    const base = { title: 'Flat', address: '1 Road', city: 'Lusaka', rent: 100, contactPhone: '+260970000000' };
    const ok = await request(app).post('/api/rentals').set(auth(u)).send({ ...base, imageUrl: 'https://example.com/a.jpg' });
    expect(ok.status).toBe(201);
    expect(ok.body.item.images).toEqual(['https://example.com/a.jpg']);
    const js = await request(app).post('/api/rentals').set(auth(u)).send({ ...base, imageUrl: 'javascript:alert(1)' });
    expect(js.body.item.images).toEqual([]);
  });
});
