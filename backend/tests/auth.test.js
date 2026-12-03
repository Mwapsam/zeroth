const { startDb, stopDb, getApp, registerUser, request } = require('./helpers');

let app;
beforeAll(async () => {
  await startDb();
  app = getApp();
});
afterAll(stopDb);

describe('auth', () => {
  test('register + login + me', async () => {
    const email = `alice${Date.now()}@test.local`;
    const reg = await request(app).post('/api/auth/register')
      .send({ identifier: email, password: 'password123', country: 'ZM' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.body.user.refreshTokens).toBeUndefined();

    const login = await request(app).post('/api/auth/login').send({ identifier: email, password: 'password123' });
    expect(login.status).toBe(200);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.wallet.currency).toBe('ZMW');
  });

  test('rejects short passwords', async () => {
    const r = await request(app).post('/api/auth/register')
      .send({ identifier: 'short@test.local', password: 'abc123', country: 'ZM' });
    expect(r.status).toBe(422);
  });

  test('blocks NoSQL operator injection in login', async () => {
    await registerUser(app);
    const r = await request(app).post('/api/auth/login')
      .send({ identifier: { $ne: null }, password: 'password123' });
    expect([400, 401, 422]).toContain(r.status);
    expect(r.body.accessToken).toBeUndefined();
  });

  test('refresh rotates and detects reuse', async () => {
    const u = await registerUser(app);
    const r1 = await request(app).post('/api/auth/refresh').send({ refreshToken: u.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(u.refreshToken);

    // Re-using the old token revokes everything, including the new one.
    const reuse = await request(app).post('/api/auth/refresh').send({ refreshToken: u.refreshToken });
    expect(reuse.status).toBe(401);
    const after = await request(app).post('/api/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(after.status).toBe(401);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${r1.body.accessToken}`);
    expect(me.status).toBe(401);
  });

  test('logout all invalidates access tokens', async () => {
    const u = await registerUser(app);
    const out = await request(app).post('/api/auth/logout').set('Authorization', `Bearer ${u.token}`).send({ all: true });
    expect(out.status).toBe(200);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${u.token}`);
    expect(me.status).toBe(401);
  });

  test('forgot + reset password', async () => {
    const User = require('../models/User');
    const { hashToken } = require('../utils/token');
    const u = await registerUser(app);
    const email = u.user.email;
    const f = await request(app).post('/api/auth/forgot-password').send({ identifier: email });
    expect(f.status).toBe(200);

    // Simulate the emailed link: set a known token.
    const token = 'c'.repeat(64);
    await User.updateOne({ email }, { $set: { passwordReset: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60000) } } });
    const reset = await request(app).post('/api/auth/reset-password').send({ token, newPassword: 'newpassword456' });
    expect(reset.status).toBe(200);

    const oldSession = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${u.token}`);
    expect(oldSession.status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ identifier: email, password: 'newpassword456' });
    expect(login.status).toBe(200);
    const again = await request(app).post('/api/auth/reset-password').send({ token, newPassword: 'another789xx' });
    expect(again.status).toBe(400);
  });
});
