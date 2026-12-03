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

describe('wallet', () => {
  test('deposit stays pending until an admin approves it, exactly once', async () => {
    const u = await registerUser(app);
    const dep = await request(app).post('/api/wallet/deposit').set(auth(u)).send({ amount: 100, provider: 'mtn' });
    expect(dep.status).toBe(202);
    expect(dep.body.transaction.status).toBe('pending');
    expect(await balanceOf(u.user._id)).toBe(0);

    // Users cannot approve their own deposit.
    const self = await request(app).post(`/api/wallet/admin/transactions/${dep.body.transaction._id}/approve`).set(auth(u));
    expect(self.status).toBe(403);

    const ok = await request(app).post(`/api/wallet/admin/transactions/${dep.body.transaction._id}/approve`).set(auth(admin));
    expect(ok.status).toBe(200);
    expect(await balanceOf(u.user._id)).toBe(100);

    const twice = await request(app).post(`/api/wallet/admin/transactions/${dep.body.transaction._id}/approve`).set(auth(admin));
    expect(twice.status).toBe(409);
    expect(await balanceOf(u.user._id)).toBe(100);
  });

  test('withdraw holds funds; reject returns them', async () => {
    const u = await registerUser(app);
    await setBalance(u.user._id, 50);
    const w = await request(app).post('/api/wallet/withdraw').set(auth(u)).send({ amount: 30 });
    expect(w.status).toBe(202);
    expect(await balanceOf(u.user._id)).toBe(20);
    const over = await request(app).post('/api/wallet/withdraw').set(auth(u)).send({ amount: 30 });
    expect(over.status).toBe(400);
    const rej = await request(app).post(`/api/wallet/admin/transactions/${w.body.transaction._id}/reject`).set(auth(admin));
    expect(rej.status).toBe(200);
    expect(await balanceOf(u.user._id)).toBe(50);
  });

  test('concurrent debits never overdraw', async () => {
    const u = await registerUser(app);
    await setBalance(u.user._id, 100);
    const results = await Promise.all(
      Array.from({ length: 20 }, () => request(app).post('/api/wallet/withdraw').set(auth(u)).send({ amount: 10 }))
    );
    const okCount = results.filter((r) => r.status === 202).length;
    expect(okCount).toBe(10);
    expect(await balanceOf(u.user._id)).toBe(0);
  });
});

