const test = require('node:test');
const assert = require('node:assert');
const os = require('os'), path = require('path');
process.env.RR_DB = path.join(os.tmpdir(), 'rr-test-' + Date.now() + '.json');
const server = require('../server');
let base;
test.before(() => new Promise((r) => server.listen(0, () => { base = 'http://127.0.0.1:' + server.address().port; r(); })));
test.after(() => server.close());
const call = async (m, p, body, token) => {
  const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: m === 'GET' ? undefined : JSON.stringify(body || {}) });
  return { status: r.status, body: await r.json() };
};

test('protected routes need a session', async () => { assert.equal((await call('GET', '/api/me')).status, 401); });

test('guest -> recovery -> link to email -> login', async () => {
  const g = await call('POST', '/api/auth/guest', { name: 'Tester' });
  assert.equal(g.status, 200); assert.ok(g.body.recoveryCode.startsWith('RR-')); assert.equal(g.body.me.guest, true);
  assert.deepEqual(g.body.me.owned.characters.length, 3); assert.equal(g.body.me.owned.emotes.length, 2);
  const rec = await call('POST', '/api/auth/recover', { code: g.body.recoveryCode });
  assert.equal(rec.body.me.id, g.body.me.id);
  const weak = await call('POST', '/api/auth/link', { email: 'a@b.co', password: 'short' }, g.body.token);
  assert.equal(weak.status, 400);
  const link = await call('POST', '/api/auth/link', { email: 'Hero@Example.com', password: 'longenough1' }, g.body.token);
  assert.equal(link.body.guest, false);
  const login = await call('POST', '/api/auth/login', { email: 'hero@example.com', password: 'longenough1' });
  assert.equal(login.body.me.id, g.body.me.id);
  assert.equal((await call('POST', '/api/auth/login', { email: 'hero@example.com', password: 'wrongpass1' })).status, 400);
});

test('duplicate email is rejected, oauth is honest', async () => {
  await call('POST', '/api/auth/register', { email: 'dup@example.com', password: 'password123' });
  assert.equal((await call('POST', '/api/auth/register', { email: 'dup@example.com', password: 'password123' })).status, 400);
  assert.equal((await call('GET', '/api/auth/google')).status, 501);
});

test('store: cannot overspend or buy event items; equip requires ownership', async () => {
  const g = (await call('POST', '/api/auth/guest', {})).body;
  assert.equal((await call('POST', '/api/store/buy', { type: 'character', id: 'mira' }, g.token)).status, 400); // 2400 > 500
  assert.equal((await call('POST', '/api/store/buy', { type: 'skin', id: 'reign' }, g.token)).status, 400);
  const ok = await call('POST', '/api/store/buy', { type: 'weapon', id: 'viper' }, g.token);
  assert.equal(ok.status, 400);
  assert.equal((await call('PUT', '/api/profile', { equip: { weapon: 'longbow' } }, g.token)).status, 400);
});

test('match results are clamped; missions and event progress; leaderboard', async () => {
  const g = (await call('POST', '/api/auth/guest', { name: 'Clamp' })).body;
  assert.equal((await call('POST', '/api/match/result', { durationSec: 5, kills: 1, damage: 1, placement: 1 }, g.token)).status, 400);
  const r = await call('POST', '/api/match/result', { durationSec: 120, kills: 9999, damage: 999999, placement: 1, crates: 99 }, g.token);
  assert.equal(r.status, 200);
  assert.equal(r.body.me.stats.kills, 15); // 9999 clamped to cap of 15 (120s / 6 = 20)
  assert.ok(r.body.me.stats.damage <= 15 * 150 + 400);
  assert.equal(r.body.me.stats.wins, 1);
  const kill = r.body.me.daily.find((m) => m.id === 'd_kills');
  assert.equal(kill.progress, 3);
  const claim = await call('POST', '/api/missions/claim', { id: 'd_kills' }, g.token);
  assert.equal(claim.status, 200);
  assert.equal((await call('POST', '/api/missions/claim', { id: 'd_kills' }, g.token)).status, 400);
  const lb = await call('GET', '/api/leaderboard', null, g.token);
  assert.ok(lb.body.season.length >= 1);
});

test('friends: request, accept, report', async () => {
  const a = (await call('POST', '/api/auth/guest', { name: 'Alpha' })).body, b = (await call('POST', '/api/auth/guest', { name: 'Bravo' })).body;
  assert.equal((await call('POST', '/api/friends/request', { id: '1' }, a.token)).status, 400);
  assert.equal((await call('POST', '/api/friends/request', { id: b.me.id }, a.token)).status, 200);
  const fb = await call('GET', '/api/friends', null, b.token); assert.equal(fb.body.incoming.length, 1);
  await call('POST', '/api/friends/respond', { id: a.me.id, accept: true }, b.token);
  assert.equal((await call('GET', '/api/friends', null, a.token)).body.friends.length, 1);
  assert.equal((await call('POST', '/api/report', { id: b.me.id, reason: 'abuse' }, a.token)).status, 200);
});

test('static server blocks path traversal', async () => {
  const r = await fetch(base + '/..%2fserver.js'); assert.notEqual(r.status, 200);
});
