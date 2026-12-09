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
const inAnHour = () => new Date(Date.now() + 3600e3).toISOString();

async function create(org, body = {}) {
  const r = await request(app).post('/api/chess/tournaments').set(auth(org))
    .send({ name: 'Lusaka Blitz', format: 'blitz', maxPlayers: 8, entryFee: 20, prizeStructure: 'top3-50-30-20', startTime: inAnHour(), ...body });
  expect(r.status).toBe(201);
  return r.body.tournament;
}

async function playerWith(balance) {
  const u = await registerUser(app);
  await setBalance(u.user._id, balance);
  return u;
}

describe('chess tournaments', () => {
  test('create validates input', async () => {
    const org = await registerUser(app);
    const bad = (body) => request(app).post('/api/chess/tournaments').set(auth(org))
      .send({ name: 'X', startTime: inAnHour(), ...body });
    expect((await bad({ startTime: new Date(Date.now() - 1000).toISOString() })).status).toBe(422);
    expect((await bad({ maxPlayers: 10 })).status).toBe(422);
    expect((await bad({ entryFee: -5 })).status).toBe(422);
    expect((await bad({ prizeStructure: 'everyone-wins' })).status).toBe(422);
    expect((await request(app).post('/api/chess/tournaments').send({ name: 'X', startTime: inAnHour() })).status).toBe(401);
    const t = await create(org);
    expect(t.code).toMatch(/^T-[0-9A-F]{6}$/);
    expect(t.maxPrizePool).toBe(144); // 20 x 8 less 10%
  });

  test('joining debits the fee once; withdrawing refunds it', async () => {
    const org = await registerUser(app);
    const t = await create(org);
    const p = await playerWith(100);
    const j = await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p));
    expect(j.status).toBe(200);
    expect(await balanceOf(p.user._id)).toBe(80);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p))).status).toBe(409);
    expect(await balanceOf(p.user._id)).toBe(80);

    const l = await request(app).post(`/api/chess/tournaments/${t.id}/leave`).set(auth(p));
    expect(l.status).toBe(200);
    expect(await balanceOf(p.user._id)).toBe(100);
    expect((await request(app).post(`/api/chess/tournaments/${t.id}/leave`).set(auth(p))).status).toBe(409);
    expect(await balanceOf(p.user._id)).toBe(100);
  });

  test('a player who cannot pay does not keep the seat', async () => {
    const org = await registerUser(app);
    const t = await create(org);
    const poor = await playerWith(5);
    const j = await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(poor));
    expect(j.status).toBe(400);
    const view = await request(app).get(`/api/chess/tournaments/${t.code}`).set(auth(poor));
    expect(view.body.tournament.playerCount).toBe(0);
    expect(await balanceOf(poor.user._id)).toBe(5);
  });

  test('concurrent joins never exceed the seat limit or overcharge', async () => {
    const org = await registerUser(app);
    const t = await create(org, { maxPlayers: 8 });
    const players = await Promise.all(Array.from({ length: 12 }, () => playerWith(50)));
    const results = await Promise.all(players.map((p) => request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p))));
    expect(results.filter((r) => r.status === 200)).toHaveLength(8);
    const balances = await Promise.all(players.map((p) => balanceOf(p.user._id)));
    expect(balances.filter((b) => b === 30)).toHaveLength(8);
    expect(balances.filter((b) => b === 50)).toHaveLength(4);
  });

  test('cancelling refunds every entry exactly once', async () => {
    const org = await registerUser(app);
    const t = await create(org);
    const ps = await Promise.all([playerWith(20), playerWith(20), playerWith(20)]);
    for (const p of ps) expect((await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p))).status).toBe(200);

    expect((await request(app).post(`/api/chess/tournaments/${t.code}/cancel`).set(auth(ps[0]))).status).toBe(403);
    const c = await request(app).post(`/api/chess/tournaments/${t.code}/cancel`).set(auth(org));
    expect(c.status).toBe(200);
    const again = await request(app).post(`/api/chess/tournaments/${t.code}/cancel`).set(auth(admin));
    expect(again.status).toBe(200);
    for (const p of ps) expect(await balanceOf(p.user._id)).toBe(20);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(await playerWith(20)))).status).toBe(409);
  });

  test('admin records placings; prizes are paid once from the fees actually collected', async () => {
    const org = await registerUser(app);
    const t = await create(org, { entryFee: 100, prizeStructure: 'top3-50-30-20' });
    const ps = await Promise.all([playerWith(100), playerWith(100), playerWith(100), playerWith(100)]);
    for (const p of ps) await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p));

    // Not started yet; then only organiser/admin may start.
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: [] })).status).toBe(409);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/start`).set(auth(ps[0]))).status).toBe(403);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/start`).set(auth(org))).status).toBe(200);
    // Started: no more withdrawals.
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/leave`).set(auth(ps[3]))).status).toBe(409);

    const ids = ps.map((p) => String(p.user._id));
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(org)).send({ standings: ids })).status).toBe(403);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: ids.slice(0, 2) })).status).toBe(422);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: [ids[0], ids[0], ids[1]] })).status).toBe(422);
    const outsider = await registerUser(app);
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: [String(outsider.user._id), ids[0], ids[1]] })).status).toBe(422);

    const f = await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: [ids[2], ids[0], ids[1], ids[3]] });
    expect(f.status).toBe(200);
    // Pot 400, pool 360 after 10%: 180 / 108 / 72.
    expect(await balanceOf(ps[2].user._id)).toBe(180);
    expect(await balanceOf(ps[0].user._id)).toBe(108);
    expect(await balanceOf(ps[1].user._id)).toBe(72);
    expect(await balanceOf(ps[3].user._id)).toBe(0);

    const twice = await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin)).send({ standings: [ids[3], ids[0], ids[1]] });
    expect(twice.status).toBe(200);
    expect(await balanceOf(ps[2].user._id)).toBe(180);
    expect(await balanceOf(ps[3].user._id)).toBe(0);
    expect(twice.body.tournament.results[0].amount).toBe(180);

    const mine = await request(app).get('/api/chess/tournaments/mine').set(auth(ps[2]));
    expect(mine.body.winnings).toBe(180);
  });

  test('with fewer players than prize places, the places that exist share the whole pool', async () => {
    const org = await registerUser(app);
    const t = await create(org, { entryFee: 50, prizeStructure: 'top5' });
    const ps = await Promise.all([playerWith(50), playerWith(50)]);
    for (const p of ps) await request(app).post(`/api/chess/tournaments/${t.code}/join`).set(auth(p));
    await request(app).post(`/api/chess/tournaments/${t.code}/start`).set(auth(admin));
    const f = await request(app).post(`/api/chess/tournaments/${t.code}/finish`).set(auth(admin))
      .send({ standings: ps.map((p) => String(p.user._id)) });
    expect(f.status).toBe(200);
    // Pot 100, pool 90, top5 40/25 renormalised: 55.38 / 34.61 (floored, never more than the pool).
    const a = await balanceOf(ps[0].user._id);
    const b = await balanceOf(ps[1].user._id);
    expect(a).toBeCloseTo(55.38, 2);
    expect(b).toBeCloseTo(34.61, 2);
    expect(a + b).toBeLessThanOrEqual(90);
  });

  test('a tournament needs two players to start', async () => {
    const org = await registerUser(app);
    const t = await create(org, { entryFee: 0 });
    expect((await request(app).post(`/api/chess/tournaments/${t.code}/start`).set(auth(org))).status).toBe(409);
  });

  test('public list hides player account ids; admin list is admin-only', async () => {
    const list = await request(app).get('/api/chess/tournaments');
    expect(list.status).toBe(200);
    expect(JSON.stringify(list.body)).not.toMatch(/"user"/);
    const u = await registerUser(app);
    expect((await request(app).get('/api/chess/admin/tournaments').set(auth(u))).status).toBe(403);
    expect((await request(app).get('/api/chess/admin/tournaments').set(auth(admin))).status).toBe(200);
  });
});
