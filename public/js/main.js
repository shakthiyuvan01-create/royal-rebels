import { api, setToken, hasToken } from './api.js';
import * as audio from './audio.js';
import { playIntro } from './intro.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const show = (id) => { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('hidden', s.id !== id)); };
let toastT; const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2800); };
const modal = (html) => new Promise((r) => { $('#modalBody').innerHTML = html; $('#modal').classList.remove('hidden'); $('#modalOk').onclick = () => { $('#modal').classList.add('hidden'); r(); }; });
let me = null, config = null, page = 'home', lobby3d = null, game = null;
const clickSound = () => document.addEventListener('click', (e) => { if (e.target.closest('button')) audio.sfx.click(); });
clickSound();

// ---------- boot: start -> intro -> loading -> auth/lobby ----------
$('#startBtn').onclick = () => { if ('ontouchstart' in window) { document.body.classList.add('touch'); try { document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); } catch {} } audio.unlock(); audio.playMusic('intro'); show('intro'); const intro = playIntro($('#introCanvas'), startLoading); $('#skipIntro').onclick = () => intro.skip(); };
const TIPS = ['Land fast, loot faster. Crates glow gold.', 'Stay inside the white circle — the storm hurts more every phase.', 'Event live: REIGN OF THE CROWN. Finish missions to earn the Reign Sovereign skin.', 'Red smoke marks an airdrop. It holds the best weapons — and attracts company.', 'Headshots deal double damage.', 'Lost your guest account? Save your recovery code!', 'Link an email to your guest account so your progress is never lost.'];
async function startLoading() {
  show('loading'); audio.playMusic('lobby'); let i = 0; $('#loadTip').textContent = TIPS[0];
  const tip = setInterval(() => { i = (i + 1) % TIPS.length; $('#loadTip').textContent = TIPS[i]; }, 2200);
  const steps = [() => api('GET', '/api/config').then((c) => (config = c)), () => import('./game.js'), () => import('./models.js'), () => (hasToken() ? api('GET', '/api/me').then((m) => (me = m)).catch(() => setToken(null)) : null), () => new Promise((r) => setTimeout(r, 1800))];
  for (let k = 0; k < steps.length; k++) { try { await steps[k](); } catch (e) { $('#loadTip').textContent = 'Could not reach the game server: ' + e.message; return; } const p = Math.round(((k + 1) / steps.length) * 100); $('#loadBar').style.width = p + '%'; $('#loadPct').textContent = p + '%'; }
  clearInterval(tip); me ? enterLobby() : showAuth();
}

// ---------- accounts ----------
let emailMode = 'login';
function showAuth() { show('auth'); $('#authMsg').textContent = ''; }
const authMsg = (m, ok) => { const e = $('#authMsg'); e.textContent = m; e.className = 'msg' + (ok ? ' ok' : ''); };
document.querySelectorAll('.prov').forEach((b) => (b.onclick = async () => {
  const p = b.dataset.p;
  if (p === 'email') { $('#emailForm').classList.toggle('hidden'); return; }
  try {
    if (p === 'guest') {
      const r = await api('POST', '/api/auth/guest', {}); setToken(r.token); me = r.me;
      await modal(`<h2>Guest account created</h2><p>Write this recovery code down. It is the only way to get this account back on another device.</p><code>${esc(r.recoveryCode)}</code><p style="color:#a79aa8;font-size:13px">Tip: link an email in Settings to secure it.</p>`);
      enterLobby();
    } else await api('GET', '/api/auth/' + p);
  } catch (e) { authMsg(e.message); }
}));
document.querySelectorAll('.tabs button').forEach((t) => (t.onclick = () => { emailMode = t.dataset.t; document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === t)); $('#aName').classList.toggle('hidden', emailMode === 'login'); $('#aGo').textContent = emailMode === 'login' ? 'LOG IN' : 'CREATE ACCOUNT'; }));
$('#aGo').onclick = async () => {
  try {
    const body = { email: $('#aEmail').value, password: $('#aPass').value, name: $('#aName').value };
    const r = await api('POST', '/api/auth/' + (emailMode === 'login' ? 'login' : 'register'), body); setToken(r.token); me = r.me; enterLobby();
  } catch (e) { authMsg(e.message); }
};
$('#recLink').onclick = async (e) => {
  e.preventDefault(); const code = prompt('Enter your guest recovery code (RR-XXXXXXXX-XXXXXXXX):'); if (!code) return;
  try { const r = await api('POST', '/api/auth/recover', { code }); setToken(r.token); me = r.me; enterLobby(); } catch (err) { authMsg(err.message); }
};

