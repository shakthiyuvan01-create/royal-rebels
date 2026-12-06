// ROYAL REBELS backend: dependency-free Node server.
// Real accounts (scrypt-hashed passwords), session tokens, guest recovery codes,
// account linking, cloud saves, friends, store, missions and leaderboard.
// Storage is a JSON file (data/db.json). Swap for Postgres/Redis before real launch.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const DB_FILE = process.env.RR_DB || path.join(__dirname, 'data', 'db.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// ---------- game data (server is the source of truth for prices & rewards) ----------
const CHARACTERS = {
  kael:   { name: 'Kael Ironcrest', price: 0,    ability: 'Crown Guard: +15 armor at landing' },
  nyra:   { name: 'Nyra Vale',      price: 0,    ability: 'Swift Step: 8% faster sprint' },
  brom:   { name: 'Brom Hale',      price: 0,    ability: 'Field Medic: heals 10 HP per kill' },
  sera:   { name: 'Sera Nightbloom',price: 1500, ability: 'Shadow Veil: shorter enemy lock-on' },
  dax:    { name: 'Dax Orion',      price: 1800, ability: 'Scout Drone: reveals nearby loot' },
  mira:   { name: 'Mira Solenne',   price: 2400, ability: 'Rally Cry: team speed boost' },
};
const WEAPONS = {
  ember:  { name: 'Ember Carbine (AR)',   price: 0 },
  viper:  { name: 'Viper SMG',            price: 900 },
  bastion:{ name: 'Bastion Shotgun',      price: 1200 },
  longbow:{ name: 'Longbow Sniper',       price: 2000 },
};
const SKINS = {
  default:{ name: 'Rebel Standard', price: 0 },
  crown:  { name: 'Crown Guard (Royal)', price: 2500 },
  neon:   { name: 'Neon Ronin (Futuristic)', price: 2200 },
  reign:  { name: 'Reign Sovereign (Event)', price: 0, event: true },
};
const DAILY = [
  { id: 'd_kills', text: 'Eliminate 3 opponents', target: 3, reward: 150, stat: 'kills' },
  { id: 'd_play',  text: 'Play 1 Battle Royale match', target: 1, reward: 100, stat: 'matches' },
  { id: 'd_dmg',   text: 'Deal 500 damage', target: 500, reward: 120, stat: 'damage' },
];
const EVENT = { id: 'reign', name: 'REIGN OF THE CROWN', missions: [
  { id: 'e_win',   text: 'Win a match', target: 1, reward: 400, stat: 'wins' },
  { id: 'e_kills', text: 'Eliminate 10 opponents', target: 10, reward: 300, stat: 'kills' },
  { id: 'e_crate', text: 'Open 5 loot crates', target: 5, reward: 250, stat: 'crates' },
], skinReward: 'reign', skinNeeds: 3 };
const LOGIN_REWARDS = [50, 75, 100, 125, 150, 200, 400];

