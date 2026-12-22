// Kamera-Erkennung: vergleicht jedes Bild mit einem Referenzbild des Boards.
// Sobald nach einer Bewegung wieder Ruhe herrscht, wird die Veränderung
// ausgewertet: kleine Veränderung = neuer Dart, große = Hand/Person (Darts ziehen).
import { scoreAt, R } from './board.js?v=7';

// Kalibrierpunkte: äußerer Rand des Doppelrings in der Mitte von 20, 6, 3 und 11
export const CAL_BOARD = [{ x: 0, y: -R.dOut }, { x: R.dOut, y: 0 }, { x: 0, y: R.dOut }, { x: -R.dOut, y: 0 }];
export const CAL_NAMES = ['20', '6', '3', '11'];
export const CAL_DEFAULT = [{ x: 0.5, y: 0.22 }, { x: 0.78, y: 0.5 }, { x: 0.5, y: 0.78 }, { x: 0.22, y: 0.5 }];

// Homographie aus 4 Punktpaaren (src -> dst)
export function solveH(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i], u = dst[i].x, v = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((row, i) => row[8] / row[i]), 1];
}

export function mapH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return { x: (H[0] * x + H[1] * y + H[2]) / w, y: (H[3] * x + H[4] * y + H[5]) / w, w };
}

export function invH(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A / det, -(b * i - c * h) / det, (b * f - c * e) / det,
    B / det, (a * i - c * g) / det, -(a * f - c * d) / det,
    C / det, -(a * h - b * g) / det, (a * e - b * d) / det];
}

// Lage der Kamera relativ zum Board (in mm), aus der Homographie Board -> Bild.
// Brennweite geschätzt wie bei der Hauptkamera eines iPhones (~69° Bildwinkel).
// Ein Dart ragt im entzerrten Bild immer von seiner Spitze weg von diesem Fußpunkt.
export function cameraFoot(H, f, cx, cy) {
  const col = j => { const z = H[6 + j]; return [(H[j] - cx * z) / f, (H[3 + j] - cy * z) / f, z]; };
  const m1 = col(0), m2 = col(1), m3 = col(2);
  let l = 2 / (Math.hypot(...m1) + Math.hypot(...m2));
  if (m3[2] * l < 0) l = -l;
  const r1 = m1.map(v => v * l), r2 = m2.map(v => v * l), t = m3.map(v => v * l);
  const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return { x: -dot(r1, t), y: -dot(r2, t), z: -dot(r3, t) };
}

const MAX_SIDE = 960;     // Analyse-Auflösung des Board-Ausschnitts (lange Seite)
const FOCAL = 0.72;       // Brennweite relativ zur langen Bildseite
const MASK_R = R.edge * 1.22;
const BIG_MOTION = 0.04;  // Anteil der Boardfläche: ab hier Hand/Person im Bild
const BIG_CHANGE = 0.05;
const MIN_CHANGE = 0.0004;
const TOUCH_MS = 1200;    // so lange nach dem Antippen des Handys gilt Bewegung als Wackeln

