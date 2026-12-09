const { startDb, stopDb, getApp, registerUser, request } = require('./helpers');

let app;
beforeAll(async () => {
  await startDb();
  app = getApp();
});
afterAll(stopDb);

const auth = (u) => ({ Authorization: `Bearer ${u.token}` });
// 1x1 transparent PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('product images', () => {
  let a; let b; let pid;
  beforeAll(async () => {
    const User = require('../models/User');
    a = await registerUser(app);
    b = await registerUser(app);
    await User.updateMany({ _id: { $in: [a.user._id, b.user._id] } }, { role: 'vendor' });
    const shop = await request(app).post('/api/market').set(auth(a))
      .send({ type: 'shop', name: 'Photo shop', category: 'grocery', address: 'Cairo Rd, Lusaka', lat: -15.4, lng: 28.3 });
    const p = await request(app).post('/api/market').set(auth(a))
      .send({ type: 'product', shopId: shop.body.shop._id, name: 'Maize', price: 5, stock: 10, imageUrl: 'https://cdn.example.com/maize.jpg' });
    expect(p.status).toBe(201);
    expect(p.body.product.images).toEqual(['https://cdn.example.com/maize.jpg']);
    pid = p.body.product._id;
  });

  test('an unsafe image link is ignored on create', async () => {
    const shop = await request(app).post('/api/market').set(auth(b))
      .send({ type: 'shop', name: 'B shop', category: 'grocery', address: 'Main St, Kitwe', lat: -12.8, lng: 28.2 });
    const p = await request(app).post('/api/market').set(auth(b))
      .send({ type: 'product', shopId: shop.body.shop._id, name: 'Beans', price: 5, stock: 1, imageUrl: 'javascript:alert(1)' });
    expect(p.status).toBe(201);
    expect(p.body.product.images).toEqual([]);
  });

  test('the owner can upload photos; others cannot', async () => {
    const other = await request(app).post(`/api/market/products/${pid}/images`).set(auth(b)).attach('images', PNG, 'x.png');
    expect(other.status).toBe(404);

    const ok = await request(app).post(`/api/market/products/${pid}/images`).set(auth(a))
      .attach('images', PNG, 'one.png').attach('images', PNG, 'two.png');
    expect(ok.status).toBe(201);
    expect(ok.body.product.images).toHaveLength(3);
    expect(ok.body.images[0]).toMatch(/^\/uploads\/images\/[\w.-]+\.png$/);
  });

  test('a product never holds more than 5 images', async () => {
    const r = await request(app).post(`/api/market/products/${pid}/images`).set(auth(a))
      .attach('images', PNG, 'c.png').attach('images', PNG, 'd.png').attach('images', PNG, 'e.png');
    expect(r.status).toBe(409);
    const two = await request(app).post(`/api/market/products/${pid}/images`).set(auth(a))
      .attach('images', PNG, 'c.png').attach('images', PNG, 'd.png');
    expect(two.status).toBe(201);
    expect(two.body.product.images).toHaveLength(5);
  });

  test('non-image files are rejected', async () => {
    const r = await request(app).post(`/api/market/products/${pid}/images`).set(auth(a))
      .attach('images', Buffer.from('<script>alert(1)</script>'), { filename: 'x.html', contentType: 'text/html' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(r.status).toBeLessThan(500);
  });
});