describe('payments', () => {
  test('external payment is pending; wallet payment refunds exactly once', async () => {
    const u = await registerUser(app);
    const ext = await request(app).post('/api/payments').set(auth(u)).send({ amount: 40, method: 'mtn', purpose: 'wallet-topup' });
    expect(ext.status).toBe(202);
    expect(await balanceOf(u.user._id)).toBe(0);
    const conf = await request(app).post(`/api/payments/${ext.body.payment._id}/confirm`).set(auth(admin));
    expect(conf.status).toBe(200);
    expect(await balanceOf(u.user._id)).toBe(40);

    const pay = await request(app).post('/api/payments').set(auth(u)).send({ amount: 15, method: 'wallet', purpose: 'order' });
    expect(pay.status).toBe(201);
    expect(await balanceOf(u.user._id)).toBe(25);

    const [r1, r2] = await Promise.all([
      request(app).post(`/api/payments/${pay.body.payment._id}/refund`).set(auth(admin)),
      request(app).post(`/api/payments/${pay.body.payment._id}/refund`).set(auth(admin))
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
    expect(await balanceOf(u.user._id)).toBe(40);
  });

  test('refunding an external (non-wallet) payment does not mint wallet money', async () => {
    const u = await registerUser(app);
    const ext = await request(app).post('/api/payments').set(auth(u)).send({ amount: 70, method: 'airtel', purpose: 'order' });
    await request(app).post(`/api/payments/${ext.body.payment._id}/confirm`).set(auth(admin));
    const r = await request(app).post(`/api/payments/${ext.body.payment._id}/refund`).set(auth(admin));
    expect(r.status).toBe(200);
    expect(await balanceOf(u.user._id)).toBe(0);
  });
});

describe('shares', () => {
  test('completing an application charges once and issues shares once', async () => {
    const ShareHolding = require('../models/ShareHolding');
    const u = await registerUser(app);
    await setBalance(u.user._id, 1000);
    const apply = await request(app).post('/api/shares/apply').set(auth(u)).send({
      fullName: 'T U', nrc: '123/45/1', country: 'ZM', phone: '0970000000', email: 'tu@test.local',
      company: 'ZBS Limited', quantity: 10, paymentMethod: 'wallet'
    });
    expect(apply.status).toBe(201);
    const id = apply.body.application._id;
    const total = apply.body.application.totalAmount;

    const [a, b] = await Promise.all([
      request(app).patch(`/api/shares/applications/${id}`).set(auth(admin)).send({ status: 'completed' }),
      request(app).patch(`/api/shares/applications/${id}`).set(auth(admin)).send({ status: 'completed' })
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await balanceOf(u.user._id)).toBe(1000 - total);
    const h = await ShareHolding.findOne({ user: u.user._id });
    expect(h.shares).toBe(10);
  });

  test('completion with insufficient funds does not complete', async () => {
    const u = await registerUser(app);
    const apply = await request(app).post('/api/shares/apply').set(auth(u)).send({
      fullName: 'T U', nrc: '1', country: 'ZM', phone: '1', email: 'x@test.local',
      company: 'ZBS Limited', quantity: 10, paymentMethod: 'wallet'
    });
    const r = await request(app).patch(`/api/shares/applications/${apply.body.application._id}`).set(auth(admin)).send({ status: 'completed' });
    expect(r.status).toBe(400);
    const ShareApplication = require('../models/ShareApplication');
    expect((await ShareApplication.findById(apply.body.application._id)).status).toBe('pending');
  });
});

describe('etf', () => {
  test('buy and sell keep money and holdings consistent', async () => {
    const { ETFCompany } = require('../models/ETF');
    await ETFCompany.create({ symbol: 'TST', name: 'Test Co', exchange: 'LUSE', price: 10 });
    const u = await registerUser(app);
    await setBalance(u.user._id, 200);

    const buy = await request(app).post('/api/etf/buy').set(auth(u)).send({ symbol: 'TST', shares: 5 });
    expect(buy.status).toBe(200);
    const afterBuy = await balanceOf(u.user._id);
    expect(afterBuy).toBeLessThan(150);

    const sells = await Promise.all([
      request(app).post('/api/etf/sell').set(auth(u)).send({ symbol: 'TST', shares: 5 }),
      request(app).post('/api/etf/sell').set(auth(u)).send({ symbol: 'TST', shares: 5 })
    ]);
    expect(sells.map((s) => s.status).sort()).toEqual([200, 400]);
    const User = require('../models/User');
    const user = await User.findById(u.user._id);
    expect(user.etfHoldings.length).toBe(0);
  });
});

describe('market orders', () => {
  test('prices come from the catalogue and stock cannot go negative', async () => {
    const HardwareItem = require('../models/HardwareItem');
    const item = await HardwareItem.create({ name: 'Cement', category: 'build', price: 100, stock: 1 });
    const u = await registerUser(app);
    await setBalance(u.user._id, 500);

    const o = await request(app).post('/api/market/orders').set(auth(u)).send({
      items: [{ item: item._id, price: 1, quantity: 1 }], total: 1, paymentMethod: 'wallet'
    });
    expect(o.status).toBe(201);
    expect(o.body.order.total).toBe(100);
    expect(await balanceOf(u.user._id)).toBe(400);

    const o2 = await request(app).post('/api/market/orders').set(auth(u)).send({ items: [{ item: item._id, quantity: 1 }], paymentMethod: 'wallet' });
    expect(o2.status).toBe(409);
    expect((await HardwareItem.findById(item._id)).stock).toBe(0);
  });

  test('vendor registration requires admin approval', async () => {
    const u = await registerUser(app);
    const r = await request(app).post('/api/market/vendor/register').set(auth(u)).send({ businessName: 'Shop' });
    expect(r.status).toBe(202);
    const User = require('../models/User');
    expect((await User.findById(u.user._id)).role).toBe('user');
    const ok = await request(app).post(`/api/market/vendor/${u.user._id}/approve`).set(auth(admin));
    expect(ok.status).toBe(200);
    expect((await User.findById(u.user._id)).role).toBe('vendor');
  });
});

describe('loans', () => {
  test('applicant cannot choose the rate; disbursal credits once', async () => {
    const u = await registerUser(app);
    const a = await request(app).post('/api/finance/loans/apply').set(auth(u)).send({ amount: 1000, termMonths: 12, interestRate: 0 });
    expect(a.status).toBe(201);
    expect(a.body.application.interestRate).toBeGreaterThan(0);
    const id = a.body.application._id;
    expect((await request(app).patch(`/api/finance/loans/${id}/review`).set(auth(admin)).send({ status: 'disbursed' })).status).toBe(409);
    expect((await request(app).patch(`/api/finance/loans/${id}/review`).set(auth(admin)).send({ status: 'approved' })).status).toBe(200);
    expect((await request(app).patch(`/api/finance/loans/${id}/review`).set(auth(admin)).send({ status: 'disbursed' })).status).toBe(200);
    expect((await request(app).patch(`/api/finance/loans/${id}/review`).set(auth(admin)).send({ status: 'disbursed' })).status).toBe(409);
    expect(await balanceOf(u.user._id)).toBe(1000);
  });
});
