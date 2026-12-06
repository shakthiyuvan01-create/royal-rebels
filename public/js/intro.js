// Cinematic opening: original crown-and-blade emblem, one bullet from a futuristic weapon,
// muzzle flash, tracer, smoke, sparks, then the ROYAL REBELS title reveal. Pure canvas, ~7 seconds.
import { sfx } from './audio.js';

export function playIntro(canvas, onDone) {
  const c = canvas.getContext('2d');
  let W, H, raf, start = performance.now(), done = false, shotFired = false, revealed = false;
  const resize = () => { W = canvas.width = innerWidth; H = canvas.height = innerHeight; };
  resize(); addEventListener('resize', resize);
  const sparks = [], smoke = [];
  const GOLD = '#f2c14e', RED = '#c1121f';
  const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

  function emblem(cx, cy, s, a) {
    c.save(); c.translate(cx, cy); c.scale(s, s); c.globalAlpha = a; c.lineWidth = 3; c.lineJoin = 'round';
    c.strokeStyle = GOLD; c.fillStyle = 'rgba(193,18,31,.85)';
    c.beginPath(); c.moveTo(0, -70); c.lineTo(60, -40); c.lineTo(52, 30); c.lineTo(0, 78); c.lineTo(-52, 30); c.lineTo(-60, -40); c.closePath(); c.fill(); c.stroke(); // shield
    c.fillStyle = GOLD; c.beginPath(); // crown
    c.moveTo(-34, 6); c.lineTo(-38, -26); c.lineTo(-18, -8); c.lineTo(0, -36); c.lineTo(18, -8); c.lineTo(38, -26); c.lineTo(34, 6); c.closePath(); c.fill();
    c.fillRect(-34, 10, 68, 8);
    c.strokeStyle = '#111'; c.lineWidth = 5; c.beginPath(); c.moveTo(-22, 50); c.lineTo(22, 22); c.moveTo(22, 50); c.lineTo(-22, 22); c.stroke(); // crossed blades
    c.restore();
  }
  function weapon(x, y, s, a) { // futuristic rail-pistol silhouette
    c.save(); c.translate(x, y); c.scale(s, s); c.globalAlpha = a;
    c.fillStyle = '#16161d'; c.strokeStyle = '#8a8fa3'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-160, -16); c.lineTo(70, -22); c.lineTo(150, -8); c.lineTo(150, 8); c.lineTo(60, 20); c.lineTo(10, 24); c.lineTo(-10, 80); c.lineTo(-48, 80); c.lineTo(-48, 26); c.lineTo(-160, 20); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#00e5ff'; c.lineWidth = 3; c.beginPath(); c.moveTo(-120, 0); c.lineTo(100, -2); c.stroke(); // energy strip
    c.restore();
  }
  function fire(x, y) {
    shotFired = true; sfx.shot('ar');
    for (let i = 0; i < 40; i++) { const a = (Math.random() - 0.5) * 1.2, v = 4 + Math.random() * 14; sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 1, c: Math.random() < .5 ? '#ffd166' : '#ff6b35' }); }
    for (let i = 0; i < 18; i++) smoke.push({ x, y, vx: 1 + Math.random() * 3, vy: -Math.random() * 1.2, r: 8 + Math.random() * 12, life: 1 });
  }

  function frame(now) {
    const t = (now - start) / 1000;
    c.fillStyle = '#05050a'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(120,10,25,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, u = Math.min(W, H) / 700;

    if (t < 2.4) emblem(cx, cy - 20 * u, u * (1.2 + 0.15 * ease(t / 2.4)), ease(t / 1.2));
    else emblem(cx, cy - 20 * u, u * 1.35 * (1 - ease((t - 2.4) / 0.8) * 0.55), 1 - ease((t - 2.4) / 0.8) * 0.8);

    const wa = ease((t - 1.6) / 0.8);
    const wx = cx - 260 * u + (1 - wa) * -120 * u, wy = cy + 120 * u, muzzleX = wx + 150 * u * 1.4, muzzleY = wy - 4 * u;
    if (t > 1.6 && t < 4.2) weapon(wx, wy, u * 1.4, wa * (t > 3.5 ? Math.max(0, 1 - (t - 3.5) / 0.6) : 1));
    if (t > 3.0 && !shotFired) fire(muzzleX, muzzleY);
    if (shotFired) {
      const st = t - 3.0;
      if (st < 0.12) { const r = (1 - st / 0.12) * 70 * u; const f = c.createRadialGradient(muzzleX, muzzleY, 0, muzzleX, muzzleY, r); f.addColorStop(0, '#fff'); f.addColorStop(.4, '#ffd166'); f.addColorStop(1, 'rgba(255,80,0,0)'); c.fillStyle = f; c.fillRect(muzzleX - r, muzzleY - r, r * 2, r * 2); }
      const bx = muzzleX + Math.min(1, st / 0.35) * (W - muzzleX + 100); // bullet + tracer
      if (st < 0.6) { const tg = c.createLinearGradient(muzzleX, 0, bx, 0); tg.addColorStop(0, 'rgba(0,229,255,0)'); tg.addColorStop(1, 'rgba(255,255,255,.95)'); c.strokeStyle = tg; c.lineWidth = 3 * u + 1; c.beginPath(); c.moveTo(muzzleX, muzzleY); c.lineTo(bx, muzzleY); c.stroke(); }
      if (st > 0.3 && !revealed) { revealed = true; sfx.reveal(); }
    }
    for (const p of sparks) { p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.life -= 0.025; c.globalAlpha = Math.max(0, p.life); c.fillStyle = p.c; c.fillRect(p.x, p.y, 3, 3); }
    for (const p of smoke) { p.x += p.vx; p.y += p.vy; p.r += 0.5; p.life -= 0.012; c.globalAlpha = Math.max(0, p.life) * 0.25; c.fillStyle = '#999'; c.beginPath(); c.arc(p.x, p.y, p.r, 0, 7); c.fill(); }
    c.globalAlpha = 1;

    if (revealed) { // title reveal
      const rt = t - 3.3, a = ease(rt / 1.0), size = Math.min(W / 9, 120 * (H / 700 + 0.3));
      c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `900 ${size}px Impact, 'Arial Black', sans-serif`;
      c.globalAlpha = a; c.shadowColor = RED; c.shadowBlur = 40;
      const gr = c.createLinearGradient(0, cy - size, 0, cy + size); gr.addColorStop(0, '#fff3c4'); gr.addColorStop(.5, GOLD); gr.addColorStop(1, '#8a5a00');
      c.fillStyle = gr; c.fillText('ROYAL REBELS', cx, cy - 10 * u + (1 - ease(rt / 1.2)) * 40);
      c.shadowBlur = 0; c.font = `700 ${size * 0.17}px 'Segoe UI', sans-serif`; c.fillStyle = '#e8e8ee'; c.globalAlpha = ease((rt - 1) / 0.8);
      c.letterSpacing = '6px'; c.fillText('RULE THE BATTLE. OWN THE CROWN.', cx, cy + size * 0.65);
      c.restore();
    }
    if (t > 7.2 && !done) return finish();
    raf = requestAnimationFrame(frame);
  }
  function finish() { if (done) return; done = true; cancelAnimationFrame(raf); removeEventListener('resize', resize); onDone(); }
  raf = requestAnimationFrame(frame);
  return { skip: finish };
}