// ---------- tiny JSON database ----------
let db = { users: {}, sessions: {}, mail: {}, emails: {}, recovery: {} };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch {}
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  }, 50);
}
process.on('SIGINT', () => { try { fs.mkdirSync(path.dirname(DB_FILE), { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(db)); } catch {} process.exit(); });

// ---------- helpers ----------
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const rid = (n = 16) => crypto.randomBytes(n).toString('hex');
function hashPw(pw, salt = rid(16)) { return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex'); }
function checkPw(pw, stored) {
  const [salt, h] = stored.split(':');
  const a = Buffer.from(crypto.scryptSync(pw, salt, 32).toString('hex')), b = Buffer.from(h);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function playerId() { let id; do { id = String(10000000 + crypto.randomInt(89999999)); } while (db.users[id]); return id; }
const today = () => new Date().toISOString().slice(0, 10);
const cleanName = (s) => String(s || '').replace(/[^\w \-.]/g, '').trim().slice(0, 16);

function newUser(name, extra = {}) {
  const id = playerId();
  const u = Object.assign({
    id, name: cleanName(name) || 'Rebel' + id.slice(-4), created: Date.now(), lastSeen: Date.now(),
    coins: 500, gems: 20, xp: 0, rankPoints: 0,
    owned: { characters: ['kael', 'nyra', 'brom'], weapons: ['ember'], skins: ['default'], emotes: ['salute', 'crown'] },
    equipped: { character: 'kael', weapon: 'ember', skin: 'default' },
    settings: { graphics: 'medium', music: 70, sfx: 80, wifiOnly: true, sensitivity: 50 },
    stats: { matches: 0, wins: 0, kills: 0, damage: 0, crates: 0, bestPlace: 99 },
    progress: { day: today(), counters: {}, claimed: [] }, // daily counters
    eventProgress: { counters: {}, claimed: [] },
    loginReward: { last: null, streak: 0 },
    friends: [], requestsIn: [], requestsOut: [], history: [],
  }, extra);
  db.users[id] = u;
  mailTo(id, 'Welcome to Royal Rebels', 'Rule the battle. Own the crown. You start with 3 free characters, 2 free emotes and 500 coins.');
  return u;
}
function mailTo(id, subject, body) { (db.mail[id] = db.mail[id] || []).unshift({ id: rid(6), subject, body, at: Date.now(), read: false }); db.mail[id].length = Math.min(db.mail[id].length, 50); }
function rollDaily(u) { if (u.progress.day !== today()) u.progress = { day: today(), counters: {}, claimed: [] }; }

function newSession(userId) { const t = rid(24); db.sessions[sha(t)] = { userId, at: Date.now() }; return t; }
function authUser(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const s = t && db.sessions[sha(t)];
  if (!s) return null;
  if (Date.now() - s.at > 30 * 86400e3) { delete db.sessions[sha(t)]; return null; }
  const u = db.users[s.userId];
  if (u) u.lastSeen = Date.now();
  return u || null;
}
const publicUser = (u) => ({ id: u.id, name: u.name, level: Math.floor(u.xp / 500) + 1, rankPoints: u.rankPoints, online: Date.now() - u.lastSeen < 60000 });
function me(u) {
  rollDaily(u);
  return {
    id: u.id, name: u.name, guest: !!u.guest, email: u.email || null, level: Math.floor(u.xp / 500) + 1, xp: u.xp, rankPoints: u.rankPoints, rank: rankName(u.rankPoints),
    coins: u.coins, gems: u.gems, owned: u.owned, equipped: u.equipped, settings: u.settings, stats: u.stats,
    daily: DAILY.map((m) => ({ ...m, progress: Math.min(m.target, u.progress.counters[m.stat] || 0), claimed: u.progress.claimed.includes(m.id) })),
    event: { id: EVENT.id, name: EVENT.name, skinReward: EVENT.skinReward, skinNeeds: EVENT.skinNeeds,
      missions: EVENT.missions.map((m) => ({ ...m, progress: Math.min(m.target, u.eventProgress.counters[m.stat] || 0), claimed: u.eventProgress.claimed.includes(m.id) })) },
    loginReward: { available: u.loginReward.last !== today(), streak: u.loginReward.streak, next: LOGIN_REWARDS[u.loginReward.streak % 7] },
    history: u.history.slice(0, 10), unread: (db.mail[u.id] || []).filter((m) => !m.read).length,
  };
}
const RANKS = [[0, 'Bronze'], [300, 'Silver'], [800, 'Gold'], [1500, 'Platinum'], [2500, 'Diamond'], [4000, 'Heroic']];
const rankName = (p) => RANKS.filter(([min]) => p >= min).pop()[1];

// ---------- rate limiting ----------
const hits = new Map();
function limited(ip, key, max, windowMs) {
  const k = ip + key, now = Date.now();
  const arr = (hits.get(k) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(k, arr);
  return arr.length > max;
}

// ---------- routes ----------
class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (m) => new HttpError(400, m), need = (c, m) => { if (!c) throw bad(m); };
const isEmail = (e) => /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,}$/.test(e);

const PROVIDERS = {
  google:   { env: 'GOOGLE_CLIENT_ID',   label: 'Google' },
  x:        { env: 'X_CLIENT_ID',        label: 'X' },
  facebook: { env: 'FACEBOOK_APP_ID',    label: 'Facebook' },
};

const routes = {
  'GET /api/config': () => ({ providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, { label: p.label, configured: !!process.env[p.env] }])),
    catalog: { characters: CHARACTERS, weapons: WEAPONS, skins: SKINS } }),

  'POST /api/auth/guest': (req, u, b, ip) => {
    need(!limited(ip, 'guest', 10, 3600e3), 'Too many guest accounts from this network. Try later.');
    const code = 'RR-' + rid(4).toUpperCase() + '-' + rid(4).toUpperCase();
    const nu = newUser(b.name, { guest: true });
    db.recovery[sha(code)] = nu.id;
    save();
    return { token: newSession(nu.id), recoveryCode: code, me: me(nu) };
  },
  'POST /api/auth/recover': (req, u, b, ip) => {
    need(!limited(ip, 'rec', 10, 600e3), 'Too many attempts. Wait a few minutes.');
    const id = db.recovery[sha(String(b.code || '').trim().toUpperCase())];
    need(id && db.users[id], 'Recovery code not found.');
    save();
    return { token: newSession(id), me: me(db.users[id]) };
  },
  'POST /api/auth/register': (req, u, b, ip) => {
    need(!limited(ip, 'reg', 10, 3600e3), 'Too many sign-ups. Try later.');
    const email = String(b.email || '').trim().toLowerCase();
    need(isEmail(email), 'Enter a valid email address.');
    need(typeof b.password === 'string' && b.password.length >= 8, 'Password must be at least 8 characters.');
    need(!db.emails[email], 'That email is already registered.');
    const nu = newUser(b.name, { email, pw: hashPw(b.password) });
    db.emails[email] = nu.id;
    save();
    return { token: newSession(nu.id), me: me(nu) };
  },
  'POST /api/auth/login': (req, u, b, ip) => {
    need(!limited(ip, 'login', 15, 600e3), 'Too many attempts. Wait a few minutes.');
    const id = db.emails[String(b.email || '').trim().toLowerCase()];
    const usr = id && db.users[id];
    need(usr && checkPw(String(b.password || ''), usr.pw), 'Wrong email or password.');
    save();
    return { token: newSession(id), me: me(usr) };
  },
  'POST /api/auth/link': (req, u, b) => { // upgrade a guest to an email account (keeps all progress)
    need(u.guest, 'This account is already linked to an email.');
    const email = String(b.email || '').trim().toLowerCase();
    need(isEmail(email), 'Enter a valid email address.');
    need(typeof b.password === 'string' && b.password.length >= 8, 'Password must be at least 8 characters.');
    need(!db.emails[email], 'That email is already registered.');
    u.email = email; u.pw = hashPw(b.password); u.guest = false; db.emails[email] = u.id; save();
    return me(u);
  },
  'POST /api/auth/logout': (req, u) => { const t = (req.headers.authorization || '').slice(7); delete db.sessions[sha(t)]; save(); return { ok: true }; },
  'GET /api/auth/:provider': (req, u, b, ip, p) => {
    const prov = PROVIDERS[p.provider];
    if (!prov) throw new HttpError(404, 'Unknown provider');
    // Real OAuth needs registered client credentials and a verified redirect URI.
    throw new HttpError(501, `${prov.label} sign-in is not configured on this server. Set ${prov.env} (and its secret) and implement the OAuth callback, see README.`);
  },

  'GET /api/me': (req, u) => { save(); return me(u); },
  'PUT /api/profile': (req, u, b) => {
    if (b.name !== undefined) { const n = cleanName(b.name); need(n.length >= 3, 'Name must be 3-16 letters, numbers or spaces.'); u.name = n; }
    if (b.settings) {
      const s = b.settings, t = u.settings;
      if (['low', 'medium', 'high', 'ultra'].includes(s.graphics)) t.graphics = s.graphics;
      for (const k of ['music', 'sfx', 'sensitivity']) if (Number.isFinite(s[k])) t[k] = Math.max(0, Math.min(100, s[k]));
      if (typeof s.wifiOnly === 'boolean') t.wifiOnly = s.wifiOnly;
    }
    if (b.equip) {
      for (const [slot, key] of [['character', 'characters'], ['weapon', 'weapons'], ['skin', 'skins']]) {
        if (b.equip[slot]) { need(u.owned[key].includes(b.equip[slot]), 'You do not own that item.'); u.equipped[slot] = b.equip[slot]; }
      }
    }
    save(); return me(u);
  },
  'POST /api/store/buy': (req, u, b) => {
    const cat = { character: [CHARACTERS, 'characters'], weapon: [WEAPONS, 'weapons'], skin: [SKINS, 'skins'] }[b.type];
    need(cat, 'Unknown item type.');
    const item = cat[0][b.id]; need(item, 'Unknown item.'); need(!item.event, 'Event item: earn it from event missions.');
    need(!u.owned[cat[1]].includes(b.id), 'You already own this.');
    need(u.coins >= item.price, 'Not enough coins.');
    u.coins -= item.price; u.owned[cat[1]].push(b.id); save(); return me(u);
  },
  'POST /api/rewards/login': (req, u) => {
    need(u.loginReward.last !== today(), 'Already claimed today.');
    const yesterday = new Date(Date.now() - 86400e3).toISOString().slice(0, 10);
    u.loginReward.streak = u.loginReward.last === yesterday ? u.loginReward.streak + 1 : 0;
    const amt = LOGIN_REWARDS[u.loginReward.streak % 7]; u.coins += amt; u.loginReward.last = today(); save();
    return { amount: amt, me: me(u) };
  },
  'POST /api/missions/claim': (req, u, b) => {
    rollDaily(u);
    const ev = EVENT.missions.find((m) => m.id === b.id), dm = DAILY.find((m) => m.id === b.id);
    need(ev || dm, 'Unknown mission.');
    const prog = ev ? u.eventProgress : u.progress, m = ev || dm;
    need((prog.counters[m.stat] || 0) >= m.target, 'Mission not complete yet.');
    need(!prog.claimed.includes(m.id), 'Already claimed.');
    prog.claimed.push(m.id); u.coins += m.reward;
    if (ev && EVENT.missions.every((x) => u.eventProgress.claimed.includes(x.id)) && !u.owned.skins.includes(EVENT.skinReward)) {
      u.owned.skins.push(EVENT.skinReward); mailTo(u.id, 'Reign Sovereign unlocked', 'You completed every Reign of the Crown mission. The exclusive skin is yours.');
    }
    save(); return me(u);
  },
  // Match results: the client reports, the server sanity-checks and clamps (never trusts) the numbers.
  // Real anti-cheat needs a server-simulated match; this is the stage-1 stand-in.
  'POST /api/match/result': (req, u, b, ip) => {
    need(!limited(ip + u.id, 'match', 30, 3600e3), 'Too many matches reported.');
    const dur = Number(b.durationSec), kills = Number(b.kills), dmg = Number(b.damage), place = Number(b.placement), crates = Number(b.crates || 0);
    need([dur, kills, dmg, place, crates].every(Number.isFinite), 'Bad match data.');
    need(dur >= 20 && dur <= 3600, 'Match too short or too long to count.');
    const k = Math.max(0, Math.min(kills, 15, Math.floor(dur / 6)));
    const d = Math.max(0, Math.min(dmg, k * 150 + 400, dur * 40));
    const pl = Math.max(1, Math.min(Math.floor(place), 16)), cr = Math.max(0, Math.min(crates, 20));
    const win = pl === 1;
    const rp = Math.max(-10, (win ? 60 : 0) + k * 8 + (16 - pl) * 2 - 20);
    const xp = 40 + k * 20 + (win ? 150 : 0), coins = 30 + k * 15 + (win ? 120 : 0);
    rollDaily(u);
    for (const [stat, v] of [['kills', k], ['matches', 1], ['damage', d], ['wins', win ? 1 : 0], ['crates', cr]]) {
      u.progress.counters[stat] = (u.progress.counters[stat] || 0) + v;
      u.eventProgress.counters[stat] = (u.eventProgress.counters[stat] || 0) + v;
    }
    Object.assign(u.stats, { matches: u.stats.matches + 1, wins: u.stats.wins + (win ? 1 : 0), kills: u.stats.kills + k, damage: u.stats.damage + d, crates: u.stats.crates + cr, bestPlace: Math.min(u.stats.bestPlace, pl) });
    u.xp += xp; u.coins += coins; u.rankPoints = Math.max(0, u.rankPoints + rp);
    u.history.unshift({ at: Date.now(), mode: 'Battle Royale (solo)', placement: pl, kills: k, rankPoints: rp });
    u.history.length = Math.min(u.history.length, 30);
    save();
    return { gained: { xp, coins, rankPoints: rp }, me: me(u) };
  },
  'GET /api/leaderboard': (req, u) => {
    const rows = Object.values(db.users).sort((a, b) => b.rankPoints - a.rankPoints || b.stats.wins - a.stats.wins).slice(0, 20)
      .map((x) => ({ ...publicUser(x), rank: rankName(x.rankPoints), wins: x.stats.wins, kills: x.stats.kills, eventKills: x.eventProgress.counters.kills || 0 }));
    const event = [...rows].sort((a, b) => b.eventKills - a.eventKills).slice(0, 10);
    return { season: rows, event };
  },

  'GET /api/friends': (req, u) => ({
    friends: u.friends.map((id) => db.users[id]).filter(Boolean).map(publicUser),
    incoming: u.requestsIn.map((id) => db.users[id]).filter(Boolean).map(publicUser),
    outgoing: u.requestsOut.map((id) => db.users[id]).filter(Boolean).map(publicUser),
  }),
  'POST /api/friends/request': (req, u, b) => {
    const t = db.users[String(b.id || '').trim()];
    need(t, 'No player with that ID.'); need(t.id !== u.id, 'You cannot add yourself.');
    need(!u.friends.includes(t.id), 'Already friends.'); need(!u.requestsOut.includes(t.id), 'Request already sent.');
    if (u.requestsIn.includes(t.id)) { accept(u, t); } else { u.requestsOut.push(t.id); t.requestsIn.push(u.id); mailTo(t.id, 'Friend request', `${u.name} (ID ${u.id}) wants to be your friend.`); }
    save(); return { ok: true };
  },
  'POST /api/friends/respond': (req, u, b) => {
    const t = db.users[String(b.id)]; need(t && u.requestsIn.includes(t.id), 'No such request.');
    if (b.accept) accept(u, t); else { u.requestsIn = u.requestsIn.filter((x) => x !== t.id); t.requestsOut = t.requestsOut.filter((x) => x !== u.id); }
    save(); return { ok: true };
  },
  'POST /api/report': (req, u, b) => {
    const t = db.users[String(b.id)]; need(t && t.id !== u.id, 'Unknown player.');
    need(['cheating', 'abuse', 'spam', 'other'].includes(b.reason), 'Choose a reason.');
    (db.reports = db.reports || []).push({ by: u.id, target: t.id, reason: b.reason, note: String(b.note || '').slice(0, 300), at: Date.now() }); save();
    return { ok: true };
  },
  'GET /api/mail': (req, u) => (db.mail[u.id] || []),
  'POST /api/mail/read': (req, u) => { (db.mail[u.id] || []).forEach((m) => (m.read = true)); save(); return { ok: true }; },
};
function accept(a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    x.requestsIn = x.requestsIn.filter((i) => i !== y.id); x.requestsOut = x.requestsOut.filter((i) => i !== y.id);
    if (!x.friends.includes(y.id)) x.friends.push(y.id);
  }
}
const PUBLIC = new Set(['GET /api/config', 'POST /api/auth/guest', 'POST /api/auth/recover', 'POST /api/auth/register', 'POST /api/auth/login', 'GET /api/auth/:provider']);

