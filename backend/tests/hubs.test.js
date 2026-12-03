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

describe('health', () => {
  test('reports the database as up after a real ping', async () => {
    const r = await request(app).get('/api/health');
    expect(r.status).toBe(200);
    expect(r.body.db).toBe('up');
  });
});

describe('adverts', () => {
  const base = { title: 'Fresh eggs', category: 'products', description: 'Trays of 30', contact: '+260970000000' };

  test('free ads go live; paid tiers charge the wallet once and wait for approval', async () => {
    const u = await registerUser(app);
    const free = await request(app).post('/api/adverts').set(auth(u)).send(base);
    expect(free.status).toBe(201);
    expect(free.body.advert.status).toBe('active');

    const broke = await request(app).post('/api/adverts').set(auth(u)).send({ ...base, tier: 'silver' });
    expect(broke.status).toBe(402);

    await setBalance(u.user._id, 200);
    const paid = await request(app).post('/api/adverts').set(auth(u)).send({ ...base, tier: 'silver' });
    expect(paid.status).toBe(201);
    expect(paid.body.advert.status).toBe('pending');
    expect(await balanceOf(u.user._id)).toBe(50);

    const mine = await request(app).get('/api/adverts/my').set(auth(u));
    expect(mine.body.stats).toMatchObject({ active: 1, pending: 1 });

    const ok = await request(app).patch(`/api/adverts/${paid.body.advert._id}`).set(auth(admin)).send({ status: 'active' });
    expect(ok.status).toBe(200);
  });

  test('only https or own-upload image links are stored', async () => {
    const u = await registerUser(app);
    const good = await request(app).post('/api/adverts').set(auth(u)).send({ ...base, imageUrl: 'https://example.com/e.jpg' });
    expect(good.body.advert.imageUrl).toBe('https://example.com/e.jpg');
    const bad = await request(app).post('/api/adverts').set(auth(u)).send({ ...base, imageUrl: 'javascript:alert(1)' });
    expect(bad.body.advert.imageUrl).toBeNull();
  });
});

describe('construction', () => {
  test('booking totals come from the catalogue, never the client', async () => {
    const { ConstructionService } = require('../models/Construction');
    const svc = await ConstructionService.create({ code: 'PLAST', name: 'Plastering', bucket: 'finishing', price: 250 });
    const r = await request(app).post('/api/construction/bookings').send({
      type: 'booking',
      services: [{ serviceId: svc._id, quantity: 2, price: 1 }, { name: 'Custom gate' }],
      contact: { name: 'Client', phone: '+260970000000' },
      total: 1
    });
    expect(r.status).toBe(201);
    expect(r.body.booking.total).toBe(500);
    expect(r.body.reference).toMatch(/^CON/);
  });
});

describe('loans', () => {
  test('applicant details from the form are kept; unknown fields are dropped', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/finance/loans/apply').set(auth(u)).send({
      amount: 5000, termMonths: 12, purpose: 'personal',
      applicant: { surname: 'Banda', idNumber: '123456/10/1', bankName: 'Bank', role: 'admin' }
    });
    expect(r.status).toBe(201);
    expect(r.body.application.applicant).toMatchObject({ surname: 'Banda', idNumber: '123456/10/1', bankName: 'Bank' });
    expect(r.body.application.applicant.role).toBeUndefined();
  });
});
