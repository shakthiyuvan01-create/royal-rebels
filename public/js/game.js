// ROYAL REBELS - Battle Royale vertical slice (single player vs bots).
// Real: island terrain, airplane drop, skydive + parachute, third-person shooting with hitscan,
// 4 weapon types, loot crates, airdrops with smoke, shrinking zone, health/armor, spectator mode,
// day/night cycle, rain, 4 graphics tiers.
// NOT real yet: networking. All opponents are bots running locally (see README, stage 3).
import * as THREE from '/vendor/three.module.js';
import { humanoid, animateWalk } from './models.js';
import { sfx, playMusic } from './audio.js';

export const WEAPON_DEFS = {
  ember:   { name: 'Ember Carbine',  dmg: 18, rate: 9,  mag: 30, spread: 0.018, pellets: 1, range: 140, auto: true,  sound: 'ar',      reload: 1.9 },
  viper:   { name: 'Viper SMG',      dmg: 11, rate: 14, mag: 35, spread: 0.03,  pellets: 1, range: 90,  auto: true,  sound: 'ar',      reload: 1.6 },
  bastion: { name: 'Bastion Shotgun',dmg: 9,  rate: 1.1,mag: 6,  spread: 0.07,  pellets: 8, range: 40,  auto: false, sound: 'shotgun', reload: 2.6 },
  longbow: { name: 'Longbow Sniper', dmg: 90, rate: 0.8,mag: 5,  spread: 0.002, pellets: 1, range: 260, auto: false, sound: 'sniper',  reload: 2.8, zoom: 3 },
};
const GFX = {
  low:    { ratio: 1,    shadow: 0,    trees: 60,  rain: false, far: 230, seg: 80 },
  medium: { ratio: 1.25, shadow: 1024, trees: 110, rain: false, far: 340, seg: 110 },
  high:   { ratio: 2,    shadow: 2048, trees: 190, rain: true,  far: 520, seg: 150 },
  ultra:  { ratio: 3,    shadow: 4096, trees: 260, rain: true,  far: 700, seg: 150 },
};
const R = 180; // island radius (m)
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (a, b) => a + Math.random() * (b - a);
const noise = (x, z) => Math.sin(x * 0.045) * Math.cos(z * 0.04) * 4 + Math.sin(x * 0.11 + z * 0.09) * 1.4 + Math.cos(z * 0.07 - x * 0.03) * 2;
export function heightAt(x, z) { const f = smooth(1.05, 0.75, Math.hypot(x, z) / R); return f * (6 + noise(x, z)) + (1 - f) * -3; }
const TOWNS = [{ n: 'Crown Keep', x: 0, z: 0 }, { n: 'Pinewood', x: -90, z: 60 }, { n: 'Harbor Point', x: 85, z: -70 }, { n: 'Ironhold Base', x: 40, z: 105 }];
const PHASES = [{ wait: 30, shrink: 25, r: 120, dmg: 2 }, { wait: 25, shrink: 20, r: 75, dmg: 4 }, { wait: 20, shrink: 20, r: 40, dmg: 6 }, { wait: 15, shrink: 15, r: 15, dmg: 9 }, { wait: 10, shrink: 15, r: 3, dmg: 12 }];
const DIFFS = {
  easy:   { bots: 6, botSpeed: 0.6,  dmg: [2, 4], cool: [0.9, 1.7], acc: 0.5, botHp: 65, engage: 30, hitR2: 0.9,  pSpeed: 1.2,  assist: 0.75 },
  normal: { bots: 8, botSpeed: 0.8,  dmg: [4, 6], cool: [0.55, 1.1], acc: 0.75, botHp: 85, engage: 38, hitR2: 0.55, pSpeed: 1.1,  assist: 0.5 },
  hard:   { bots: 9, botSpeed: 1,    dmg: [6, 9], cool: [0.35, 0.8], acc: 1, botHp: 100, engage: 45, hitR2: 0.36, pSpeed: 1,    assist: 0 },
};