function match(method, pathname) {
  for (const key of Object.keys(routes)) {
    const [m, pat] = key.split(' ');
    if (m !== method) continue;
    const pp = pat.split('/'), ap = pathname.split('/');
    if (pp.length !== ap.length) continue;
    const params = {}; let ok = true;
    pp.forEach((seg, i) => { if (seg[0] === ':') params[seg.slice(1)] = ap[i]; else if (seg !== ap[i]) ok = false; });
    if (ok) return { key, params };
  }
  return null;
}

function readBody(req) {
  return new Promise((res, rej) => {
    let s = ''; req.on('data', (c) => { s += c; if (s.length > 20000) { rej(new HttpError(413, 'Body too large')); req.destroy(); } });
    req.on('end', () => { try { res(s ? JSON.parse(s) : {}); } catch { rej(bad('Invalid JSON')); } });
  });
}
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const ip = req.socket.remoteAddress || '';
  const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...SEC }); res.end(JSON.stringify(obj)); };
  if (url.pathname.startsWith('/api/')) {
    try {
      const m = match(req.method, url.pathname);
      if (!m) return json(404, { error: 'Not found' });
      let user = null;
      if (!PUBLIC.has(m.key)) { user = authUser(req); if (!user) return json(401, { error: 'Please sign in.' }); }
      const body = req.method === 'GET' ? {} : await readBody(req);
      return json(200, await routes[m.key](req, user, body, ip, m.params));
    } catch (e) {
      if (e instanceof HttpError) return json(e.code, { error: e.message });
      console.error(e); return json(500, { error: 'Server error' });
    }
  }
  const rel = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  const file = path.resolve(PUB, '.' + rel);
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, SEC); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SEC });
    res.end(data);
  });
});
if (require.main === module) server.listen(PORT, () => {
  console.log(`Royal Rebels on http://localhost:${PORT}`);
  const nets = require('os').networkInterfaces();
  for (const list of Object.values(nets)) for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`On your phone (same Wi-Fi): http://${n.address}:${PORT}`);
});
module.exports = server;
