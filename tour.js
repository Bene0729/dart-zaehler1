// Turnier: K.-o.-System, Gruppenphase mit anschließender K.-o.-Runde oder Liga (Jeder gegen Jeden),
// optional mit Spiel um Platz 3.
import { asPlayer } from './game.js?v=4';

export const MAX_TOUR = 16;
export const FORMATS = {
  ko: { name: 'K.-o.', min: 3, hint: 'Wer verliert, ist raus. Die App lost aus und verteilt Freilose.' },
  groups: { name: 'Gruppen + K.-o.', min: 6, hint: 'Erst Gruppen, in denen jeder gegen jeden spielt. Die besten zwei jeder Gruppe kommen in die K.-o.-Runde.' },
  league: { name: 'Liga', min: 3, hint: 'Jeder spielt einmal gegen jeden. Am Ende gewinnt der Tabellenerste.' }
};
const GROUP_NAMES = 'ABCD';

const match = (a, b, r = 0) => ({ a, b, w: null, la: 0, lb: 0, bye: false, r });

// Setzliste: Reihenfolge, in der die Plätze im Baum stehen (1 gegen 8, 4 gegen 5, ...)
function seedOrder(size) {
  let s = [1];
  while (s.length < size) {
    const n = s.length * 2;
    s = s.flatMap(x => [x, n + 1 - x]);
  }
  return s;
}

// Jeder gegen jeden (Rundenverfahren), Spiele nach Spieltagen sortiert
function roundRobin(members) {
  const a = [...members];
  if (a.length % 2) a.push(-1);
  const n = a.length, out = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const x = a[i], y = a[n - 1 - i];
      if (x >= 0 && y >= 0) out.push(match(r % 2 ? y : x, r % 2 ? x : y, r));
    }
    a.splice(1, 0, a.pop());
  }
  return out;
}

// players: [Spieler], cfg: {mode, out, legs, sets}, opt: {format, third, draw}
export function createTour(players, cfg, opt = {}, rng = Math.random) {
  const ps = players.map(asPlayer);
  const type = FORMATS[opt.format] ? opt.format : 'ko';
  const order = ps.map((_, i) => i);
  if (opt.draw !== false) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const t = {
    type, cfg: { mode: cfg.mode, out: cfg.out, legs: cfg.legs, sets: cfg.sets || 1 }, players: ps,
    third: !!opt.third && type !== 'league', ko: null, groups: null, phase: type === 'ko' ? 'ko' : 'groups', winner: -1, done: false
  };
  if (type === 'ko') {
    let size = 2;
    while (size < ps.length) size *= 2;
    const seeds = seedOrder(size), slot = k => (k <= ps.length ? order[k - 1] : -1);
    buildKO(t, Array.from({ length: size / 2 }, (_, i) => [slot(seeds[2 * i]), slot(seeds[2 * i + 1])]));
  } else if (type === 'league') {
    t.groups = [{ name: 'Liga', members: order, matches: roundRobin(order) }];
  } else {
    const n = order.length >= 11 ? 4 : 2;
    const members = Array.from({ length: n }, () => []);
    order.forEach((p, k) => { const row = Math.floor(k / n), c = k % n; members[row % 2 ? n - 1 - c : c].push(p); });
    t.groups = members.map((m, i) => ({ name: GROUP_NAMES[i], members: m, matches: roundRobin(m) }));
  }
  return t;
}

function buildKO(t, pairs) {
  const rounds = [pairs.map(([a, b]) => match(a, b))];
  for (let n = pairs.length / 2; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => match(null, null)));
  t.ko = { rounds, third: t.third && rounds.length >= 2 ? match(null, null) : null };
  t.phase = 'ko';
  rounds[0].forEach((m, i) => { if (m.a === -1 || m.b === -1) finish(t, `k.0.${i}`, m.a === -1 ? 'b' : 'a', 0, 0, true); });
}

export function getMatch(t, ref) {
  const [k, x, y] = String(ref).split('.');
  if (k === 'k') return t.ko?.rounds[+x]?.[+y] || null;
  if (k === 't') return t.ko?.third || null;
  if (k === 'g') return t.groups?.[+x]?.matches[+y] || null;
  return null;
}

export const ready = m => !!m && m.a != null && m.b != null && m.a >= 0 && m.b >= 0 && m.w == null;

