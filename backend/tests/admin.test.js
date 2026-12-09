const { startDb, stopDb, getApp, registerUser, makeAdmin, request } = require('./helpers');

let app;
let admin;
let user;
beforeAll(async () => {
  await startDb();
  app = getApp();
  admin = await makeAdmin(app);
  user = await registerUser(app);
});
afterAll(stopDb);

const auth = (u) => ({ Authorization: `Bearer ${u.token}` });

// Every list the admin console reads: admins get 200, everyone else 403.
const LISTS = [
  '/api/wallet/admin/transactions',
  '/api/payments/admin',
  '/api/market/vendor/requests',
  '/api/shares/applications',
  '/api/finance/loans',
  '/api/adverts/admin',
  '/api/entertainment/items/pending',
  '/api/applications',
  '/api/bets/admin/open-games',
  '/api/users/admin/users'
];

describe('admin console lists', () => {
  test.each(LISTS)('%s is admin-only', async (path) => {
    expect((await request(app).get(path).set(auth(user))).status).toBe(403);
    const ok = await request(app).get(path).set(auth(admin));
    expect(ok.status).toBe(200);
    expect(ok.body.success).toBe(true);
  });

  test('pending payments list includes a new mobile-money payment with the payer name', async () => {
    const p = await request(app).post('/api/payments').set(auth(user)).send({ amount: 25, method: 'mtn', purpose: 'wallet-topup' });
    expect(p.status).toBeLessThan(300);
    const list = await request(app).get('/api/payments/admin').set(auth(admin));
    const row = list.body.items.find((i) => i.reference === (p.body.payment && p.body.payment.reference));
    expect(row).toBeTruthy();
    expect(row.status).toBe('pending');
    expect(row.user.fullName).toBeTruthy();
  });

  test('wallet admin list shows the depositor name', async () => {
    await request(app).post('/api/wallet/deposit').set(auth(user)).send({ amount: 40, provider: 'mtn' });
    const list = await request(app).get('/api/wallet/admin/transactions?type=deposit').set(auth(admin));
    expect(list.body.items.length).toBeGreaterThan(0);
    expect(list.body.items[0].user.fullName).toBeTruthy();
  });

  test('share and loan lists show open applications', async () => {
    const s = await request(app).post('/api/shares/apply').set(auth(user))
      .send({ company: 'ZBS Limited', quantity: 1, fullName: 'Test Buyer', nrc: '123456/10/1', country: 'Zambia', phone: '+260971234567', email: 'buyer@example.com', paymentMethod: 'wallet' });
    const loan = await request(app).post('/api/finance/loans/apply').set(auth(user)).send({ amount: 500, termMonths: 6, purpose: 'Stock' });
    const shares = await request(app).get('/api/shares/applications').set(auth(admin));
    const loans = await request(app).get('/api/finance/loans').set(auth(admin));
    expect(s.status).toBe(201);
    expect(loan.status).toBe(201);
    expect(shares.body.items.some((i) => String(i._id) === String(s.body.application._id))).toBe(true);
    expect(loans.body.items.some((i) => String(i._id) === String(loan.body.application._id))).toBe(true);
  });
});