// ---------- lobby ----------
const NAV = [['home', 'LOBBY'], ['locker', 'LOCKER'], ['events', '♛ EVENT'], ['missions', 'MISSIONS'], ['friends', 'FRIENDS'], ['ranks', 'RANKS'], ['mail', 'MAIL'], ['downloads', 'DOWNLOADS'], ['settings', 'SETTINGS']];
function enterLobby() {
  audio.setVolumes(me.settings.music, me.settings.sfx); audio.playMusic('lobby'); show('lobby'); go(page);
  setInterval(() => { if (me && $('#lobby') && !$('#lobby').classList.contains('hidden')) api('GET', '/api/me').then((m) => { me = m; renderHeader(); }).catch(() => {}); }, 30000);
}
function renderHeader() {
  $('#who').innerHTML = `<b>${esc(me.name)}</b><small>ID ${me.id} · LV ${me.level} · ${me.rank} (${me.rankPoints} RP)${me.guest ? ' · GUEST' : ''}</small>`;
  $('#wallet').innerHTML = `<span>🪙 ${me.coins}</span><span>💎 ${me.gems}</span>`;
  $('#nav').innerHTML = NAV.map(([id, l]) => `<button data-p="${id}" class="${id === page ? 'on' : ''}">${l}${id === 'mail' && me.unread ? `<i class="dot">${me.unread}</i>` : ''}</button>`).join('');
  $('#nav').querySelectorAll('button').forEach((b) => (b.onclick = () => go(b.dataset.p)));
}
async function go(p) {
  page = p; if (lobby3d) { lobby3d.stop(); lobby3d = null; }
  $('#lobby').classList.toggle('event', p === 'events'); audio.playMusic(p === 'events' ? 'event' : 'lobby');
  try { me = await api('GET', '/api/me'); } catch {} renderHeader();
  const el = $('#page'); el.innerHTML = '';
  try { await PAGES[p](el); } catch (e) { el.innerHTML = `<div class="panel">Could not load: ${esc(e.message)}</div>`; }
}
const refresh = () => go(page);
async function act(fn, okMsg) { try { await fn(); if (okMsg) { toast(okMsg); audio.sfx.ok(); } } catch (e) { toast(e.message); audio.sfx.err(); } refresh(); }
const CH = () => config.catalog.characters, WP = () => config.catalog.weapons, SK = () => config.catalog.skins;
const bar = (p, t) => `<div class="pbar"><b style="width:${(p / t) * 100}%"></b></div>`;

