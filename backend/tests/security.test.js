const { startDb, stopDb, getApp, registerUser, request } = require('./helpers');

let app;
beforeAll(async () => {
  await startDb();
  app = getApp();
});
afterAll(stopDb);

describe('uploads', () => {
  test('rejects an HTML file disguised as an image', async () => {
    const u = await registerUser(app);
    const r = await request(app)
      .post('/api/adverts')
      .set('Authorization', `Bearer ${u.token}`)
      .field('title', 'x').field('category', 'other').field('description', 'd').field('contact', '1')
      .attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'evil.html', contentType: 'image/png' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });

  test('accepts a real image type', async () => {
    const u = await registerUser(app);
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    const r = await request(app)
      .post('/api/adverts')
      .set('Authorization', `Bearer ${u.token}`)
      .field('title', 'x').field('category', 'other').field('description', 'd').field('contact', '1')
      .attach('image', png, { filename: 'ok.png', contentType: 'image/png' });
    expect(r.status).toBe(201);
    expect(r.body.advert.imageUrl).toMatch(/^\/uploads\/images\/.+\.png$/);
  });
});

describe('injection', () => {
  test('search treats regex metacharacters literally', async () => {
    const start = Date.now();
    const r = await request(app).get('/api/search').query({ q: '(a+)+$' });
    expect(r.status).toBeLessThan(500);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  test('operator keys are stripped from bodies', async () => {
    const r = await request(app).post('/api/partners/become').send({
      companyName: 'C', category: 'x', city: 'L', contactName: 'N', email: 'n@test.local', phone: '1',
      services: 's', status: 'accepted', $where: '1'
    });
    expect(r.status).toBe(201);
    expect(r.body.application.status).toBe('pending');
  });
});

describe('authorization', () => {
  test('non-admins cannot create institutions or TV stations', async () => {
    const u = await registerUser(app);
    const h = { Authorization: `Bearer ${u.token}` };
    expect((await request(app).post('/api/education/institutions').set(h).send({ name: 'U', type: 'college' })).status).toBe(403);
    expect((await request(app).post('/api/entertainment/tv').set(h).send({ name: 'TV' })).status).toBe(403);
  });

  test('applications/mine requires auth (no email lookup)', async () => {
    const r = await request(app).get('/api/applications/mine').query({ email: 'someone@test.local' });
    expect(r.status).toBe(401);
  });

  test('owner cannot self-activate an advert', async () => {
    const u = await registerUser(app);
    const h = { Authorization: `Bearer ${u.token}` };
    const Advert = require('../models/Advert');
    const ad = await Advert.create({ user: u.user._id, title: 't', category: 'other', description: 'd', contact: '1', tier: 'gold', status: 'pending' });
    const r = await request(app).patch(`/api/adverts/${ad._id}`).set(h).send({ status: 'active' });
    expect(r.status).toBe(403);
  });
});