export function startMatch({ container, settings, character, skin, weaponId, difficulty = 'easy', onEnd }) {
  const D = DIFFS[difficulty] || DIFFS.easy, BOTS = D.bots;
  const gfx = GFX[settings.graphics] || GFX.medium;
  const sens = (0.4 + (settings.sensitivity ?? 50) / 50) * 0.0022;
  container.innerHTML = `
    <canvas id="gl"></canvas>
    <div id="hud">
      <div class="hud-top"><span id="hAlive">ALIVE 10</span><span id="hKills">KILLS 0</span><span id="hZone"></span><button id="hLeave">LEAVE</button></div>
      <canvas id="mini" width="150" height="150"></canvas>
      <div id="hPrompt"></div><div id="hMsg"></div><div id="cross"><i></i></div><div id="hitm">✕</div>
      <div class="hud-bot"><div class="bars"><div class="bar"><b id="hpb"></b><span id="hpt">100</span></div><div class="bar arm"><b id="arb"></b><span id="art">0</span></div></div>
        <div id="hWeapon"></div></div>
      <div id="vignette"></div>
      <div id="endcard" class="hidden"></div><div id="clickplay">CLICK TO PLAY<small>WASD move · Shift sprint · Space jump · LMB fire · RMB aim · R reload · 1-4 weapons · F jump from plane</small></div>
      <div id="touch" class="hidden"><div id="joy"><i></i></div><button id="tFire">FIRE</button><button id="tJump">JUMP</button><button id="tReload">R</button><button id="tOut">F</button></div>
    </div>`;
  const $ = (s) => container.querySelector(s); const E = {}; container.querySelectorAll('[id]').forEach((el) => (E[el.id] = el)); E.vig = E.vignette;
  const setT = (el, v) => { if (el._v !== v) { el._v = v; el.textContent = v; } };
  const canvas = $('#gl');
  const touch = 'ontouchstart' in window;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !touch && (settings.graphics === 'high' || settings.graphics === 'ultra'), powerPreference: 'high-performance', stencil: false });
  const basePR = Math.min(devicePixelRatio, gfx.ratio, touch ? 1.5 : 3); let pr = basePR;
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = gfx.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.1, gfx.far); camera.rotation.order = 'YXZ';
  const resize = () => { const w = container.clientWidth, h = container.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
  resize(); addEventListener('resize', resize);

  // ---------- sky, light, weather ----------
  const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x3a2e22, 0.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d0, 1.6); sun.castShadow = gfx.shadow > 0;
  if (sun.castShadow) { sun.shadow.mapSize.set(gfx.shadow, gfx.shadow); Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 250 }); }
  scene.add(sun, sun.target);
  let tod = rand(0.1, 0.35); // 0..1 over a full day; sun up for 0..0.5
  const skyDay = new THREE.Color(0x7ec8ff), skyDusk = new THREE.Color(0xff8a4c), skyNight = new THREE.Color(0x070b1f);
  scene.fog = new THREE.Fog(0x7ec8ff, 140, gfx.far);
  const raining = gfx.rain && Math.random() < 0.5; let rain = null;
  if (raining) {
    const n = 1800, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = rand(-40, 40); pos[i * 3 + 1] = rand(0, 40); pos[i * 3 + 2] = rand(-40, 40); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rain = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbcd4ff, size: 0.12, transparent: true, opacity: 0.6 })); scene.add(rain);
  }
  let skyT = 99;
  function updateSky(dt) {
    tod = (tod + dt / 1200) % 1; skyT += dt; if (skyT < 0.4) return; skyT = 0;
    const a = tod * Math.PI * 2, elev = Math.sin(a), day = smooth(-0.1, 0.25, elev), dusk = 1 - Math.abs(clamp(elev * 4, -1, 1));
    const col = skyNight.clone().lerp(skyDay, day).lerp(skyDusk, dusk * 0.5 * day + dusk * 0.2);
    if (raining) col.multiplyScalar(0.7);
    scene.background = col; scene.fog.color.copy(col);
    sun.intensity = 0.15 + 1.6 * day * (raining ? 0.5 : 1); hemi.intensity = 0.25 + 0.6 * day;
    const base = player.phase === 'plane' ? plane.position : player.pos;
    sun.position.set(base.x + Math.cos(a) * 80, base.y + 40 + Math.max(0, elev) * 60, base.z + 40); sun.target.position.copy(base);
  }

  // ---------- terrain ----------
  const geo = new THREE.PlaneGeometry(2 * R * 1.5, 2 * R * 1.5, gfx.seg, gfx.seg); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z); p.setY(i, h);
    const c = h < 0.3 ? [0.76, 0.7, 0.5] : h > 9 ? [0.45, 0.43, 0.4] : [0.22 + Math.random() * 0.04, 0.45 + Math.random() * 0.05, 0.2];
    cols.set(c, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3)); geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); terrain.receiveShadow = true; scene.add(terrain);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x14507f, roughness: 0.25, metalness: 0.3, transparent: true, opacity: 0.88 }));
  water.position.y = -0.4; scene.add(water);

  // ---------- buildings & trees ----------
  const colliders = [], circles = [];
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7a1f1f, roughness: 0.8 }), wallPal = [0xb8a58a, 0x9aa5ad, 0x8b6f56, 0xa7b08a].map((c) => new THREE.Color(c));
  const bl = [];
  for (const t of TOWNS) {
    const n = t.n === 'Crown Keep' ? 8 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.3, 0.3), d = t.n === 'Crown Keep' && i === 0 ? 0 : rand(14, 30);
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d, w = rand(7, 12), dp = rand(7, 12), h = t.n === 'Ironhold Base' ? rand(4, 6) : rand(5, 9) * (t.n === 'Crown Keep' && i === 0 ? 1.8 : 1);
      const y = heightAt(x, z) - 0.5; bl.push({ x, y, z, w, dp, h, c: wallPal[(Math.random() * 4) | 0] });
      colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - dp / 2, z1: z + dp / 2, top: y + h });
    }
  }
  { const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), bl.length), roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 4), roofMat, bl.length), o = new THREE.Object3D();
    bl.forEach((b, i) => { o.position.set(b.x, b.y + b.h / 2, b.z); o.rotation.set(0, 0, 0); o.scale.set(b.w, b.h + 0.5, b.dp); o.updateMatrix(); walls.setMatrixAt(i, o.matrix); walls.setColorAt(i, b.c);
      const r = Math.max(b.w, b.dp) * 0.75; o.position.set(b.x, b.y + b.h + 1.2, b.z); o.rotation.set(0, Math.PI / 4, 0); o.scale.set(r, 2.5, r); o.updateMatrix(); roofs.setMatrixAt(i, o.matrix); });
    walls.castShadow = walls.receiveShadow = roofs.castShadow = true; scene.add(walls, roofs); }
  const trunkG = new THREE.CylinderGeometry(0.25, 0.35, 2.4, 6), leafG = new THREE.ConeGeometry(1.8, 4.5, 7);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x5b3b22 }), gfx.trees), leaves = new THREE.InstancedMesh(leafG, new THREE.MeshStandardMaterial({ color: 0x1f5d2c, roughness: 1 }), gfx.trees);
  trunks.castShadow = leaves.castShadow = true; const m4 = new THREE.Matrix4();
  for (let i = 0, placed = 0; placed < gfx.trees && i < 4000; i++) {
    const x = rand(-R, R), z = rand(-R, R), h = heightAt(x, z);
    if (h < 1.2 || Math.hypot(x, z) > R * 0.9 || TOWNS.some((t) => Math.hypot(x - t.x, z - t.z) < 38)) continue;
    const s = rand(0.8, 1.5);
    m4.compose(new THREE.Vector3(x, h + 1.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); trunks.setMatrixAt(placed, m4);
    m4.compose(new THREE.Vector3(x, h + 4 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); leaves.setMatrixAt(placed, m4);
    circles.push({ x, z, r: 0.6 * s }); placed++;
  }
  scene.add(trunks, leaves);

  function resolve(pos, rad) { // push an entity out of buildings and trees
    for (const c of colliders) {
      if (pos.x > c.x0 - rad && pos.x < c.x1 + rad && pos.z > c.z0 - rad && pos.z < c.z1 + rad && pos.y < c.top) {
        const d = [pos.x - (c.x0 - rad), c.x1 + rad - pos.x, pos.z - (c.z0 - rad), c.z1 + rad - pos.z], m = Math.min(...d);
        if (m === d[0]) pos.x = c.x0 - rad; else if (m === d[1]) pos.x = c.x1 + rad; else if (m === d[2]) pos.z = c.z0 - rad; else pos.z = c.z1 + rad;
      }
    }
    for (const c of circles) { const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), m = c.r + rad; if (d < m && d > 0.001) { pos.x = c.x + (dx / d) * m; pos.z = c.z + (dz / d) * m; } }
    const rr = Math.hypot(pos.x, pos.z); if (rr > R * 1.15) { pos.x *= (R * 1.15) / rr; pos.z *= (R * 1.15) / rr; }
  }

  // ---------- state ----------
  const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: 100, armor: 0, phase: 'plane', alive: true, kills: 0, damage: 0, crates: 0, aiming: false, sprint: false,
    weapons: [{ id: weaponId, mag: WEAPON_DEFS[weaponId].mag, reserve: WEAPON_DEFS[weaponId].mag * 3 }], cur: 0, cool: 0, reloading: 0, chuteOpen: false, landed: false };
  const model = humanoid(character, skin); scene.add(model); model.visible = false;
  const startT = performance.now(); let lastResult = null, matchT = 0, over = false, spectate = null, raf = 0, paused = true;
  const keys = {}; let mouseDown = false, msgTimer = 0;
  const say = (t, ms = 2600) => { setT(E.hMsg, t); msgTimer = ms; };

  // airplane
  const plane = new THREE.Group();
  { const m = new THREE.MeshStandardMaterial({ color: 0xcfd3da, roughness: 0.5, metalness: 0.4 }), a = new THREE.MeshStandardMaterial({ color: 0xc1121f });
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.4, 26, 10).rotateX(Math.PI / 2), m), wing = new THREE.Mesh(new THREE.BoxGeometry(34, 0.5, 5), a), tail = new THREE.Mesh(new THREE.BoxGeometry(10, 0.4, 3.2), a), fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5, 3.4), a);
    wing.position.z = 1; tail.position.z = -11; fin.position.set(0, 2.5, -11); plane.add(fus, wing, tail, fin); plane.scale.setScalar(1.3); }
  const ang = rand(0, Math.PI * 2), planeStart = new THREE.Vector3(-Math.cos(ang) * R * 1.15, 130, -Math.sin(ang) * R * 1.15), planeEnd = new THREE.Vector3(Math.cos(ang) * R * 1.15, 130, Math.sin(ang) * R * 1.15);
  const planeDir = planeEnd.clone().sub(planeStart).normalize(); plane.position.copy(planeStart); plane.rotation.y = Math.atan2(planeDir.x, planeDir.z); scene.add(plane);
  const chute = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc1121f, side: THREE.DoubleSide })); chute.visible = false; scene.add(chute);
  player.pos.copy(planeStart); player.yaw = Math.atan2(-planeDir.x, -planeDir.z);

  // bots
  const bots = [];
  const botCols = [0x444a52, 0x5b3a29, 0x2f4f4f, 0x6b2d5c, 0x3b5b8a];
  for (let i = 0; i < BOTS; i++) {
    let x, z; do { const t = Math.random() < 0.7 ? TOWNS[(Math.random() * 4) | 0] : { x: 0, z: 0 }; x = t.x + rand(-45, 45); z = t.z + rand(-45, 45); } while (heightAt(x, z) < 1 || Math.hypot(x, z) > R * 0.85 || colliders.some((c) => x > c.x0 - 1 && x < c.x1 + 1 && z > c.z0 - 1 && z < c.z1 + 1));
    const mdl = humanoid(['kael', 'nyra', 'brom', 'sera', 'dax', 'mira'][i % 6], 'default', { suit: botCols[i % 5] }); scene.add(mdl);
    bots.push({ mdl, pos: new THREE.Vector3(x, heightAt(x, z), z), hp: D.botHp, wander: new THREE.Vector3(x, 0, z), cool: rand(0.5, 2), strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, alive: true, speed: 0 });
  }
  const aliveCount = () => bots.filter((b) => b.alive).length + (player.alive ? 1 : 0);

  // loot
  const crates = [], crateMat = new THREE.MeshStandardMaterial({ color: 0xf2c14e, emissive: 0x7a5200, emissiveIntensity: 0.8, roughness: 0.4, metalness: 0.5 });
  function addCrate(x, z, kind) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), kind === 'drop' ? new THREE.MeshStandardMaterial({ color: 0xc1121f, emissive: 0x660000 }) : crateMat); m.position.set(x, heightAt(x, z) + 0.9, z); m.castShadow = true; scene.add(m); crates.push({ m, x, z, kind, y: kind === 'drop' ? 90 : null, landed: kind !== 'drop' }); return crates[crates.length - 1]; }
  for (let i = 0; i < 26; i++) { const t = TOWNS[i % 4]; let x, z, tries = 0; do { x = t.x + rand(-35, 35); z = t.z + rand(-35, 35); tries++; } while (tries < 20 && (heightAt(x, z) < 1 || colliders.some((c) => x > c.x0 - 2 && x < c.x1 + 2 && z > c.z0 - 2 && z < c.z1 + 2))); addCrate(x, z, 'loot'); }

  // smoke
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const puffs = [];
  function puff(x, y, z, color, life = 6) { if (puffs.length > (gfx.shadow ? 60 : 30)) return; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color, transparent: true, opacity: 0.7, depthWrite: false })); s.position.set(x, y, z); s.scale.setScalar(1.5); scene.add(s); puffs.push({ s, life, max: life }); }

  // zone
  const zone = { i: -1, cx: 0, cz: 0, r: R * 1.2, fromR: R * 1.2, toR: R * 1.2, fromX: 0, fromZ: 0, toX: 0, toZ: 0, t: 0, shrinking: false, started: false, dmgT: 0 };
  const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 90, 72, 1, true), new THREE.MeshBasicMaterial({ color: 0xff2030, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })); scene.add(zoneMesh);
  function nextPhase() {
    zone.i++; if (zone.i >= PHASES.length) return;
    const ph = PHASES[zone.i]; zone.fromR = zone.r; zone.fromX = zone.cx; zone.fromZ = zone.cz;
    const maxOff = Math.max(0, zone.r - ph.r) * 0.8, a = rand(0, 7), d = rand(0, maxOff);
    zone.toR = ph.r; zone.toX = zone.cx + Math.cos(a) * d; zone.toZ = zone.cz + Math.sin(a) * d; zone.t = 0; zone.shrinking = false;
    if (zone.i >= 1) spawnAirdrop();
  }
  function spawnAirdrop() { const a = rand(0, 7), d = rand(0, zone.toR * 0.7); const c = addCrate(zone.toX + Math.cos(a) * d, zone.toZ + Math.sin(a) * d, 'drop'); say('AIRDROP INCOMING — red smoke marks the crate'); sfx.whoosh(); c.m.position.y = 90; }
  const inZone = (x, z) => Math.hypot(x - zone.cx, z - zone.cz) <= zone.r;

  // ---------- weapons / combat ----------
  const tracers = [], tracerPool = [], tracerMat = new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true }), botTracerMat = new THREE.LineBasicMaterial({ color: 0xff7a7a, transparent: true }); const wpn = () => player.weapons[player.cur], wdef = () => WEAPON_DEFS[wpn().id];
  function rayWorld(origin, dir, range, ignoreBot) { // march a ray: terrain, buildings, bots
    const pt = new THREE.Vector3();
    for (let d = 0.6; d < range; d += 0.5) {
      pt.copy(dir).multiplyScalar(d).add(origin);
      for (const b of bots) if (b.alive && b !== ignoreBot) { const dx = pt.x - b.pos.x, dz = pt.z - b.pos.z; if (dx * dx + dz * dz < D.hitR2 && pt.y > b.pos.y && pt.y < b.pos.y + 2.25) return { bot: b, head: pt.y > b.pos.y + 1.7, point: pt.clone() }; }
      if (pt.y < heightAt(pt.x, pt.z)) return { point: pt.clone() };
      for (const c of colliders) if (pt.x > c.x0 && pt.x < c.x1 && pt.z > c.z0 && pt.z < c.z1 && pt.y < c.top + 3) return { point: pt.clone() };
    }
    return { point: pt.clone() };
  }
  function tracer(from, to, bot) {
    let l = tracerPool.pop();
    if (!l) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)); l = new THREE.Line(g, tracerMat); l.frustumCulled = false; }
    l.material = bot ? botTracerMat : tracerMat; const a = l.geometry.attributes.position; a.setXYZ(0, from.x, from.y, from.z); a.setXYZ(1, to.x, to.y, to.z); a.needsUpdate = true;
    scene.add(l); tracers.push({ l, life: 0.06 });
  }
  function shoot() {
    const w = wpn(), d = wdef();
    if (player.cool > 0 || player.reloading > 0 || player.phase !== 'ground') return;
    if (w.mag <= 0) { reload(); return; }
    w.mag--; player.cool = 1 / d.rate; sfx.shot(d.sound);
    const dirBase = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
    if (touch && D.assist) { let best = null, bestA = 0.14; for (const b of bots) { if (!b.alive) continue; const v = new THREE.Vector3(b.pos.x - camera.position.x, b.pos.y + 1.2 - camera.position.y, b.pos.z - camera.position.z), len = v.length(); if (len > d.range) continue; const a = dirBase.angleTo(v); if (a < bestA) { bestA = a; best = v.normalize(); } } if (best) dirBase.lerp(best, D.assist).normalize(); }
    const spreadK = d.spread * (player.aiming ? 0.5 : 1) * (player.vel.length() > 1 ? 1.6 : 1);
    const muzzle = model.localToWorld(new THREE.Vector3(0.46, 1.0, 0.8)); let hitAny = false;
    for (let k = 0; k < d.pellets; k++) {
      const dir = dirBase.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spreadK)).normalize();
      const hit = rayWorld(camera.position, dir, d.range);
      tracer(muzzle, hit.point);
      if (hit.bot) { hitAny = true; const dmg = d.dmg * (hit.head ? 2 : 1); player.damage += Math.min(dmg, hit.bot.hp); damageBot(hit.bot, dmg); }
    }
    if (hitAny) { const h = $('#hitm'); h.style.opacity = 1; setTimeout(() => (h.style.opacity = 0), 90); sfx.hit(); }
    camera.rotation.x += 0.004 * (d.auto ? 1 : 3); player.pitch += 0.004 * (d.auto ? 1 : 3);
    if (w.mag === 0) reload(); updateWeaponHud();
  }
  function reload() { const w = wpn(), d = wdef(); if (player.reloading > 0 || w.mag === d.mag || w.reserve <= 0) return; player.reloading = d.reload; say('RELOADING…', 900); }
  function damageBot(b, dmg) {
    b.hp -= dmg; b.aggro = 6;
    if (b.hp <= 0 && b.alive) { b.alive = false; b.mdl.visible = false; player.kills++; sfx.kill(); say(`ELIMINATED A REBEL  (${aliveCount()} left)`); if (player.character === 'brom') player.hp = Math.min(100, player.hp + 10); addCrate(b.pos.x, b.pos.z, 'loot'); checkWin(); }
  }
  function hurtPlayer(dmg) {
    if (!player.alive) return;
    const absorbed = Math.min(player.armor, dmg * 0.5); player.armor -= absorbed; player.hp -= dmg - absorbed; sfx.hurt(); vig = 0.8; E.vig.style.opacity = vig;
    if (player.hp <= 0) die();
  }
  function die() {
    player.hp = 0; player.alive = false; model.visible = false; document.exitPointerLock?.();
    const place = aliveCount() + 1; finish(false, place);
  }
  function checkWin() { if (player.alive && bots.every((b) => !b.alive)) finish(true, 1); }
  function finish(won, place) {
    if (over) return; over = true; document.exitPointerLock?.(); playMusic(won ? 'victory' : 'lobby');
    const result = { durationSec: Math.round((performance.now() - startT) / 1000), kills: player.kills, damage: Math.round(player.damage), placement: place, crates: player.crates };
    lastResult = result; const e = $('#endcard'); e.classList.remove('hidden'); e.className = won ? 'win' : 'lose';
    e.innerHTML = `<h1>${won ? 'VICTORY ROYALE' : 'ELIMINATED'}</h1><p>${won ? 'You own the crown.' : `You placed #${place} of ${BOTS + 1}.`}</p><p>${result.kills} kills · ${result.damage} damage · ${result.crates} crates · ${result.durationSec}s</p>
      <div>${won ? '' : '<button id="bSpec">SPECTATE</button>'}<button id="bDone" class="gold">CONTINUE</button></div>`;
    $('#bDone').onclick = () => { stop(); onEnd(result); };
    if (!won) { $('#bSpec').onclick = () => { spectate = bots.find((b) => b.alive) || null; e.classList.add('hidden'); say('SPECTATING — press Enter to leave', 99999); }; }
  }

  // ---------- input ----------
  const onKey = (e, d) => { keys[e.code] = d; if (!d) return;
    if (e.code === 'KeyR') reload(); if (e.code === 'KeyF') jumpOut(); if (/Digit[1-4]/.test(e.code)) { const i = +e.code.slice(5) - 1; if (player.weapons[i]) { player.cur = i; player.reloading = 0; updateWeaponHud(); } }
    if (e.code === 'Enter' && spectate !== null) { stop(); onEnd(lastResult); }
    if (e.code === 'Space') { if (player.phase === 'fall') openChute(); } };
  const kd = (e) => onKey(e, true), ku = (e) => onKey(e, false);
  const mm = (e) => { if (document.pointerLockElement !== canvas && !touchLook) return; player.yaw -= e.movementX * sens; player.pitch = clamp(player.pitch - e.movementY * sens, -1.2, 1.2); };
  const md = (e) => { if (e.button === 0) mouseDown = true; if (e.button === 2) player.aiming = true; };
  const mu = (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) player.aiming = false; };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('mousemove', mm); canvas.addEventListener('mousedown', md); addEventListener('mouseup', mu); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  const cp = $('#clickplay');
  cp.onclick = () => { if (!('ontouchstart' in window)) canvas.requestPointerLock?.(); paused = false; cp.classList.add('hidden'); };
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas && !over && !('ontouchstart' in window)) { paused = true; cp.classList.remove('hidden'); } });
  $('#hLeave').onclick = () => { if (confirm('Leave the match? Progress from this match will not count.')) { stop(); onEnd(null); } };
  // touch controls
  let touchLook = false; const joy = { x: 0, y: 0 };
  if ('ontouchstart' in window) {
    $('#touch').classList.remove('hidden'); touchLook = true; cp.firstChild.textContent = 'TAP TO PLAY'; cp.querySelector('small').textContent = 'Left stick move · drag right side to aim'; cp.onclick = () => { paused = false; cp.classList.add('hidden'); };
    const j = $('#joy'); j.addEventListener('touchmove', (e) => { const r = j.getBoundingClientRect(), t = e.touches[0]; joy.x = clamp((t.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1); joy.y = clamp((t.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1); e.preventDefault(); }, { passive: false });
    j.addEventListener('touchend', () => { joy.x = joy.y = 0; });
    let last = null; canvas.addEventListener('touchmove', (e) => { const t = e.touches[e.touches.length - 1]; if (last && t.clientX > innerWidth / 2) { player.yaw -= (t.clientX - last.x) * sens * 1.6; player.pitch = clamp(player.pitch - (t.clientY - last.y) * sens * 1.6, -1.2, 1.2); } last = { x: t.clientX, y: t.clientY }; }, { passive: true }); canvas.addEventListener('touchend', () => (last = null));
    const hold = (id, on, off) => { const b = $(id); b.addEventListener('touchstart', (e) => { on(); e.preventDefault(); }, { passive: false }); b.addEventListener('touchend', off || (() => {})); };
    hold('#tFire', () => (mouseDown = true), () => (mouseDown = false)); hold('#tJump', () => { keys.Space = true; if (player.phase === 'fall') openChute(); }, () => (keys.Space = false)); hold('#tReload', reload); hold('#tOut', jumpOut);
  }

  // ---------- phases ----------
  function jumpOut() { if (player.phase !== 'plane') return; player.phase = 'fall'; player.pos.copy(plane.position); player.pos.y -= 4; player.vel.set(planeDir.x * 18, 0, planeDir.z * 18); model.visible = true; sfx.whoosh(); say('FREEFALL — Space opens parachute (auto at low altitude)'); }
  function openChute() { if (player.phase !== 'fall') return; player.phase = 'chute'; chute.visible = true; sfx.whoosh(); }
  function land() { player.phase = 'ground'; chute.visible = false; player.vel.set(0, 0, 0); player.landed = true; if (player.character === 'kael') player.armor = 15; say(`LANDED — ${aliveCount() - 1} rebels remain. Find weapons!`); if (!zone.started) { zone.started = true; nextPhase(); } playMusic('battle'); updateWeaponHud(); }

  function updateWeaponHud() { const w = wpn(), d = wdef(); $('#hWeapon').innerHTML = `<b>${d.name}</b><span>${w.mag} / ${w.reserve}</span><small>${player.weapons.map((x, i) => `<i class="${i === player.cur ? 'on' : ''}">${i + 1}</i>`).join('')}</small>`; }
  function pickup(c) {
    player.crates++; sfx.pickup(); const r = Math.random();
    if (c.kind === 'drop') { const ids = ['longbow', 'bastion', 'viper', 'ember']; give(ids[(Math.random() * 4) | 0]); player.armor = 100; player.hp = Math.min(100, player.hp + 30); say('AIRDROP: weapon + full armor + medkit'); return; }
    if (r < 0.4) { const ids = Object.keys(WEAPON_DEFS); give(ids[(Math.random() * ids.length) | 0]); }
    else if (r < 0.65) { const w = wpn(); w.reserve += wdef().mag * 2; say('+AMMO'); }
    else if (r < 0.85) { player.hp = Math.min(100, player.hp + 40); say('+40 HEALTH'); }
    else { player.armor = Math.min(100, player.armor + 50); say('+50 ARMOR'); }
    updateWeaponHud();
  }
  function give(id) { const ex = player.weapons.find((w) => w.id === id), d = WEAPON_DEFS[id]; if (ex) { ex.reserve += d.mag * 2; say(`+AMMO (${d.name})`); } else { player.weapons.push({ id, mag: d.mag, reserve: d.mag * 2 }); player.cur = player.weapons.length - 1; say(`PICKED UP ${d.name.toUpperCase()}`); } updateWeaponHud(); }

  // ---------- main loop ----------
  let lastFps = 0, fpsN = 0, fpsT = 0, goodChecks = 0, hudT = 0, vig = 0; const applyPR = () => { renderer.setPixelRatio(pr); renderer.setSize(container.clientWidth, container.clientHeight, false); };
  const tB = new THREE.Vector3(), tR = new THREE.Vector3(), tMv = new THREE.Vector3(), tDir = new THREE.Vector3(), tTarget = new THREE.Vector3(), tT0 = new THREE.Vector3(), tT1 = new THREE.Vector3();
  const clock = new THREE.Clock(), fwd = new THREE.Vector3(), rgt = new THREE.Vector3(), tmp = new THREE.Vector3();
  const mini = $('#mini').getContext('2d');
  function drawMini() {
    const s = 150, k = s / (R * 2.4), ox = s / 2, oy = s / 2, X = (x) => ox + x * k, Z = (z) => oy + z * k;
    mini.clearRect(0, 0, s, s); mini.fillStyle = '#12304a'; mini.fillRect(0, 0, s, s); mini.fillStyle = '#3d6b3f'; mini.beginPath(); mini.arc(X(0), Z(0), R * 0.92 * k, 0, 7); mini.fill();
    for (const t of TOWNS) { mini.fillStyle = '#d9c9a0'; mini.fillRect(X(t.x) - 3, Z(t.z) - 3, 6, 6); }
    if (zone.started) { mini.strokeStyle = '#fff'; mini.lineWidth = 1.5; mini.beginPath(); mini.arc(X(zone.cx), Z(zone.cz), zone.r * k, 0, 7); mini.stroke(); if (zone.i < PHASES.length) { mini.strokeStyle = '#4ade80'; mini.beginPath(); mini.arc(X(zone.toX), Z(zone.toZ), zone.toR * k, 0, 7); mini.stroke(); } }
    for (const c of crates) if (c.kind === 'drop' && !c.taken) { mini.fillStyle = '#ff3b3b'; mini.fillRect(X(c.x) - 3, Z(c.z) - 3, 6, 6); }
    for (const b of bots) if (b.alive && b.pos.distanceTo(player.pos) < 30) { mini.fillStyle = '#f87171'; mini.beginPath(); mini.arc(X(b.pos.x), Z(b.pos.z), 2.5, 0, 7); mini.fill(); }
    const px = X(player.pos.x), pz = Z(player.pos.z); mini.save(); mini.translate(px, pz); mini.rotate(-player.yaw); mini.fillStyle = '#f2c14e'; mini.beginPath(); mini.moveTo(0, -6); mini.lineTo(4, 5); mini.lineTo(-4, 5); mini.fill(); mini.restore();
  }
  function step() {
    raf = requestAnimationFrame(step);
    const rawDt = clock.getDelta(), dt = Math.min(rawDt, 0.05); updateSky(dt);
    if (!paused) { fpsN++; fpsT += rawDt; if (fpsT >= 1.5) { const fps = fpsN / fpsT; fpsN = 0; fpsT = 0;
      if (fps < 50 && pr > 0.5) { pr = Math.max(0.5, pr * 0.85); applyPR(); goodChecks = 0; }
      else if (fps < 32 && pr <= 0.6 && sun.castShadow) { sun.castShadow = false; }
      else if (fps >= 57) { if (++goodChecks >= 4 && pr < basePR) { pr = Math.min(basePR, pr * 1.1); applyPR(); goodChecks = 0; } } else goodChecks = 0;
      lastFps = fps; } }
    if (paused && !over) { renderer.render(scene, camera); return; }
    matchT += dt; player.cool -= dt; msgTimer -= dt * 1000; if (msgTimer < 0 && spectate === null) setT(E.hMsg, '');
    if (vig > 0) { vig = Math.max(0, vig - dt * 1.5); E.vig.style.opacity = vig; }
    if (player.reloading > 0) { player.reloading -= dt; if (player.reloading <= 0) { const w = wpn(), d = wdef(), n = Math.min(d.mag - w.mag, w.reserve); w.mag += n; w.reserve -= n; updateWeaponHud(); } }
    const inx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0) + joy.x, inz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0) + joy.y;
    fwd.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)); rgt.set(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const wish = tmp.set(0, 0, 0).addScaledVector(rgt, inx).addScaledVector(fwd, -inz); if (wish.lengthSq() > 1) wish.normalize();

    if (player.phase === 'plane') {
      plane.position.addScaledVector(planeDir, 32 * dt); player.pos.copy(plane.position);
      const prog = plane.position.clone().sub(planeStart).dot(planeDir) / planeEnd.clone().sub(planeStart).length();
      setT(E.hPrompt, 'PRESS F / TAP F TO JUMP'); if (prog > 0.8) jumpOut();
      camera.position.copy(plane.position).addScaledVector(planeDir, -30).add(new THREE.Vector3(0, 9, 0)); camera.lookAt(plane.position);
    } else if (player.alive) {
      setT(E.hPrompt, player.phase === 'fall' ? 'SPACE: OPEN PARACHUTE' : '');
      const g = heightAt(player.pos.x, player.pos.z);
      if (player.phase === 'fall') { player.vel.y = Math.max(player.vel.y - 25 * dt, -48); player.vel.x += (wish.x * 22 - player.vel.x) * dt; player.vel.z += (wish.z * 22 - player.vel.z) * dt; if (player.pos.y - g < 55) openChute(); }
      else if (player.phase === 'chute') { player.vel.y = -7; player.vel.x += (wish.x * 14 - player.vel.x) * dt * 2; player.vel.z += (wish.z * 14 - player.vel.z) * dt * 2; chute.position.copy(player.pos).add(new THREE.Vector3(0, 3.2, 0)); }
      else { // ground
        const sprint = keys.ShiftLeft || keys.ShiftRight || (touch && Math.hypot(joy.x, joy.y) > 0.85);
        const sp = (sprint ? 9 : 6) * D.pSpeed * (character === 'nyra' ? 1.08 : 1) * (player.aiming ? 0.6 : 1) * (g < -0.2 ? 0.4 : 1);
        player.vel.x += (wish.x * sp - player.vel.x) * Math.min(1, dt * 12); player.vel.z += (wish.z * sp - player.vel.z) * Math.min(1, dt * 12);
        player.vel.y -= 22 * dt; if (keys.Space && player.pos.y <= g + 0.05) player.vel.y = 7.5;
        if (mouseDown && (wdef().auto || !player._fired)) { shoot(); player._fired = true; } if (!mouseDown) player._fired = false;
        for (const c of crates) if (!c.taken && c.landed && Math.hypot(c.x - player.pos.x, c.z - player.pos.z) < 2.2) { c.taken = true; scene.remove(c.m); pickup(c); }
        if (!inZone(player.pos.x, player.pos.z)) setT(E.hPrompt, 'OUTSIDE THE ZONE — MOVE IN!');
      }
      player.pos.addScaledVector(player.vel, dt); resolve(player.pos, 0.45);
      const gg = heightAt(player.pos.x, player.pos.z);
      if (player.pos.y <= gg) { player.pos.y = gg; if (player.phase === 'chute' || player.phase === 'fall') land(); else player.vel.y = Math.max(0, player.vel.y); }
      model.visible = true; model.position.copy(player.pos); model.position.y = Math.max(player.pos.y, -0.3); model.rotation.y = player.yaw + Math.PI; animateWalk(model, Math.hypot(player.vel.x, player.vel.z), dt);
      // third-person camera
      camera.rotation.set(player.pitch, player.yaw, 0); const dist = player.phase === 'ground' ? (player.aiming ? 1.8 : 4.3) : 7;
      const zoom = player.aiming && wdef().zoom ? wdef().zoom : 1; camera.fov += ((player.aiming ? 55 / zoom : 70) - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix();
      const back = tB.set(0, 0, 1).applyEuler(camera.rotation), right = tR.set(1, 0, 0).applyEuler(camera.rotation);
      camera.position.copy(player.pos); camera.position.y += 1.9; camera.position.addScaledVector(back, dist).addScaledVector(right, player.phase === 'ground' ? 0.7 : 0);
      camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.5);
      model.userData.armR.rotation.x = -Math.PI / 2 + player.pitch;
    } else if (spectate) {
      if (!spectate.alive) spectate = bots.find((b) => b.alive) || spectate;
      const t = spectate.pos; camera.position.set(t.x + Math.sin(matchT * 0.3) * 9, t.y + 5, t.z + Math.cos(matchT * 0.3) * 9); camera.lookAt(t.x, t.y + 1.5, t.z);
    }

    // zone clock
    if (zone.started && zone.i < PHASES.length) {
      const ph = PHASES[zone.i]; zone.t += dt;
      if (!zone.shrinking) { if (zone.t >= ph.wait) { zone.shrinking = true; zone.t = 0; say('THE ZONE IS SHRINKING!'); } setT(E.hZone, `ZONE CLOSES IN ${Math.max(0, Math.ceil(ph.wait - zone.t))}s`); }
      else { const u = Math.min(1, zone.t / ph.shrink); zone.r = zone.fromR + (zone.toR - zone.fromR) * u; zone.cx = zone.fromX + (zone.toX - zone.fromX) * u; zone.cz = zone.fromZ + (zone.toZ - zone.fromZ) * u; setT(E.hZone, 'ZONE SHRINKING'); if (u >= 1 && zone.i < PHASES.length - 1) nextPhase(); }
      zone.dmgT += dt; if (zone.dmgT >= 1) { zone.dmgT = 0; if (player.phase === 'ground' && player.alive && !inZone(player.pos.x, player.pos.z)) hurtPlayer(ph.dmg); for (const b of bots) if (b.alive && !inZone(b.pos.x, b.pos.z)) { b.hp -= ph.dmg; if (b.hp <= 0) { b.alive = false; b.mdl.visible = false; say(`A rebel fell to the storm (${aliveCount()} left)`); checkWin(); } } }
    }
    zoneMesh.scale.set(zone.r, 1, zone.r); zoneMesh.position.set(zone.cx, 20, zone.cz);

    // bots (no per-frame allocations; far bots are hidden and skip animation)
    for (const b of bots) {
      if (!b.alive) continue;
      const dx0 = player.pos.x - b.pos.x, dz0 = player.pos.z - b.pos.z, dist = Math.hypot(dx0, dz0);
      b.mdl.visible = dist < 150;
      const engage = player.alive && player.phase === 'ground' && (dist < D.engage || b.aggro > 0); b.aggro = Math.max(0, (b.aggro || 0) - dt);
      let tx, tz, sp = 3;
      if (!inZone(b.pos.x, b.pos.z)) { tx = zone.cx; tz = zone.cz; sp = 5; }
      else if (engage) { b.strafeT -= dt; if (b.strafeT < 0) { b.strafeT = rand(1, 2.5); b.strafe *= -1; } const desired = dist > 22 ? 1 : dist < 10 ? -1 : 0, ux = dx0 / (dist || 1), uz = dz0 / (dist || 1); tx = b.pos.x + ux * desired * 10 - uz * b.strafe * 6; tz = b.pos.z + uz * desired * 10 + ux * b.strafe * 6; sp = 4.5; }
      else { if (Math.hypot(b.pos.x - b.wander.x, b.pos.z - b.wander.z) < 3 || Math.random() < 0.002) { const a = rand(0, 7), d = rand(10, 40); b.wander.set(clamp(b.pos.x + Math.cos(a) * d, -R * 0.85, R * 0.85), 0, clamp(b.pos.z + Math.sin(a) * d, -R * 0.85, R * 0.85)); } tx = b.wander.x; tz = b.wander.z; }
      sp *= D.botSpeed; let dx = tx - b.pos.x, dz = tz - b.pos.z; const dl = Math.hypot(dx, dz);
      if (dl > 0.5) { dx /= dl; dz /= dl; b.pos.x += dx * sp * dt; b.pos.z += dz * sp * dt; b.speed = sp; b.face = Math.atan2(dx, dz); } else b.speed = 0;
      resolve(b.pos, 0.45); b.pos.y = Math.max(heightAt(b.pos.x, b.pos.z), -0.3);
      if (b.mdl.visible) { b.mdl.position.copy(b.pos); b.mdl.rotation.y = engage ? Math.atan2(dx0, dz0) : (b.face || 0); animateWalk(b.mdl, b.speed, dt); b.mdl.userData.armR.rotation.x = engage ? -Math.PI / 2 : 0; }
      b.cool -= dt;
      if (engage && b.cool <= 0 && dist < D.engage + 8) {
        b.cool = rand(D.cool[0], D.cool[1]); const chance = D.acc * clamp(0.5 - dist / 140, 0.08, 0.5) * (player.aiming ? 0.85 : 1) * (Math.hypot(player.vel.x, player.vel.z) > 5 ? 0.7 : 1);
        tracer(tT0.set(b.pos.x, b.pos.y + 1.4, b.pos.z), tT1.set(player.pos.x + rand(-1, 1) * (chance < 0.3 ? 1.6 : 0.2), player.pos.y + 1.2, player.pos.z + rand(-1, 1) * 0.3), true); if (dist < 35) sfx.shot('ar');
        if (Math.random() < chance) hurtPlayer(D.dmg[0] + Math.random() * (D.dmg[1] - D.dmg[0]));
      }
    }


    // airdrops fall, smoke, crates spin, effects
    for (const c of crates) {
      if (c.taken) continue;
      if (c.kind === 'drop' && !c.landed) { c.m.position.y -= 6 * dt; const g = heightAt(c.x, c.z) + 0.9; if (c.m.position.y <= g) { c.m.position.y = g; c.landed = true; sfx.boom(); } else if (Math.random() < 0.3) puff(c.x, c.m.position.y + 1.5, c.z, 0xff2222, 3); }
      if (c.kind === 'drop' && c.landed && Math.random() < 0.35) puff(c.x + rand(-0.3, 0.3), c.m.position.y + 1, c.z + rand(-0.3, 0.3), 0xff2222, 7);
      c.m.position.x = c.x; c.m.position.z = c.z; c.m.rotation.y += dt * 0.8; if (c.landed) c.m.position.y = heightAt(c.x, c.z) + 0.9 + Math.sin(matchT * 2 + c.x) * 0.12;
    }
    for (let i = puffs.length - 1; i >= 0; i--) { const q = puffs[i]; q.life -= dt; q.s.position.y += dt * 4; q.s.scale.addScalar(dt * 1.8); q.s.material.opacity = Math.max(0, q.life / q.max) * 0.6; if (q.life <= 0) { scene.remove(q.s); puffs.splice(i, 1); } }
    for (let i = tracers.length - 1; i >= 0; i--) { const t = tracers[i]; t.life -= dt; if (t.life <= 0) { scene.remove(t.l); tracerPool.push(t.l); tracers.splice(i, 1); } }
    if (rain) { const a = rain.geometry.attributes.position; for (let i = 0; i < a.count; i++) { let y = a.getY(i) - 35 * dt; if (y < 0) y += 40; a.setY(i, y); } a.needsUpdate = true; rain.position.set(camera.position.x, camera.position.y - 15, camera.position.z); }

    // HUD (10 Hz: DOM and 2D-canvas work is the main non-GPU cost on phones)
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0; setT(E.hAlive, `ALIVE ${aliveCount()}`); setT(E.hKills, `KILLS ${player.kills}`);
      E.hpb.style.width = player.hp + '%'; setT(E.hpt, Math.ceil(player.hp)); E.arb.style.width = player.armor + '%'; setT(E.art, Math.ceil(player.armor));
      const cs = player.phase === 'ground' && player.alive ? 'block' : 'none'; if (E.cross.style.display !== cs) E.cross.style.display = cs;
      drawMini();
    }
    renderer.render(scene, camera);
  }
  function stop() {
    cancelAnimationFrame(raf); removeEventListener('resize', resize); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('mousemove', mm); removeEventListener('mouseup', mu);
    document.exitPointerLock?.(); renderer.dispose(); scene.traverse((o) => { o.geometry?.dispose?.(); }); container.innerHTML = '';
  }
  player.character = character; playMusic('battle'); updateWeaponHud(); say('Welcome to the island, rebel. Jump when ready.', 5000); raf = requestAnimationFrame(step);
  return { get fps() { return lastFps; }, player, bots, zone, camera, renderer, stop, jumpOut, shoot, killAllBots() { bots.forEach((b) => b.alive && damageBot(b, 999)); }, get state() { return { phase: player.phase, hp: player.hp, alive: aliveCount(), over, kills: player.kills, zone: { ...zone } }; } };
}