export class Detector {
  constructor(video) {
    this.video = video;
    this.cv = document.createElement('canvas');
    this.ctx = this.cv.getContext('2d', { willReadFrequently: true });
    this.opts = { sens: 30, shadow: true, tipLen: 26 };
    this.cal = null; this.geo = null; this.ref = null;
    this.state = 'off'; this.paused = false;
    this.noise = 0.0002; this.sigma = 3; this.hist = []; this.accN = 0;
    this.handlers = {};
    this.timer = 0;
    this.touchT = -Infinity; this.dartCf = 0;
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); return this; }
  emit(ev, data) { for (const fn of this.handlers[ev] || []) fn(data); }
  status(s, extra = {}) { this.st = s; this.emit('status', { s, ...extra }); }

  setCal(pts) { this.cal = pts ? pts.map(p => ({ x: p.x, y: p.y })) : null; this.geo = null; if (this.state !== 'off') this.relearn(); }
  setOpts(o) { Object.assign(this.opts, o); }
  relearn() { this.state = 'learn'; this.accN = 0; this.ref = null; this.hist = []; this.dartCf = 0; this.status('learn'); }
  // Das Handy wurde angetippt: das Wackeln danach ist keine Hand am Board
  touched(now = performance.now()) { this.touchT = now; }
  pause(p) { this.paused = p; if (!p && this.state !== 'off') this.relearn(); else this.status(p ? 'paused' : this.st); }

  start() {
    if (this.timer) return;
    this.relearn();
    const loop = () => {
      this.timer = setTimeout(loop, 90);
      try { this.tick(); } catch (e) { console.error(e); }
    };
    loop();
  }

  stop() { clearTimeout(this.timer); this.timer = 0; this.state = 'off'; }

  tick() {
    const v = this.video;
    if (!v.videoWidth || !v.videoHeight || v.readyState < 2) return;
    this.grab(v, v.videoWidth, v.videoHeight, performance.now());
    this.emit('frame');
  }

  // Ausschnitt um das Board aus einer Bildquelle (Video oder Canvas) holen und auswerten
  grab(src, vw, vh, now) {
    if (!this.cal) return;
    const c = this.crop(vw, vh);
    if (!c) { this.status('nocal'); return; }
    if (this.cv.width !== c.aw || this.cv.height !== c.ah) { this.cv.width = c.aw; this.cv.height = c.ah; }
    this.ctx.drawImage(src, c.x0, c.y0, c.w, c.h, 0, 0, c.aw, c.ah);
    this.process(this.ctx.getImageData(0, 0, c.aw, c.ah).data, c.aw, c.ah, now);
  }

  crop(vw, vh) {
    const k = this.cropC;
    if (k && k.vw === vw && k.vh === vh && k.cal === this.cal) return k.c;
    let c = null;
    const H = solveH(CAL_BOARD, this.cal.map(p => ({ x: p.x * vw, y: p.y * vh })));
    if (H) {
      let x0 = vw, y0 = vh, x1 = 0, y1 = 0;
      for (let a = 0; a < 360; a += 3) {
        const t = a * Math.PI / 180, p = mapH(H, MASK_R * Math.sin(t), -MASK_R * Math.cos(t));
        if (p.w <= 0) continue;
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      x0 = Math.max(0, Math.floor(x0) - 4); y0 = Math.max(0, Math.floor(y0) - 4);
      x1 = Math.min(vw, Math.ceil(x1) + 4); y1 = Math.min(vh, Math.ceil(y1) + 4);
      const w = x1 - x0, h = y1 - y0;
      if (w > 40 && h > 40) {
        const sc = Math.min(1, MAX_SIDE / Math.max(w, h));
        c = { x0, y0, w, h, sc, vw, vh, aw: Math.round(w * sc), ah: Math.round(h * sc) };
      }
    }
    this.cropC = { vw, vh, cal: this.cal, c };
    this.geo = null;
    return c;
  }

  // Geometrie (Homographie, Maske) für eine Analysegröße vorbereiten
  geom(aw, ah) {
    if (this.geo && this.geo.aw === aw && this.geo.ah === ah) return this.geo;
    // Ausschnitt-Koordinaten: (Videopixel - Ursprung) * Maßstab
    const c = this.cropC?.c || { x0: 0, y0: 0, sc: 1, vw: aw, vh: ah };
    const toA = (x, y) => ({ x: (x - c.x0) * c.sc, y: (y - c.y0) * c.sc });
    const H = solveH(CAL_BOARD, this.cal.map(p => toA(p.x * c.vw, p.y * c.vh)));
    const Hi = H && invH(H);
    if (!Hi) return (this.geo = null);
    let x0 = aw, y0 = ah, x1 = 0, y1 = 0;
    for (let a = 0; a < 360; a += 3) {
      const t = a * Math.PI / 180, p = mapH(H, MASK_R * Math.sin(t), -MASK_R * Math.cos(t));
      if (p.w <= 0) continue;
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    x0 = Math.max(1, Math.floor(x0)); y0 = Math.max(1, Math.floor(y0));
    x1 = Math.min(aw - 2, Math.ceil(x1)); y1 = Math.min(ah - 2, Math.ceil(y1));
    const idx = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const b = mapH(Hi, x + 0.5, y + 0.5);
      if (b.w > 0 && b.x * b.x + b.y * b.y < MASK_R * MASK_R) idx.push(y * aw + x);
    }
    const mask = Int32Array.from(idx), n = mask.length;
    if (n < 500) return (this.geo = null);
    this.geo = {
      aw, ah, H, Hi, mask,
      foot: cameraFoot(H, FOCAL * Math.max(c.vw, c.vh) * c.sc, ...Object.values(toA(c.vw / 2, c.vh / 2))),
      crop: c,
      pxmm: Math.sqrt(n / (Math.PI * MASK_R * MASK_R)),
      prev: new Uint8Array(n), bin: new Uint8Array(aw * ah), hasPrev: false,
      cur: new Float32Array(n * 3), acc: new Float32Array(n * 3), avg: new Float32Array(n * 3)
    };
    if (this.state !== 'off') this.relearn();
    return this.geo;
  }

  // Bildpunkte der Maske als Float-RGB (gemittelt über ruhige Frames)
  load(d, g) {
    const { mask } = g, n = mask.length, cur = g.cur;
    for (let k = 0, j = 0; k < n; k++, j += 3) { const i = mask[k] * 4; cur[j] = d[i]; cur[j + 1] = d[i + 1]; cur[j + 2] = d[i + 2]; }
  }
  setRef(src) { this.ref = Float32Array.from(src); this.refT = this.now; }
  avg(g) { const a = g.acc, out = g.avg, f = 1 / this.accN; for (let j = 0; j < a.length; j++) out[j] = a[j] * f; return out; }

  // Ein Bild verarbeiten (RGBA-Daten in Analysegröße)
  process(d, aw, ah, now) {
    if (!this.cal) return;
    this.now = now;
    const g = this.geom(aw, ah);
    if (!g) { this.status('nocal'); return; }
    const { mask, prev } = g, n = mask.length;
    const MT = Math.max(12 + this.opts.sens * 0.3, 5 * this.sigma);
    let mv = 0, sd = 0, sn = 0;
    for (let k = 0; k < n; k++) {
      const i = mask[k] * 4;
      const L = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
      const e = L - prev[k];
      if (e > MT || e < -MT) mv++;
      if ((k & 7) === 0) { sd += e * e; sn++; }
      prev[k] = L;
    }
    if (!g.hasPrev) { g.hasPrev = true; return; }
    const mf = mv / n, sig = Math.sqrt(sd / Math.max(1, sn));
    const still = mf < Math.max(0.0004, this.noise * 3);
    // Ruhige Frames aufsummieren (Mittelwert senkt das Rauschen)
    this.load(d, g);
    if (still && this.state !== 'watch') {
      const a = g.acc, c = g.cur;
      if (!this.accN) a.set(c); else for (let j = 0; j < a.length; j++) a[j] += c[j];
      this.accN++;
    } else this.accN = 0;

    if (this.state === 'learn') {
      this.hist.push([mf, sig]);
      if (this.hist.length > 12) this.hist.shift();
      if (this.hist.length >= 6) {
        const med = i => { const v = this.hist.map(h => h[i]).sort((a, b) => a - b); return v[v.length >> 1]; };
        this.sigma = Math.min(12, med(1) / Math.SQRT2);
        this.noise = Math.min(0.01, med(0));
      }
      if (this.accN >= 5) { this.setRef(this.avg(g)); this.base = this.ref.slice(); this.state = 'watch'; this.status(this.tipCal ? 'tipcal' : 'ready'); }
      return;
    }
    if (this.paused) { this.state = 'watch'; this.accN = 0; return; }
    const moving = mf > Math.max(0.0008, this.noise * 6), free = moving && now - this.touchT > TOUCH_MS;
    if (this.state === 'watch') {
      if (moving) {
        this.state = 'settle'; this.maxM = mf; this.free = free; this.accN = 0;
        this.status(mf > BIG_MOTION ? 'busy' : 'motion');
      } else if (this.ref) {
        // Referenz langsam nachführen (Lichtänderungen)
        this.noise = this.noise * 0.95 + mf * 0.05;
        this.sigma = this.sigma * 0.95 + Math.min(12, sig / Math.SQRT2) * 0.05;
        const r = this.ref, c = g.cur;
        for (let j = 0; j < r.length; j++) r[j] += (c[j] - r[j]) * 0.15;
      }
      return;
    }
    if (this.state === 'settle') {
      this.maxM = Math.max(this.maxM, mf);
      if (free) this.free = true;
      if (this.maxM > BIG_MOTION && this.st !== 'busy') this.status('busy');
      if (this.accN >= 4) this.analyze(this.avg(g), g);
    }
  }

  analyze(cur, g) {
    const { mask, aw, ah, bin } = g, ref = this.ref, n = mask.length;
    let sc = 0, sr = 0;
    for (let j = 0; j < cur.length; j += 9) { sc += cur[j] + cur[j + 1] + cur[j + 2]; sr += ref[j] + ref[j + 1] + ref[j + 2]; }
    const gain = Math.min(1.5, Math.max(0.67, sr / Math.max(1, sc)));
    const T = Math.max(this.opts.sens, 3 * this.sigma), shadow = this.opts.shadow;
    bin.fill(0);
    let cnt = 0, bx0 = aw, by0 = ah, bx1 = -1, by1 = -1;
    for (let k = 0, j = 0; k < n; k++, j += 3) {
      const p = mask[k];
      const r = cur[j] * gain, gg = cur[j + 1] * gain, b = cur[j + 2] * gain;
      const r0 = ref[j], g0 = ref[j + 1], b0 = ref[j + 2];
      if (Math.max(Math.abs(r - r0), Math.abs(gg - g0), Math.abs(b - b0)) <= T) continue;
      if (shadow) {
        // Schatten: gleichmäßig abgedunkelt, Farbe bleibt erhalten
        const L0 = (r0 * 77 + g0 * 150 + b0 * 29) / 256, L1 = (r * 77 + gg * 150 + b * 29) / 256;
        const kf = L1 / Math.max(1, L0);
        if (L0 > 45 && kf > 0.3 && kf < 0.93) {
          const res = Math.max(Math.abs(r - kf * r0), Math.abs(gg - kf * g0), Math.abs(b - kf * b0));
          if (res < 6 + 0.03 * L0 + this.sigma) continue;
        }
      }
      bin[p] = 1; cnt++;
      const x = p % aw, y = (p / aw) | 0;
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
    const cf = cnt / n;
    this.state = 'watch';
    if (this.tipCal) {
      // Kalibrierdart wird von Hand gesteckt: Referenz bleibt das leere Board, bis nur noch der Dart zu sehen ist
      if (cf > BIG_CHANGE || cf < MIN_CHANGE) { this.status('tipcal'); return; }
    } else {
      this.setRef(cur);
      // Große Bewegung heißt nur dann „Darts gezogen“, wenn sich am Board auch etwas geändert hat.
      // Läuft jemand vorbei oder wackelt das Handy beim Antippen, geht die Aufnahme weiter.
      const pulled = Math.min(0.003, Math.max(MIN_CHANGE, this.dartCf ? this.dartCf * 0.4 : 0.001));
      if (this.maxM > BIG_MOTION || cf > BIG_CHANGE) {
        const big = this.free && (cf > BIG_CHANGE || cf >= pulled);
        if (big) { this.dartCf = 0; this.base = this.ref.slice(); }
        this.emit(big ? 'big' : 'none', { cf, mm: this.maxM });
        this.status('ready');
        return;
      }
      if (cf < MIN_CHANGE) { this.emit('none', { cf }); this.status('ready'); return; }
    }
    const blob = this.blob(g, { x0: bx0, y0: by0, x1: bx1, y1: by1 });
    if (!blob || blob.n < Math.max(15, MIN_CHANGE * n * 0.6)) { this.emit('none', { cf }); this.status(this.tipCal ? 'tipcal' : 'ready'); return; }
    // Beim Antippen leicht verrutscht: viele verstreute Kanten statt eines zusammenhängenden Darts
    if (!this.tipCal && !this.free && blob.n < cnt * 0.5) { this.emit('none', { cf }); this.status('ready'); return; }
    // Sieht die Stelle wieder aus wie das leere Board, ist kein Dart dazugekommen, sondern einer herausgefallen
    if (!this.tipCal && this.dartCf) {
      const back = this.backToBase(cur, g, T);
      if (back.same > 0.6) { this.emit('fell', { cf, empty: back.rest < MIN_CHANGE * 1.5 }); this.status('ready'); return; }
    }
    const tip = this.tip(g, blob);
    if (this.tipCal) {
      // Spitzenlänge suchen, bei der die Spitze genau im Bullseye landet
      const guess = tip.est(26);
      if (Math.hypot(guess.x, guess.y) > 60) { this.status('tipcal'); return; }
      let best = 0, be = Infinity;
      for (let len = 0; len <= 45; len += 0.5) {
        const t = tip.est(len), e = Math.hypot(t.x, t.y);
        if (e < be) { be = e; best = len; }
      }
      this.tipCal = false;
      this.setRef(cur);
      this.opts.tipLen = best;
      this.emit('tipcal', { len: best, err: be });
      this.status('ready');
      return;
    }
    const b = mapH(g.Hi, tip.x, tip.y);
    const s = scoreAt(b.x, b.y);
    const c = g.crop, nx = x => (c.x0 + x / c.sc) / c.vw, ny = y => (c.y0 + y / c.sc) / c.vh;
    const hit = { x: b.x, y: b.y, s, ix: nx(tip.x), iy: ny(tip.y), box: [nx(blob.x0), ny(blob.y0), nx(blob.x1), ny(blob.y1)], cf };
    this.dartCf = this.dartCf ? Math.min(this.dartCf, cf) : cf;
    this.emit('dart', hit);
    this.status('hit', { hit: s });
  }

  // Vergleich mit dem leeren Board: same = Anteil der geänderten Punkte, die jetzt wieder leer sind,
  // rest = Anteil des Boards, der noch anders aussieht
  backToBase(cur, g, T) {
    const { mask, bin } = g, base = this.base, n = mask.length;
    if (!base || base.length !== cur.length) return { same: 0, rest: 1 };
    let sc = 0, sb = 0;
    for (let j = 0; j < cur.length; j += 9) { sc += cur[j] + cur[j + 1] + cur[j + 2]; sb += base[j] + base[j + 1] + base[j + 2]; }
    const gain = Math.min(1.5, Math.max(0.67, sb / Math.max(1, sc)));
    let changed = 0, same = 0, rest = 0;
    for (let k = 0, j = 0; k < n; k++, j += 3) {
      const off = Math.max(Math.abs(cur[j] * gain - base[j]), Math.abs(cur[j + 1] * gain - base[j + 1]), Math.abs(cur[j + 2] * gain - base[j + 2])) > T;
      if (off) rest++;
      if (bin[mask[k]]) { changed++; if (!off) same++; }
    }
    return { same: same / Math.max(1, changed), rest: rest / n };
  }

  // Nächster Dart (von Hand ins Bullseye gesteckt) misst die sichtbare Spitzenlänge
  calibrateTip(on = true) {
    this.tipCal = on;
    if (on) this.relearn(); else this.status(this.st === 'tipcal' ? 'ready' : this.st);
  }

  // Zusammenhängende Pixel des neuen Darts finden (Rauschen entfernen, Lücken schließen)
  blob(g, bb) {
    const { aw, ah, bin } = g;
    const pad = 6;
    const x0 = Math.max(1, bb.x0 - pad), y0 = Math.max(1, bb.y0 - pad);
    const x1 = Math.min(aw - 2, bb.x1 + pad), y1 = Math.min(ah - 2, bb.y1 + pad);
    const W = x1 - x0 + 1, H = y1 - y0 + 1;
    if (W < 2 || H < 2) return null;
    const cl = new Uint8Array(W * H);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * aw + x;
      if (!bin[p]) continue;
      const nb = bin[p - 1] + bin[p + 1] + bin[p - aw] + bin[p + aw] + bin[p - aw - 1] + bin[p - aw + 1] + bin[p + aw - 1] + bin[p + aw + 1];
      if (nb >= 2) cl[(y - y0) * W + (x - x0)] = 1;
    }
    // Dilatation (Kastenfilter) überbrückt dünne, nicht erkannte Stellen wie den Schaft
    const r = Math.max(2, Math.round(g.pxmm * 4));
    const tmp = new Uint8Array(W * H), dil = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      let run = 0;
      const o = y * W;
      for (let x = 0; x < W + r; x++) {
        if (x < W) run += cl[o + x];
        if (x - 2 * r - 1 >= 0) run -= cl[o + x - 2 * r - 1];
        const cx = x - r;
        if (cx >= 0 && cx < W) tmp[o + cx] = run > 0 ? 1 : 0;
      }
    }
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = 0; y < H + r; y++) {
        if (y < H) run += tmp[y * W + x];
        if (y - 2 * r - 1 >= 0) run -= tmp[(y - 2 * r - 1) * W + x];
        const cy = y - r;
        if (cy >= 0 && cy < H) dil[cy * W + x] = run > 0 ? 1 : 0;
      }
    }
    // Komponenten
    const lab = new Int32Array(W * H), comps = [];
    const stack = [];
    for (let s = 0; s < W * H; s++) {
      if (!dil[s] || lab[s]) continue;
      const id = comps.length + 1, c = { id, n: 0, x0: W, y0: H, x1: 0, y1: 0, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0 };
      lab[s] = id; stack.push(s);
      while (stack.length) {
        const q = stack.pop(), qx = q % W, qy = (q / W) | 0;
        if (cl[q]) { c.n++; c.sx += qx; c.sy += qy; c.sxx += qx * qx; c.syy += qy * qy; c.sxy += qx * qy; if (qx < c.x0) c.x0 = qx; if (qx > c.x1) c.x1 = qx; if (qy < c.y0) c.y0 = qy; if (qy > c.y1) c.y1 = qy; }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = qx + dx, ny = qy + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const nq = ny * W + nx;
          if (dil[nq] && !lab[nq]) { lab[nq] = id; stack.push(nq); }
        }
      }
      if (c.n) comps.push(c);
    }
    if (!comps.length) return null;
    comps.sort((a, b) => b.n - a.n);
    const main = comps[0], reach = 110 * g.pxmm;
    // Teile desselben Darts liegen (auf das Board entzerrt) auf einer Linie, die vom Fußpunkt
    // der Kamera wegzeigt. Schatten und andere Reste liegen abseits und werden verworfen.
    const toB = c => mapH(g.Hi, x0 + c.sx / c.n, y0 + c.sy / c.n);
    const mb = toB(main), foot = g.foot;
    let rx = mb.x - foot.x, ry = mb.y - foot.y;
    const rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
    const cand = comps.filter(c => {
      if (c === main) return true;
      if (c.n < main.n * 0.08) return false;
      const gx = Math.max(0, c.x0 - main.x1, main.x0 - c.x1), gy = Math.max(0, c.y0 - main.y1, main.y0 - c.y1);
      if (Math.hypot(gx, gy) >= reach) return false;
      const cb = toB(c), vx = cb.x - mb.x, vy = cb.y - mb.y, vl = Math.hypot(vx, vy);
      return vl < 15 || Math.abs(vx * rx + vy * ry) / vl > 0.9;
    });
    const keep = new Set(cand.map(c => c.id));
    const xs = [], ys = [];
    let bx0 = aw, by0 = ah, bx1 = 0, by1 = 0;
    for (let q = 0; q < W * H; q++) {
      if (!cl[q] || !keep.has(lab[q])) continue;
      const x = x0 + (q % W), y = y0 + ((q / W) | 0);
      xs.push(x); ys.push(y);
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
    return { xs, ys, n: xs.length, x0: bx0, y0: by0, x1: bx1, y1: by1 };
  }

  // Spitze des Darts finden.
  // 1. Achse des Umrisses bestimmen; die Spitze ist das Ende, das dem Fußpunkt der Kamera näher liegt.
  // 2. Vorderkante des Barrels suchen (erste breite Stelle von der Spitze aus).
  // 3. Die dünne Stahlspitze ist oft unsichtbar: von der Barrel-Vorderkante aus mit bekannter
  //    Spitzenlänge auf die Boardebene zurückrechnen. Ist mehr Spitze sichtbar, gilt das Sichtbare.
  // Hough-Suche: der Streifen in Barrelbreite mit den meisten Pixeln, dessen Richtung höchstens 30°
  // von der Richtung „weg vom Kamera-Fußpunkt“ abweicht. Ein an der Spitze hängender Schatten fällt so heraus.
  band(g, { xs, ys, n }) {
    if (n < 20) return { xs, ys, n };
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += xs[i]; cy += ys[i]; }
    cx /= n; cy /= n;
    const foot = g.foot, B = mapH(g.Hi, cx, cy);
    const bx = B.x - foot.x, by = B.y - foot.y, bl = Math.hypot(bx, by);
    let base = 0, span = 90;
    if (B.w > 0 && bl > 30) {
      const P = mapH(g.H, B.x + bx / bl * 20, B.y + by / bl * 20);
      if (P.w > 0) { base = Math.atan2(P.y - cy, P.x - cx); span = 30; }
    }
    const w = Math.max(4, Math.round(9 * g.pxmm)), qs = new Float64Array(n);
    let best = null;
    for (let a = -span; a <= span; a += 1.5) {
      const phi = base + a * Math.PI / 180, sn = Math.sin(phi), cs = Math.cos(phi);
      let qmin = Infinity, qmax = -Infinity;
      for (let i = 0; i < n; i++) { const q = -(xs[i] - cx) * sn + (ys[i] - cy) * cs; qs[i] = q; if (q < qmin) qmin = q; if (q > qmax) qmax = q; }
      const nb = Math.ceil(qmax - qmin) + 2, hist = new Int32Array(nb);
      for (let i = 0; i < n; i++) hist[Math.floor(qs[i] - qmin)]++;
      let run = 0;
      for (let k = 0; k < Math.min(w, nb); k++) run += hist[k];
      for (let k = 0; k + w <= nb; k++) {
        if (k) run += hist[k + w - 1] - hist[k - 1];
        if (!best || run > best.c) best = { c: run, sn, cs, q0: qmin + k, q1: qmin + k + w };
      }
    }
    const pad = 2 * w, X = [], Y = [];
    for (let i = 0; i < n; i++) {
      const q = -(xs[i] - cx) * best.sn + (ys[i] - cy) * best.cs;
      if (q >= best.q0 - pad && q <= best.q1 + pad) { X.push(xs[i]); Y.push(ys[i]); }
    }
    return X.length >= 10 ? { xs: X, ys: Y, n: X.length } : { xs, ys, n };
  }

  tip(g, blob) {
    const { xs, ys, n } = this.band(g, blob);
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += xs[i]; cy += ys[i]; }
    cx /= n; cy /= n;
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const dx = xs[i] - cx, dy = ys[i] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
    sxx /= n; syy /= n; sxy /= n;
    const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const l1 = tr / 2 + disc, l2 = Math.max(1e-6, tr / 2 - disc);
    let ux, uy;
    if (Math.abs(sxy) > 1e-9) { ux = l1 - syy; uy = sxy; } else if (sxx >= syy) { ux = 1; uy = 0; } else { ux = 0; uy = 1; }
    let L = Math.hypot(ux, uy); ux /= L; uy /= L;
    const foot = g.foot;
    const footDist = (x, y) => { const b = mapH(g.Hi, x, y); return b.w > 0 ? Math.hypot(b.x - foot.x, b.y - foot.y) : Infinity; };
    const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.round((arr.length - 1) * f)))];
    let dx, dy;
    if (l1 / l2 > 5) {
      const ts = new Float64Array(n);
      for (let i = 0; i < n; i++) ts[i] = (xs[i] - cx) * ux + (ys[i] - cy) * uy;
      ts.sort();
      const tmin = q(ts, 0.01), tmax = q(ts, 0.99);
      if (footDist(cx + ux * tmin, cy + uy * tmin) <= footDist(cx + ux * tmax, cy + uy * tmax)) { dx = -ux; dy = -uy; } else { dx = ux; dy = uy; }
    } else {
      const bc = mapH(g.Hi, cx, cy);
      const vx = foot.x - bc.x, vy = foot.y - bc.y, vl = Math.hypot(vx, vy) || 1;
      const p = mapH(g.H, bc.x + vx / vl * 20, bc.y + vy / vl * 20);
      dx = p.x - cx; dy = p.y - cy;
      L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    }
    // s: Abstand entlang der Achse Richtung Spitze, p: seitlicher Abstand
    const ss = new Float64Array(n), pp = new Float64Array(n);
    for (let i = 0; i < n; i++) { const ex = xs[i] - cx, ey = ys[i] - cy; ss[i] = ex * dx + ey * dy; pp[i] = -ex * dy + ey * dx; }
    const sorted = Float64Array.from(ss).sort();
    const smax = q(sorted, 0.995), smin = sorted[0];
    // Breitenprofil von der Spitze her
    const nb = Math.max(1, Math.ceil(smax - smin) + 1);
    const pmin = new Float64Array(nb).fill(Infinity), pmax = new Float64Array(nb).fill(-Infinity);
    for (let i = 0; i < n; i++) {
      if (ss[i] > smax) continue;
      const b = Math.floor(smax - ss[i]);
      if (pp[i] < pmin[b]) pmin[b] = pp[i];
      if (pp[i] > pmax[b]) pmax[b] = pp[i];
    }
    const thin = Math.max(2.5, 3.5 * g.pxmm);
    let front = -1, run = 0, pc = 0;
    const wid = b => (pmax[b] >= pmin[b] ? pmax[b] - pmin[b] + 1 : 0);
    for (let b = 0; b < nb; b++) {
      if (wid(b) > thin) { if (++run === 3) { front = b - 2; break; } } else run = 0;
    }
    if (front >= 0) {
      // Die Spitze wird zum Barrel hin dicker: Vorderkante dort, wo 70 % der Barrelbreite erreicht sind
      const span = Math.max(6, Math.round(45 * g.pxmm)), ws = [];
      for (let b = front; b < Math.min(nb, front + span); b++) { const w = wid(b); if (w > thin && w <= 4 * thin) ws.push(w); }
      ws.sort((a, b) => a - b);
      const plateau = ws.length ? ws[ws.length >> 1] : thin;
      while (front < nb - 1 && wid(front) < 0.7 * plateau) front++;
    }
    const hasFront = front >= 0;
    if (!hasFront) front = 0;
    let pn = 0;
    for (let b = front; b < Math.min(nb, front + 3); b++) if (pmax[b] >= pmin[b]) { pc += (pmax[b] + pmin[b]) / 2; pn++; }
    pc /= pn || 1;
    // Linie des Darts (Bildkoordinaten): Punkt auf der Achse bei Abstand s
    const at = s => ({ x: cx + dx * s - dy * pc, y: cy + dy * s + dx * pc });
    const sFront = smax - front;
    const B = at(sFront), M = mapH(g.Hi, B.x, B.y);
    const hc = Math.abs(foot.z);
    // Spitze auf dem Board, wenn die Barrel-Vorderkante len mm (leicht nach oben geneigt) davor liegt;
    // anschließend auf die Linie des Darts projiziert
    const est = len => {
      const oz = len * 0.985, oy = -len * 0.17, k = hc > oz ? (hc - oz) / hc : 1;
      const P = mapH(g.H, foot.x + (M.x - foot.x) * k, foot.y + (M.y - foot.y) * k - oy);
      const s = P.w > 0 ? (P.x - cx) * dx + (P.y - cy) * dy : sFront;
      const A = at(s), b = mapH(g.Hi, A.x, A.y);
      return { s, x: b.x, y: b.y };
    };
    let sTip = smax;
    const len = this.opts.tipLen;
    if (len > 0 && hc && hasFront) {
      // Die Rechnung mit der kalibrierten Spitzenlänge ist der Normalfall. Reicht die sichtbare
      // Spitze weiter, gilt sie, solange die Länge plausibel bleibt (sonst Schatten oder Rauschen).
      const sEst = est(len).s, hi = est(len * 1.3).s;
      sTip = smax > sEst && smax <= hi ? smax : sEst;
    }
    const out = at(sTip);
    out.est = est;
    return out;
  }
}
