// Original synthesized audio (Web Audio). No samples, so there is nothing to license.
let ctx = null, master = null, musicGain = null, sfxGain = null, musicTimer = null, current = null;
export const vol = { music: 0.7, sfx: 0.8 };

export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.connect(master);
    setVolumes(vol.music * 100, vol.sfx * 100);
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function setVolumes(m, s) {
  vol.music = m / 100; vol.sfx = s / 100;
  if (musicGain) musicGain.gain.value = vol.music * 0.35;
  if (sfxGain) sfxGain.gain.value = vol.sfx;
}
function tone(freq, t0, dur, type = 'sine', gain = 0.2, dest = sfxGain, slideTo = null) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
}
let noiseBuf = null; // one shared 1s buffer; each shot plays a slice with a gain envelope (no per-shot allocation)
function noise(t0, dur, gain = 0.3, freq = 1800, dest = sfxGain) {
  if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.setValueAtTime(gain, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t0, Math.random() * 0.5, dur);
}
export const sfx = {
  click() { if (!ctx) return; tone(660, ctx.currentTime, 0.08, 'triangle', 0.15); },
  ok()    { if (!ctx) return; const t = ctx.currentTime; tone(523, t, 0.1, 'triangle', .18); tone(784, t + 0.08, 0.18, 'triangle', .18); },
  err()   { if (!ctx) return; tone(160, ctx.currentTime, 0.2, 'sawtooth', 0.12); },
  shot(kind = 'ar') {
    if (!ctx) return; const t = ctx.currentTime;
    if (kind === 'shotgun') { noise(t, 0.35, 0.9, 1400); tone(90, t, 0.25, 'square', 0.4, sfxGain, 40); }
    else if (kind === 'sniper') { noise(t, 0.5, 0.8, 2600); tone(120, t, 0.4, 'sawtooth', 0.4, sfxGain, 35); }
    else { noise(t, 0.12, 0.55, 3200); tone(180, t, 0.1, 'square', 0.25, sfxGain, 60); }
  },
  hit() { if (!ctx) return; tone(1200, ctx.currentTime, 0.05, 'square', 0.1); },
  kill() { if (!ctx) return; const t = ctx.currentTime; tone(440, t, 0.1, 'square', .15); tone(880, t + 0.08, 0.2, 'square', .15); },
  hurt() { if (!ctx) return; noise(ctx.currentTime, 0.15, 0.3, 500); },
  pickup() { if (!ctx) return; const t = ctx.currentTime; tone(600, t, 0.08, 'sine', .2); tone(900, t + .07, .1, 'sine', .2); },
  whoosh() { if (!ctx) return; noise(ctx.currentTime, 0.6, 0.25, 700); },
  boom() { if (!ctx) return; noise(ctx.currentTime, 0.8, 0.8, 600); tone(70, ctx.currentTime, 0.7, 'sine', 0.6, sfxGain, 30); },
  reveal() { if (!ctx) return; const t = ctx.currentTime; [110, 165, 220, 330].forEach((f, i) => tone(f, t + i * 0.05, 2.2, 'sawtooth', 0.09)); noise(t, 0.6, 0.4, 900); },
};

// Simple procedural music: each track is a chord loop + arpeggio, original compositions.
const TRACKS = {
  intro:   { bpm: 70,  chords: [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], wave: 'sawtooth', arp: false },
  lobby:   { bpm: 84,  chords: [[57, 60, 64], [55, 59, 62], [53, 57, 60], [55, 59, 62]], wave: 'triangle', arp: true },
  battle:  { bpm: 128, chords: [[45, 48, 52], [43, 47, 50], [41, 45, 48], [43, 47, 50]], wave: 'square', arp: true },
  victory: { bpm: 96,  chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]], wave: 'triangle', arp: true },
  event:   { bpm: 92,  chords: [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 61, 64]], wave: 'sawtooth', arp: true },
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
export function playMusic(name) {
  if (!ctx || current === name) return;
  stopMusic(); current = name;
  const tr = TRACKS[name]; if (!tr) return;
  const beat = 60 / tr.bpm; let bar = 0;
  const schedule = () => {
    const t = ctx.currentTime + 0.05, chord = tr.chords[bar % tr.chords.length];
    chord.forEach((m) => tone(mtof(m - 12), t, beat * 3.9, tr.wave, 0.12, musicGain));
    tone(mtof(chord[0] - 24), t, beat * 3.9, 'sine', 0.25, musicGain);
    if (tr.arp) for (let i = 0; i < 8; i++) tone(mtof(chord[i % 3] + (i > 4 ? 12 : 0)), t + i * beat / 2, beat * 0.45, 'triangle', 0.1, musicGain);
    bar++;
  };
  schedule(); musicTimer = setInterval(schedule, beat * 4000);
}
export function stopMusic() { clearInterval(musicTimer); musicTimer = null; current = null; }
