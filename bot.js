// Computer-Gegner: zielt wie ein Spieler (T20, Checkout-Weg, Cricket-Taktik)
// und streut seine Würfe mit einer Normalverteilung, je nach Stärke mehr oder weniger.
import { scoreAt, ORDER, value } from './board.js?v=5';
import * as G from './game.js?v=5';

// s = Streuung in mm (seitlich), höher heißt ungenauer. avg = ungefährer 3-Dart-Average bei 501.
export const LEVELS = [
  null,
  { name: 'Anfänger', s: 30, avg: 27 },
  { name: 'Hobby', s: 20, avg: 39 },
  { name: 'Vereinsspieler', s: 14, avg: 55 },
  { name: 'Stark', s: 10, avg: 70 },
  { name: 'Profi', s: 6.5, avg: 93 }
];
export const MAX_LEVEL = LEVELS.length - 1;

const ANGLE = Object.fromEntries(ORDER.map((n, i) => [n, i * 18]));
const RADIUS = { 1: 134, 2: 166, 3: 103 };

// Zielpunkt eines Feldes in mm (Mitte des Feldes)
export function aimPoint(t) {
  if (t.n === 25) return t.m === 2 ? [0, 0] : [0, -11];
  const a = ANGLE[t.n] * Math.PI / 180, r = RADIUS[t.m];
  return [r * Math.sin(a), -r * Math.cos(a)];
}

// 'T20' → {n: 20, m: 3}
export function parse(l) {
  if (l === 'Bull') return { n: 25, m: 2 };
  if (l === '25') return { n: 25, m: 1 };
  const m = l[0] === 'T' ? 3 : l[0] === 'D' ? 2 : 1;
  return { n: +(m > 1 ? l.slice(1) : l), m };
}

function gauss(rng) {
  let u = 0;
  while (!u) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

// Beliebte Reste für das Doppel, bestes zuerst
const LEAVE = [32, 40, 16, 36, 24, 20, 8, 12, 28, 4, 38, 34, 30, 26, 22, 18, 14, 10, 6, 2];

function leaveScore(L, rule) {
  if (rule === 'single') return L < 1 ? -1 : L <= 60 ? 90 : L <= 170 && G.checkout(L, 3, rule) ? 40 : 10;
  if (L < 2) return -1;
  const i = LEAVE.indexOf(L);
  if (i >= 0) return 100 - i;
  if (L <= 170 && G.checkout(L, 2, rule)) return 60;
  if (L <= 170 && G.checkout(L, 3, rule)) return 40;
  return 10;
}

const SETUP = [
  ...[20, 19, 18, 17, 16, 15].map(n => ({ n, m: 3 })),
  ...Array.from({ length: 20 }, (_, i) => ({ n: 20 - i, m: 1 })),
  { n: 25, m: 1 }
];

function aimX01(g, p) {
  const rem = p.score, left = 3 - g.turn.used, rule = g.cfg.out;
  const co = G.checkout(rem, left, rule);
  if (co) return parse(co[0]);
  if (rem > 230) return { n: 20, m: 3 };
  // Kein Finish in dieser Aufnahme: einen guten Rest stellen, ohne zu überwerfen
  let best = { n: 20, m: 3 }, bs = -Infinity;
  for (const c of SETUP) {
    const s = leaveScore(rem - value(c), rule);
    if (s < 0) continue;
    const sc = s + value(c) * 0.4;
    if (sc > bs) { bs = sc; best = c; }
  }
  return best;
}

function aimCricket(g, p) {
  const others = g.players.filter(o => o !== p);
  const cut = g.cfg.mode === 'cut';
  const open = G.CRICKET.filter(n => p.marks[n] < 3);
  const scoring = G.CRICKET.filter(n => p.marks[n] >= 3 && others.some(o => o.marks[n] < 3));
  // Cricket: Punkte holen, wenn man hinten liegt. Cut-Throat: Punkte verteilen, wenn man selbst mehr hat.
  const behind = cut ? p.points > Math.min(...others.map(o => o.points)) : p.points < Math.max(...others.map(o => o.points));
  const n = scoring.length && (!open.length || behind) ? scoring[0] : open[0] ?? 20;
  return n === 25 ? { n: 25, m: 2 } : { n, m: 3 };
}

function aimKiller(g, p) {
  if (!p.killer) return { n: p.num, m: 2 };
  const foes = g.players.filter(o => o !== p && !o.out).sort((a, b) => a.lives - b.lives);
  return { n: (foes[0] || p).num, m: 2 };
}

function aim(g, p) {
  if (G.isX01(g)) return aimX01(g, p);
  if (G.isCricket(g)) return aimCricket(g, p);
  if (g.cfg.mode === 'killer') return aimKiller(g, p);
  if (g.cfg.mode === 'shanghai') return { n: g.round <= 20 ? g.round : 20, m: 3 };
  if (g.cfg.mode === 'atc') { const n = G.ATC[p.target] ?? 25; return n === 25 ? { n: 25, m: 2 } : { n, m: 1 }; }
  return { n: 20, m: 3 };
}

// Ein Wurf des Computers für den Spieler am Zug. Liefert Treffer und Position in mm.
export function throwDart(g, rng = Math.random) {
  const p = g.players[g.cur], lv = LEVELS[G.thrower(g).bot] || LEVELS[3];
  const target = aim(g, p);
  const [ax, ay] = aimPoint(target);
  const x = ax + gauss(rng) * lv.s, y = ay + gauss(rng) * lv.s * 1.15;
  return { d: scoreAt(x, y), x, y, aim: target };
}

// Spielt ein Spiel, in dem nur Computer spielen, sofort zu Ende
export function autoPlay(g, rng = Math.random) {
  for (let guard = 0; !g.over && guard < 30000; guard++) {
    if (g.turn.status === 'open') G.addDart(g, throwDart(g, rng).d);
    else G.nextTurn(g);
  }
  if (!g.over) { // Notbremse, praktisch nie nötig
    const x01 = G.isX01(g);
    const best = g.players.reduce((b, p, i) => ((x01 ? p.score < g.players[b].score : p.points > g.players[b].points) ? i : b), 0);
    g.players[best].legs = g.cfg.legs; g.players[best].sets = g.cfg.sets; g.over = true; g.winner = best;
  }
  return g;
}