const PAGES = {
  async home(el) {
    const login = me.loginReward;
    el.innerHTML = `<div class="home"><div><div id="lobby3d"></div></div><div class="modes">
      <button id="mBR" class="gold">BATTLE ROYALE<small>Solo · 10 players on the Crown Isle · drop from the airship</small></button>
      <button id="mCS">CLASH SQUAD<small>4v4 tactical rounds · coming in Stage 4</small></button>
      <button id="mRC">RACING<small>Open-world driving · coming in Stage 5</small></button>
      <div class="panel"><h3>DAILY LOGIN</h3>${login.available ? `<div class="row"><span>Day ${login.streak + 1} reward: 🪙 ${login.next}</span><button id="bLogin" class="gold">CLAIM</button></div>` : `<div class="row"><span>Claimed today. Streak: ${login.streak + 1} day(s)</span><span class="badge">DONE</span></div>`}</div>
      <div class="panel"><h3>EQUIPPED</h3><div class="row"><span>${esc(CH()[me.equipped.character].name)}</span><span class="badge">${esc(SK()[me.equipped.skin].name)}</span></div><div class="row"><span>${esc(WP()[me.equipped.weapon].name)}</span><button data-go="locker">CHANGE</button></div></div>
    </div></div>`;
    $('#mBR').onclick = startBR; $('#mCS').onclick = () => modal('<h2>Clash Squad</h2><p>4v4 round-based tactical mode with a buy phase and team economy needs the multiplayer server, which is planned for Stage 4. It is not built yet.</p>'); $('#mRC').onclick = () => modal('<h2>Racing</h2><p>Open-world racing needs vehicle physics, tracks and its own netcode (Stage 5). It is not built yet, so there is nothing to launch.</p>');
    $('#bLogin')?.addEventListener('click', () => act(async () => { const r = await api('POST', '/api/rewards/login'); me = r.me; toast(`+${r.amount} coins!`); }));
    el.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
    const { mountLobby3D } = await import('./lobby3d.js'); lobby3d = mountLobby3D($('#lobby3d'), me.equipped.character, me.equipped.skin);
  },
  async locker(el) {
    const tab = el.dataset.tab || 'characters';
    const defs = { characters: [CH(), 'character'], weapons: [WP(), 'weapon'], skins: [SK(), 'skin'] };
    const [cat, slot] = defs[tab];
    el.innerHTML = `<div class="tabs" style="max-width:420px;margin-bottom:12px">${Object.keys(defs).map((t) => `<button data-t="${t}" class="${t === tab ? 'on' : ''}">${t.toUpperCase()}</button>`).join('')}</div><div class="grid">${Object.entries(cat).map(([id, it]) => {
      const owned = me.owned[tab].includes(id), eq = me.equipped[slot] === id;
      return `<div class="panel item"><div class="name">${esc(it.name)} ${eq ? '<span class="badge g">EQUIPPED</span>' : owned ? '<span class="badge">OWNED</span>' : ''}</div><div class="sub">${esc(it.ability || (it.event ? 'Event reward — finish all Reign of the Crown missions' : tab === 'weapons' ? 'Starting loot differs by match; this is your spawn weapon.' : ''))}</div>
      ${owned ? `<button data-eq="${id}" ${eq ? 'disabled' : ''}>EQUIP</button>` : it.event ? '<button disabled>EVENT ONLY</button>' : `<button class="gold" data-buy="${id}" ${me.coins < it.price ? 'disabled' : ''}>BUY 🪙 ${it.price}</button>`}</div>`;
    }).join('')}</div>`;
    el.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => { el.dataset.tab = b.dataset.t; PAGES.locker(el); }));
    el.querySelectorAll('[data-eq]').forEach((b) => (b.onclick = () => act(async () => { me = await api('PUT', '/api/profile', { equip: { [slot]: b.dataset.eq } }); }, 'Equipped')));
    el.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => act(async () => { me = await api('POST', '/api/store/buy', { type: slot, id: b.dataset.buy }); }, 'Purchased!')));
  },
  async events(el) {
    const ev = me.event, lb = await api('GET', '/api/leaderboard'), claimed = ev.missions.filter((m) => m.claimed).length;
    el.innerHTML = `<div class="banner"><h2>♛ ${esc(ev.name)}</h2><p>The crown has fallen. Claim it. Finish every mission to unlock the exclusive <b>Reign Sovereign</b> skin (${claimed}/${ev.missions.length} claimed).</p>${me.owned.skins.includes('reign') ? '<span class="badge g">SKIN UNLOCKED</span>' : ''}</div>
    <div class="grid"><div class="panel"><h3>EVENT MISSIONS</h3>${ev.missions.map(missionRow).join('')}</div><div class="panel"><h3>EVENT LEADERBOARD (kills)</h3><table>${lb.event.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.eventKills}</td></tr>`).join('') || '<tr><td>No entries yet</td></tr>'}</table></div></div>
    <p style="color:#a79aa8;font-size:13px">Event is limited-time on the live service. In this build it stays open so you can test the full flow.</p>`;
    bindClaims(el);
  },
  async missions(el) {
    el.innerHTML = `<div class="panel" style="max-width:640px"><h3>DAILY MISSIONS</h3>${me.daily.map(missionRow).join('')}<p style="color:#a79aa8;font-size:13px">Resets daily. Progress comes from real matches.</p></div>`; bindClaims(el);
  },
  async friends(el) {
    const f = await api('GET', '/api/friends');
    const row = (p, btns) => `<div class="row"><span>${esc(p.name)} <small style="color:#a79aa8">ID ${p.id} · LV ${p.level}</small> ${p.online ? '<span class="badge g">ONLINE</span>' : '<span class="badge">OFFLINE</span>'}</span><span>${btns}</span></div>`;
    el.innerHTML = `<div class="grid"><div class="panel"><h3>ADD FRIEND</h3><p style="color:#a79aa8;font-size:13px">Your ID: <b>${me.id}</b></p><input id="fid" placeholder="Player ID"><button id="fAdd" class="gold">SEND REQUEST</button></div>
      <div class="panel"><h3>FRIENDS (${f.friends.length})</h3>${f.friends.map((p) => row(p, `<button data-rep="${p.id}">REPORT</button>`)).join('') || '<p>No friends yet.</p>'}</div>
      <div class="panel"><h3>REQUESTS</h3>${f.incoming.map((p) => row(p, `<button class="gold" data-acc="${p.id}">ACCEPT</button> <button data-dec="${p.id}">DECLINE</button>`)).join('') || '<p>None.</p>'}${f.outgoing.length ? `<p style="color:#a79aa8">Sent: ${f.outgoing.map((p) => esc(p.name)).join(', ')}</p>` : ''}</div></div>
      <p style="color:#a79aa8;font-size:13px;margin-top:12px">Squad play, party invites and voice chat need the multiplayer server (Stage 3). Reporting works now and is stored for moderators.</p>`;
    $('#fAdd').onclick = () => act(() => api('POST', '/api/friends/request', { id: $('#fid').value }), 'Request sent');
    el.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => act(() => api('POST', '/api/friends/respond', { id: b.dataset.acc, accept: true }), 'Friend added')));
    el.querySelectorAll('[data-dec]').forEach((b) => (b.onclick = () => act(() => api('POST', '/api/friends/respond', { id: b.dataset.dec, accept: false }))));
    el.querySelectorAll('[data-rep]').forEach((b) => (b.onclick = () => { const reason = prompt('Reason: cheating, abuse, spam or other?', 'abuse'); if (reason) act(() => api('POST', '/api/report', { id: b.dataset.rep, reason }), 'Report submitted'); }));
  },
  async ranks(el) {
    const lb = await api('GET', '/api/leaderboard'), s = me.stats;
    el.innerHTML = `<div class="grid"><div class="panel"><h3>YOUR STATS</h3><div class="row"><span>Rank</span><b>${me.rank} · ${me.rankPoints} RP</b></div><div class="row"><span>Matches / Wins</span><b>${s.matches} / ${s.wins}</b></div><div class="row"><span>Kills</span><b>${s.kills}</b></div><div class="row"><span>Damage</span><b>${s.damage}</b></div><div class="row"><span>Best placement</span><b>${s.bestPlace === 99 ? '—' : '#' + s.bestPlace}</b></div></div>
      <div class="panel"><h3>MATCH HISTORY</h3>${me.history.map((h) => `<div class="row"><span>${esc(h.mode)} · #${h.placement} · ${h.kills} kills</span><b style="color:${h.rankPoints >= 0 ? '#8be08b' : '#ff9aa2'}">${h.rankPoints >= 0 ? '+' : ''}${h.rankPoints} RP</b></div>`).join('') || '<p>Play a match to see history.</p>'}</div>
      <div class="panel"><h3>SEASON LEADERBOARD</h3><table><tr><th>#</th><th>Player</th><th>Rank</th><th>RP</th></tr>${lb.season.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${p.rank}</td><td>${p.rankPoints}</td></tr>`).join('')}</table></div></div>`;
  },
  async mail(el) {
    const mail = await api('GET', '/api/mail');
    el.innerHTML = `<div class="panel" style="max-width:700px"><h3>MAIL</h3>${mail.map((m) => `<div class="row" style="display:block"><b>${esc(m.subject)}</b> <small style="color:#a79aa8">${new Date(m.at).toLocaleString()}</small><div>${esc(m.body)}</div></div>`).join('') || '<p>No mail.</p>'}</div>`;
    if (me.unread) await api('POST', '/api/mail/read');
  },
  async downloads(el) {
    let est = null; try { est = await navigator.storage.estimate(); } catch {}
    const res = performance.getEntriesByType('resource').reduce((a, r) => a + (r.transferSize || 0), 0);
    el.innerHTML = `<div class="grid"><div class="panel"><h3>RESOURCES</h3><div class="row"><span>Core game (maps, characters, audio)</span><span class="badge g">INSTALLED</span></div><div class="row"><span>Downloaded this session</span><b>${(res / 1048576).toFixed(1)} MB</b></div>
      <p style="color:#a79aa8;font-size:13px">Everything is generated in code or bundled, so there are no optional map, skin or music packs to download yet. When a Stage 6 content pack ships it will be listed here with progress and a delete button.</p></div>
      <div class="panel"><h3>STORAGE</h3><div class="row"><span>Browser storage used</span><b>${est ? (est.usage / 1048576).toFixed(1) + ' MB of ' + (est.quota / 1048576 / 1024).toFixed(1) + ' GB' : 'unknown'}</b></div>
      <div class="row"><span>Download only on Wi-Fi</span><input type="checkbox" id="wifi" style="width:auto" ${me.settings.wifiOnly ? 'checked' : ''}></div><button id="clr">CLEAR CACHED FILES</button></div></div>`;
    $('#wifi').onchange = (e) => act(async () => { me = await api('PUT', '/api/profile', { settings: { wifiOnly: e.target.checked } }); }, 'Saved');
    $('#clr').onclick = async () => { try { for (const k of await caches.keys()) await caches.delete(k); } catch {} toast('Cache cleared'); };
  },
  async settings(el) {
    const s = me.settings;
    el.innerHTML = `<div class="grid"><div class="panel"><h3>GRAPHICS & AUDIO</h3><label>Graphics quality ${'ontouchstart' in window ? '(phones start on LOW)' : ''}<select id="gq">${['low', 'medium', 'high', 'ultra'].map((g) => `<option ${g === s.graphics ? 'selected' : ''} value="${g}">${g.toUpperCase()}</option>`).join('')}</select></label>
      <label>Difficulty<select id="df">${['easy', 'normal', 'hard'].map((d) => `<option value="${d}" ${d === (localStorage.getItem('rr_diff') || 'easy') ? 'selected' : ''}>${d.toUpperCase()}</option>`).join('')}</select></label>
      <label>Music <input id="vm" type="range" min="0" max="100" value="${s.music}"></label><label>Effects <input id="vs" type="range" min="0" max="100" value="${s.sfx}"></label><label>Look sensitivity <input id="vse" type="range" min="0" max="100" value="${s.sensitivity}"></label><button id="sv" class="gold">SAVE</button></div>
      <div class="panel"><h3>PROFILE</h3><input id="pn" value="${esc(me.name)}" maxlength="16"><button id="pnb">RENAME</button><p style="color:#a79aa8">Account: ${me.guest ? 'Guest (not linked)' : esc(me.email)}</p></div>
      ${me.guest ? `<div class="panel"><h3>LINK EMAIL</h3><p style="color:#a79aa8;font-size:13px">Keeps all your progress and removes the risk of losing the recovery code.</p><input id="le" type="email" placeholder="Email"><input id="lp" type="password" placeholder="Password (8+)"><button id="lb" class="gold">LINK ACCOUNT</button></div>` : ''}
      <div class="panel"><h3>SESSION</h3><button id="lo" class="crim">LOG OUT</button></div></div>`;
    $('#sv').onclick = () => act(async () => { try { localStorage.setItem('rr_gfx_user', '1'); localStorage.setItem('rr_diff', $('#df').value); } catch {} me = await api('PUT', '/api/profile', { settings: { graphics: $('#gq').value, music: +$('#vm').value, sfx: +$('#vs').value, sensitivity: +$('#vse').value } }); audio.setVolumes(me.settings.music, me.settings.sfx); }, 'Settings saved to your account');
    $('#pnb').onclick = () => act(async () => { me = await api('PUT', '/api/profile', { name: $('#pn').value }); }, 'Name updated');
    $('#lb')?.addEventListener('click', () => act(async () => { me = await api('POST', '/api/auth/link', { email: $('#le').value, password: $('#lp').value }); }, 'Account linked'));
    $('#lo').onclick = async () => { try { await api('POST', '/api/auth/logout'); } catch {} setToken(null); me = null; showAuth(); };
  },
};
function missionRow(m) { const done = m.progress >= m.target; return `<div class="row"><div style="flex:1"><div>${esc(m.text)}</div>${bar(m.progress, m.target)}<small style="color:#a79aa8">${m.progress}/${m.target}</small></div>${m.claimed ? '<span class="badge">CLAIMED</span>' : `<button data-claim="${m.id}" class="${done ? 'gold' : ''}" ${done ? '' : 'disabled'}>🪙 ${m.reward}</button>`}</div>`; }
function bindClaims(el) { el.querySelectorAll('[data-claim]').forEach((b) => (b.onclick = () => act(async () => { me = await api('POST', '/api/missions/claim', { id: b.dataset.claim }); }, 'Reward claimed!'))); }

