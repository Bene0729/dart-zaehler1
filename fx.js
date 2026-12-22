// Töne (Web Audio, ohne Dateien) und kleine Effekte: Banner, Konfetti, Wackeln, Hochzählen
import { S } from './core.js?v=7';

const reduced = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const fxOn = () => S.setup.audio.fx !== false;

// ---- Töne -------------------------------------------------------------------
let ctx = null, out = null, noiseBuf = null, spoke = false;

// Beim ersten Tippen: Audio und Sprache freischalten (iPhone braucht dafür eine Berührung)
export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ctx = new AC();
        out = ctx.createGain(); out.gain.value = 0.9;
        const comp = ctx.createDynamicsCompressor();
        out.connect(comp).connect(ctx.destination);
        const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
        s.buffer = b; s.connect(ctx.destination); s.start(0);
      }
    }
    if (ctx && ctx.state !== 'running') ctx.resume();
  } catch { ctx = null; }
  if (!spoke && S.setup.voice && 'speechSynthesis' in window) {
    spoke = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* egal */ }
  }
}

function ready() {
  if (!S.setup.audio.sounds || !ctx) return false;
  if (ctx.state !== 'running') { try { ctx.resume(); } catch { /* egal */ } }
  return ctx.state !== 'closed';
}

function tone(f, at, dur, { type = 'sine', vol = 0.18, to = 0, attack = 0.006 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at); o.stop(at + dur + 0.05);
}

function noise(at, dur, { freq = 1800, q = 1, vol = 0.3 } = {}) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.25), ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(out);
  s.start(at); s.stop(at + dur + 0.02);
}

const notes = (list, at, step, o) => list.forEach((f, i) => tone(f, at + i * step, o.dur || 0.2, o));

export const sound = {
  // Dart steckt: dumpfer Einschlag, bei Double/Triple ein heller Klang dazu
  hit(d) {
    if (!ready()) return;
    const t = ctx.currentTime;
    if (!d || d.n === 0) { tone(120, t, 0.12, { vol: 0.22, to: 60 }); return; }
    noise(t, 0.05, { freq: 2200, q: 1.4, vol: 0.32 });
    tone(170, t, 0.1, { vol: 0.3, to: 70 });
    if (d.m === 3) tone(1320, t + 0.03, 0.16, { type: 'triangle', vol: 0.09 });
    else if (d.m === 2 || d.n === 25) tone(990, t + 0.03, 0.14, { type: 'triangle', vol: 0.08 });
  },
  bust() {
    if (!ready()) return;
    const t = ctx.currentTime;
    tone(330, t, 0.2, { type: 'triangle', vol: 0.2, to: 220 });
    tone(247, t + 0.2, 0.34, { type: 'triangle', vol: 0.2, to: 150 });
  },
  ton() {
    if (!ready()) return;
    notes([784, 1047], ctx.currentTime, 0.1, { type: 'triangle', vol: 0.12, dur: 0.18 });
  },
  big() {
    if (!ready()) return;
    const t = ctx.currentTime;
    notes([523, 659, 784, 1047, 1319], t, 0.09, { type: 'triangle', vol: 0.14, dur: 0.22 });
    [1047, 1319, 1568].forEach(f => tone(f, t + 0.5, 0.9, { type: 'sine', vol: 0.08, attack: 0.02 }));
    noise(t + 0.45, 0.5, { freq: 6000, q: 0.7, vol: 0.06 });
  },
  leg() {
    if (!ready()) return;
    notes([659, 784, 1047], ctx.currentTime, 0.11, { type: 'triangle', vol: 0.14, dur: 0.24 });
  },
  win() {
    if (!ready()) return;
    const t = ctx.currentTime;
    notes([392, 523, 659, 784], t, 0.12, { type: 'triangle', vol: 0.14, dur: 0.2 });
    [523, 659, 784, 1047].forEach(f => tone(f, t + 0.5, 1.1, { type: 'triangle', vol: 0.07, attack: 0.02 }));
  },
  test() { this.hit({ n: 20, m: 3 }); setTimeout(() => this.leg(), 350); }
};

// ---- Bild-Effekte ---------------------------------------------------------------
export function restart(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function shake(el) { if (fxOn()) restart(el, 'shake'); }

// Großer Schriftzug mitten im Bild (180, GAME SHOT …)
export function banner(text, cls = '', sub = '') {
  if (!fxOn()) return;
  document.querySelector('.fx-banner')?.remove();
  const b = document.createElement('div');
  b.className = `fx-banner ${cls}`;
  b.setAttribute('aria-hidden', 'true');
  b.innerHTML = `<b></b>${sub ? '<small></small>' : ''}`;
  b.querySelector('b').textContent = text;
  if (sub) b.querySelector('small').textContent = sub;
  document.body.appendChild(b);
  setTimeout(() => b.remove(), 1900);
}

// Zahl hoch- oder runterzählen
export function countTo(el, from, to, dur = 420) {
  if (!el || !fxOn() || reduced() || !Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
  const t0 = performance.now(), text = String(to);
  const step = now => {
    if (!el.isConnected || el.dataset.to !== text) return;
    const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
    el.textContent = Math.round(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step); else el.textContent = text;
  };
  el.dataset.to = text;
  el.textContent = from;
  requestAnimationFrame(step);
}

const COLORS = ['#c8261f', '#e03a31', '#1d9c57', '#4fc283', '#e2b33c', '#f2e7ca'];
let confT = 0;
export function confetti(big = false) {
  if (!fxOn() || reduced()) return;
  document.querySelector('.fx-confetti')?.remove();
  cancelAnimationFrame(confT);
  const c = document.createElement('canvas');
  c.className = 'fx-confetti';
  c.setAttribute('aria-hidden', 'true');
  document.body.appendChild(c);
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = innerWidth, H = innerHeight;
  c.width = W * dpr; c.height = H * dpr;
  const x = c.getContext('2d');
  if (!x) { c.remove(); return; }
  x.scale(dpr, dpr);
  const n = big ? 160 : 80;
  const parts = Array.from({ length: n }, (_, i) => {
    const left = i % 2 === 0, a = (8 + Math.random() * 34) * Math.PI / 180, v = (big ? 12 : 10) + Math.random() * 7;
    return {
      x: left ? W * 0.08 : W * 0.92, y: H * 0.78, vx: Math.sin(a) * v * (left ? 1 : -1), vy: -Math.cos(a) * v,
      w: 6 + Math.random() * 6, h: 4 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.35,
      c: COLORS[i % COLORS.length]
    };
  });
  const t0 = performance.now(), life = big ? 3200 : 2300;
  let last = t0;
  const frame = now => {
    const k = (now - t0) / life, dt = Math.min(3, (now - last) / 16.7);
    last = now;
    x.clearRect(0, 0, W, H);
    if (k >= 1 || !c.isConnected) { c.remove(); return; }
    x.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
    const damp = 0.985 ** dt;
    for (const p of parts) {
      p.vy += 0.32 * dt; p.vx *= damp; p.vy *= damp;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      x.save(); x.translate(p.x, p.y); x.rotate(p.r);
      x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
      x.restore();
    }
    confT = requestAnimationFrame(frame);
  };
  confT = requestAnimationFrame(frame);
}
