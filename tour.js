// Turnier im K.-o.-System: Turnierbaum, Freilose, Ergebnisse
import { asPlayer } from './game.js?v=2';

export const MAX_TOUR = 16;

// Setzliste: Reihenfolge, in der die Plätze im Baum stehen (1 gegen 8, 4 gegen 5, ...)
function seedOrder(size) {
  let s = [1];
  while (s.length < size) {
    const n = s.length * 2;
    s = s.flatMap(x => [x, n + 1 - x]);
  }
  return s;
}

// players: [Spieler], cfg: {mode, out, legs}, draw: Paarungen auslosen
export function createTour(players, cfg, draw, rng = Math.random) {
  const ps = players.map(asPlayer);
  const order = ps.map((_, i) => i);
  if (draw) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  let size = 2;
  while (size < ps.length) size *= 2;
  const seeds = seedOrder(size);
  const slot = k => (k <= ps.length ? order[k - 1] : -1); // -1 = Freilos
  const rounds = [];
  rounds.push(Array.from({ length: size / 2 }, (_, i) => match(slot(seeds[2 * i]), slot(seeds[2 * i + 1]))));
  for (let n = size / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => match(null, null)));
  const t = { cfg: { mode: cfg.mode, out: cfg.out, legs: cfg.legs }, players: ps, rounds, winner: -1 };
  rounds[0].forEach((m, i) => { if (m.a === -1 || m.b === -1) finish(t, 0, i, m.a === -1 ? 'b' : 'a', 0, 0, true); });
  return t;
}

function match(a, b) { return { a, b, w: null, la: 0, lb: 0, bye: false }; }

// Ergebnis eintragen; side = 'a' oder 'b' (Sieger)
export function finish(t, r, i, side, la, lb, bye = false) {
  const m = t.rounds[r][i];
  m.w = m[side]; m.la = la; m.lb = lb; m.bye = bye;
  if (r + 1 < t.rounds.length) t.rounds[r + 1][i >> 1][i % 2 ? 'b' : 'a'] = m.w;
  else t.winner = m.w;
}

export const ready = m => m.a != null && m.b != null && m.a >= 0 && m.b >= 0 && m.w == null;

// Alle Spiele, die jetzt gespielt werden können, in sinnvoller Reihenfolge
export function readyMatches(t) {
  const out = [];
  t.rounds.forEach((ms, r) => ms.forEach((m, i) => { if (ready(m)) out.push([r, i]); }));
  return out;
}

export function roundName(t, r) {
  const left = t.rounds.length - r;
  return left === 1 ? 'Finale' : left === 2 ? 'Halbfinale' : left === 3 ? 'Viertelfinale' : left === 4 ? 'Achtelfinale' : `Runde ${r + 1}`;
}

export function valid(t) {
  return !!(t && t.cfg && Array.isArray(t.players) && Array.isArray(t.rounds) && t.rounds.length && t.rounds.every(Array.isArray));
}