// Ergebnis eintragen; side = 'a' oder 'b' (Sieger)
export function finish(t, ref, side, la, lb, bye = false) {
  const m = getMatch(t, ref);
  if (!m || m.w != null) return;
  m.w = m[side]; m.la = la; m.lb = lb; m.bye = bye;
  const loser = side === 'a' ? m.b : m.a;
  const [k, x, y] = ref.split('.');
  if (k === 'k') {
    const r = +x, i = +y, R = t.ko.rounds;
    if (r + 1 < R.length) R[r + 1][i >> 1][i % 2 ? 'b' : 'a'] = m.w;
    if (r === R.length - 2 && t.ko.third) {
      const th = t.ko.third;
      th[i % 2 ? 'b' : 'a'] = loser;
      if (th.a != null && th.b != null && (th.a < 0 || th.b < 0) && th.w == null) { th.w = th.a < 0 ? th.b : th.a; th.bye = true; }
    }
    if (r === R.length - 1) t.winner = m.w;
  } else if (k === 'g') {
    if (t.groups.every(g => g.matches.every(q => q.w != null))) {
      if (t.type === 'league') t.winner = standings(t, 0)[0].p;
      else {
        const top = t.groups.map((_, gi) => standings(t, gi).map(s => s.p));
        const pairs = top.length === 2
          ? [[top[0][0], top[1][1]], [top[1][0], top[0][1]]]
          : [[top[0][0], top[1][1]], [top[2][0], top[3][1]], [top[1][0], top[0][1]], [top[3][0], top[2][1]]];
        buildKO(t, pairs);
      }
    }
  }
  t.done = isDone(t);
}

function isDone(t) {
  if (t.type === 'league') return t.winner >= 0;
  if (!t.ko || t.winner < 0) return false;
  return !t.ko.third || t.ko.third.w != null;
}

// Tabelle einer Gruppe: Siege, dann Leg-Differenz, dann gewonnene Legs, dann direkter Vergleich
export function standings(t, gi) {
  const g = t.groups[gi], row = new Map(g.members.map((p, k) => [p, { p, k, sp: 0, w: 0, l: 0, lf: 0, la: 0 }]));
  for (const m of g.matches) {
    if (m.w == null) continue;
    const A = row.get(m.a), B = row.get(m.b);
    A.sp++; B.sp++; A.lf += m.la; A.la += m.lb; B.lf += m.lb; B.la += m.la;
    if (m.w === m.a) { A.w++; B.l++; } else { B.w++; A.l++; }
  }
  const h2h = (a, b) => { const m = g.matches.find(q => q.w != null && ((q.a === a.p && q.b === b.p) || (q.a === b.p && q.b === a.p))); return m ? (m.w === a.p ? -1 : 1) : 0; };
  return [...row.values()].sort((a, b) => b.w - a.w || (b.lf - b.la) - (a.lf - a.la) || b.lf - a.lf || h2h(a, b) || a.k - b.k);
}

// Alle Spiele, die jetzt gespielt werden können, in sinnvoller Reihenfolge
export function readyMatches(t) {
  const out = [];
  if (t.phase === 'groups' && t.groups) {
    const all = [];
    t.groups.forEach((g, gi) => g.matches.forEach((m, mi) => { if (ready(m)) all.push({ ref: `g.${gi}.${mi}`, r: m.r, gi, mi }); }));
    all.sort((a, b) => a.r - b.r || a.gi - b.gi || a.mi - b.mi);
    return all.map(x => x.ref);
  }
  if (!t.ko) return out;
  const R = t.ko.rounds;
  R.forEach((ms, r) => {
    if (r === R.length - 1 && ready(t.ko.third)) out.push('t');
    ms.forEach((m, i) => { if (ready(m)) out.push(`k.${r}.${i}`); });
  });
  return out;
}

export function roundName(t, r) {
  const left = t.ko.rounds.length - r;
  return left === 1 ? 'Finale' : left === 2 ? 'Halbfinale' : left === 3 ? 'Viertelfinale' : left === 4 ? 'Achtelfinale' : `Runde ${r + 1}`;
}

export function matchName(t, ref) {
  const [k, x] = String(ref).split('.');
  if (k === 't') return 'Spiel um Platz 3';
  if (k === 'k') return roundName(t, +x);
  if (k === 'g') return t.type === 'league' ? 'Liga' : `Gruppe ${t.groups[+x].name}`;
  return '';
}

// Platz 1 bis 3 (bei K.-o. ohne Platz-3-Spiel teilen sich beide Halbfinal-Verlierer Platz 3)
export function podium(t) {
  if (!t.done) return null;
  if (t.type === 'league') return standings(t, 0).slice(0, 3).map(s => [s.p]);
  const R = t.ko.rounds, f = R[R.length - 1][0];
  const second = f.w === f.a ? f.b : f.a;
  let third = [];
  if (t.ko.third) third = [t.ko.third.w];
  else if (R.length >= 2) third = R[R.length - 2].map(m => (m.w === m.a ? m.b : m.a)).filter(p => p != null && p >= 0);
  return [[f.w], [second], third].filter(x => x.length);
}

export function valid(t) {
  return !!(t && t.cfg && Array.isArray(t.players) && (t.ko?.rounds?.length || t.groups?.length));
}

// Turnier aus der vorigen Version übernehmen
export function upgrade(t) {
  if (!t) return null;
  if (!t.type && Array.isArray(t.rounds)) {
    t = { type: 'ko', cfg: { ...t.cfg, sets: 1 }, players: t.players, third: false, ko: { rounds: t.rounds, third: null }, groups: null, phase: 'ko', winner: t.winner ?? -1, done: (t.winner ?? -1) >= 0 };
  }
  return valid(t) ? t : null;
}
