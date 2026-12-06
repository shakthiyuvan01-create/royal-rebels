// Procedural low-poly characters (original designs, built from primitives so they cost almost no download).
import * as THREE from '/vendor/three.module.js';

export const LOOKS = {
  kael: { suit: 0x8b1a1a, accent: 0xf2c14e, skin: 0xd9a47a },
  nyra: { suit: 0x0f766e, accent: 0x99f6e4, skin: 0xb9805a },
  brom: { suit: 0x3f6212, accent: 0xd9f99d, skin: 0xe2b48d },
  sera: { suit: 0x4c1d95, accent: 0xc4b5fd, skin: 0xf0c8a8 },
  dax:  { suit: 0xc2410c, accent: 0xfed7aa, skin: 0x8d5a3b },
  mira: { suit: 0xbe185d, accent: 0xfbcfe8, skin: 0xe8b794 },
};
const SKIN_FX = { default: {}, crown: { crown: true, accent: 0xf2c14e }, neon: { emissive: 0x00e5ff, accent: 0x00e5ff }, reign: { crown: true, accent: 0xf2c14e, suit: 0x7f1d1d, emissive: 0x551100 } };

const MATS = {}, GEOS = {};
export function humanoid(characterId = 'kael', skinId = 'default', override = {}) {
  const look = { ...(LOOKS[characterId] || LOOKS.kael), ...(SKIN_FX[skinId] || {}), ...override };
  const mat = (color, em) => { const k = color + '/' + (em || 0); return MATS[k] || (MATS[k] = new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, emissive: em || 0x000000, emissiveIntensity: em ? 0.6 : 0 })); };
  const g = new THREE.Group(), suit = mat(look.suit, look.emissive), accent = mat(look.accent, look.emissive), skin = mat(look.skin);
  const box = (w, h, d, m, x, y, z, parent = g) => { const k = w + ',' + h + ',' + d; const me = new THREE.Mesh(GEOS[k] || (GEOS[k] = new THREE.BoxGeometry(w, h, d)), m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me; };
  box(0.7, 0.85, 0.38, suit, 0, 1.25, 0);            // torso
  box(0.72, 0.12, 0.4, accent, 0, 1.0, 0);           // belt
  box(0.4, 0.38, 0.38, skin, 0, 1.92, 0);            // head
  box(0.44, 0.16, 0.42, accent, 0, 2.14, 0);         // helmet band
  const mk = (x) => { const p = new THREE.Group(); p.position.set(x, 1.62, 0); g.add(p); box(0.22, 0.75, 0.24, suit, 0, -0.34, 0, p); return p; };
  const armL = mk(-0.46), armR = mk(0.46);
  const mkLeg = (x) => { const p = new THREE.Group(); p.position.set(x, 0.85, 0); g.add(p); box(0.3, 0.85, 0.3, suit, 0, -0.42, 0, p); box(0.32, 0.14, 0.44, accent, 0, -0.82, 0.05, p); return p; };
  const legL = mkLeg(-0.18), legR = mkLeg(0.18);
  if (look.crown) { const c = new THREE.Mesh(GEOS.crown || (GEOS.crown = new THREE.ConeGeometry(0.26, 0.28, 5)), mat(0xf2c14e, 0x8a5a00)); c.position.set(0, 2.38, 0); g.add(c); }
  const gun = box(0.12, 0.14, 0.7, mat(0x1c1c24), 0.0, -0.62, 0.35, armR); // held weapon
  g.userData = { armL, armR, legL, legR, gun, t: 0 };
  return g;
}
export function animateWalk(g, speed, dt) {
  const u = g.userData; u.t += dt * Math.min(speed, 8) * 1.4;
  const s = Math.sin(u.t) * Math.min(1, speed / 4);
  u.legL.rotation.x = s * 0.9; u.legR.rotation.x = -s * 0.9; u.armL.rotation.x = -s * 0.6;
}
