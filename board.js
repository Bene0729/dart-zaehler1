// Geometrie und Wertung eines Steeldart-Boards. Alle Maße in Millimetern,
// Ursprung im Bullseye, x nach rechts, y nach unten, 20 oben.

export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

export const R = {
  bull: 6.35,   // Bullseye (Doppel-Bull, 50)
  outer: 15.9,  // Single-Bull (25)
  tIn: 99, tOut: 107,   // Triple-Ring
  dIn: 162, dOut: 170,  // Doppel-Ring
  edge: 225.5           // Board-Rand
};

// Wert eines Treffers an Position (x, y) in mm.
// Ergebnis {n, m}: n = Feld (1–20, 25, 0 = daneben), m = Faktor (1, 2, 3).
export function scoreAt(x, y) {
  const r = Math.hypot(x, y);
  if (r <= R.bull) return { n: 25, m: 2 };
  if (r <= R.outer) return { n: 25, m: 1 };
  if (r > R.dOut) return { n: 0, m: 1 };
  const a = Math.atan2(x, -y) * 180 / Math.PI;
  const i = Math.floor(((((a + 9) % 360) + 360) % 360) / 18);
  const m = r >= R.tIn && r <= R.tOut ? 3 : r >= R.dIn ? 2 : 1;
  return { n: ORDER[i], m };
}

export const value = d => d.n * d.m;

export function label(d) {
  if (!d) return '';
  if (d.n === 0) return '0';
  if (d.n === 25) return d.m === 2 ? 'Bull' : '25';
  return (d.m === 3 ? 'T' : d.m === 2 ? 'D' : '') + d.n;
}

// Gesprochene Form für die Ansage
export function spoken(d) {
  if (d.n === 0) return 'daneben';
  if (d.n === 25) return d.m === 2 ? 'Bullseye' : 'Single Bull';
  return (d.m === 3 ? 'Triple ' : d.m === 2 ? 'Doppel ' : '') + d.n;
}

// Punkt auf dem Board: Winkel in Grad (0 = oben, im Uhrzeigersinn)
const pt = (r, a) => {
  const t = a * Math.PI / 180;
  return [r * Math.sin(t), -r * Math.cos(t)];
};
const f = n => n.toFixed(2);

function sector(r0, r1, a0, a1) {
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return `M${f(x0)} ${f(y0)}A${r1} ${r1} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 0 0 ${f(x3)} ${f(y3)}Z`;
}

const C = { black: '#1b1b19', cream: '#efe2c0', red: '#d7262b', green: '#13924f' };

// SVG-Dartboard; hits: [{x, y, t}] werden als Markierungen gezeichnet
export function boardSVG({ hits = [], numbers = true, cls = '', hitR = 9 } = {}) {
  let s = `<svg class="${cls}" viewBox="-230 -230 460 460" role="img" aria-label="Dartboard">`;
  s += `<circle r="225.5" fill="#0c0c0b"/>`;
  ORDER.forEach((n, i) => {
    const a0 = i * 18 - 9, a1 = a0 + 18, even = i % 2 === 0;
    const single = even ? C.black : C.cream, ring = even ? C.red : C.green;
    s += `<path d="${sector(R.dIn, R.dOut, a0, a1)}" fill="${ring}"/>`;
    s += `<path d="${sector(R.tOut, R.dIn, a0, a1)}" fill="${single}"/>`;
    s += `<path d="${sector(R.tIn, R.tOut, a0, a1)}" fill="${ring}"/>`;
    s += `<path d="${sector(R.outer, R.tIn, a0, a1)}" fill="${single}"/>`;
    if (numbers) {
      const [x, y] = pt(197, i * 18);
      s += `<text x="${f(x)}" y="${f(y)}" class="bn">${n}</text>`;
    }
  });
  s += `<circle r="${R.outer}" fill="${C.green}"/><circle r="${R.bull}" fill="${C.red}"/>`;
  s += `<g fill="none" stroke="#a9a9a2" stroke-width=".8" opacity=".7">`;
  for (const r of [R.outer, R.tIn, R.tOut, R.dIn, R.dOut]) s += `<circle r="${r}"/>`;
  for (let i = 0; i < 20; i++) {
    const [x0, y0] = pt(R.outer, i * 18 + 9), [x1, y1] = pt(R.dOut, i * 18 + 9);
    s += `<line x1="${f(x0)}" y1="${f(y0)}" x2="${f(x1)}" y2="${f(y1)}"/>`;
  }
  s += `</g>`;
  hits.forEach((h, i) => {
    s += `<g class="hit"><circle cx="${f(h.x)}" cy="${f(h.y)}" r="${hitR}"/><text x="${f(h.x)}" y="${f(h.y)}"${hitR !== 9 ? ` style="font-size:${Math.round(hitR * 1.45)}px"` : ''}>${h.t ?? i + 1}</text></g>`;
  });
  return s + `</svg>`;
}