// ---------- match ----------
async function startBR() {
  if (lobby3d) { lobby3d.stop(); lobby3d = null; }
  const { startMatch } = await import('./game.js'); show('match'); document.body.classList.add('in-match'); audio.stopMusic();
  const userGfx = (() => { try { return localStorage.getItem('rr_gfx_user'); } catch { return null; } })();
  const matchSettings = ('ontouchstart' in window && !userGfx) ? { ...me.settings, graphics: 'low' } : me.settings;
  game = window.__rr = startMatch({ container: $('#match'), settings: matchSettings, difficulty: (() => { try { return localStorage.getItem('rr_diff') || 'easy'; } catch { return 'easy'; } })(), character: me.equipped.character, skin: me.equipped.skin, weaponId: me.equipped.weapon, onEnd: async (result) => {
    window.__rr = game = null; document.body.classList.remove('in-match'); show('lobby'); audio.playMusic('lobby');
    if (result) { try { const r = await api('POST', '/api/match/result', result); me = r.me; await modal(`<h2>${result.placement === 1 ? 'VICTORY ROYALE' : 'Match complete'}</h2><p>Placement #${result.placement} · ${result.kills} kills</p><p>+${r.gained.coins} 🪙 · +${r.gained.xp} XP · ${r.gained.rankPoints >= 0 ? '+' : ''}${r.gained.rankPoints} RP</p>`); } catch (e) { toast(e.message); } }
    go('home');
  } });
}
