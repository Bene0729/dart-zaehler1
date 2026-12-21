// Spielregeln: X01 (501/301) mit Double/Single/Master Out und Cricket.
import { value, label } from './board.js?v=2';

export const CRICKET = [20, 19, 18, 17, 16, 15, 25];

export const OUT = {
  double: { name: 'Double Out', hint: 'Der letzte Dart muss ein Doppel oder das Bullseye sein.' },
  single: { name: 'Single Out', hint: 'Jedes Feld darf das Spiel beenden.' },
  master: { name: 'Master Out', hint: 'Der letzte Dart muss ein Doppel, Triple oder das Bullseye sein.' }
};

export const isX01 = g => g.cfg.mode !== 'cricket';
export const startScore = cfg => (cfg.mode === '301' ? 301 : 501);

export function finishOk(d, rule) {
  if (rule === 'single') return d.n > 0;
  if (rule === 'master') return d.m >= 2;
  return d.m === 2;
}

// Spieler: Name oder {name, bot}; bot = 0 für Menschen, sonst Stärke des Computers
export const asPlayer = p => (typeof p === 'string' ? { name: p, bot: 0 } : { name: p.name, bot: p.bot || 0 });

// cfg: {mode: '501'|'301'|'cricket', out, legs, players: [Spieler]}
export function newGame(cfg) {
  const ps = cfg.players.map(asPlayer);
  const g = {
    cfg: { ...cfg, players: ps.map(p => ({ ...p })) },
    leg: 1, starter: 0, cur: 0, over: false, winner: -1, log: [],
    players: ps.map(({ name, bot }) => ({
      name, bot, legs: 0,
      st: { darts: 0, pts: 0, marks: 0, best: 0, turns: 0, finish: 0 }
    }))
  };
  startLeg(g);
  return g;
}

function startLeg(g) {
  for (const p of g.players) {
    p.score = startScore(g.cfg);
    p.marks = Object.fromEntries(CRICKET.map(n => [n, 0]));
    p.points = 0;
  }
  g.cur = g.starter;
  openTurn(g);
}

function openTurn(g) {
  const p = g.players[g.cur];
  g.turn = { darts: [], used: 0, status: 'open', start: { score: p.score, marks: { ...p.marks }, points: p.points } };
}

// Wertet die aktuelle Aufnahme vom Stand zu Beginn der Aufnahme aus neu aus.
// status: open | done (3 Darts) | bust (überworfen) | won (Leg gewonnen)
export function evalTurn(g) {
  const t = g.turn, p = g.players[g.cur];
  t.status = 'open'; t.used = 0;
  if (!isX01(g)) {
    const marks = { ...t.start.marks };
    let pts = t.start.points;
    for (const d of t.darts) {
      t.used++;
      if (CRICKET.includes(d.n)) {
        for (let k = 0; k < d.m; k++) {
          if (marks[d.n] < 3) marks[d.n]++;
          else if (g.players.some((o, j) => j !== g.cur && o.marks[d.n] < 3)) pts += d.n;
        }
      }
      const closed = CRICKET.every(c => marks[c] >= 3);
      if (closed && g.players.every((o, j) => j === g.cur || o.points <= pts)) { t.status = 'won'; break; }
      if (t.used === 3) { t.status = 'done'; break; }
    }
    p.marks = marks; p.points = pts;
  } else {
    let s = t.start.score;
    for (const d of t.darts) {
      t.used++;
      const ns = s - value(d);
      if (ns < 0 || (ns === 0 && !finishOk(d, g.cfg.out)) || (ns === 1 && g.cfg.out !== 'single')) {
        t.status = 'bust'; s = t.start.score; break;
      }
      s = ns;
      if (s === 0) { t.status = 'won'; break; }
      if (t.used === 3) { t.status = 'done'; break; }
    }
    p.score = s;
  }
  return t.status;
}

export function addDart(g, d) {
  if (g.over || g.turn.status !== 'open') return false;
  g.turn.darts = g.turn.darts.slice(0, g.turn.used);
  g.turn.darts.push(d);
  evalTurn(g);
  return true;
}

export function setDart(g, i, d) {
  if (g.over || i > g.turn.darts.length || i > 2) return false;
  g.turn.darts[i] = d;
  evalTurn(g);
  return true;
}

export function removeDart(g) {
  if (g.over || !g.turn.darts.length) return false;
  g.turn.darts = g.turn.darts.slice(0, g.turn.used);
  g.turn.darts.pop();
  evalTurn(g);
  return true;
}

export const turnMarks = darts => darts.reduce((s, d) => s + (CRICKET.includes(d.n) ? d.m : 0), 0);

// Schließt die Aufnahme ab (fehlende Darts zählen als daneben) und wechselt den Spieler.
export function nextTurn(g) {
  if (g.over) return;
  const t = g.turn, p = g.players[g.cur], st = p.st;
  if (t.status === 'open') {
    t.darts = t.darts.slice(0, t.used);
    while (t.darts.length < 3) t.darts.push({ n: 0, m: 1 });
    evalTurn(g);
  }
  const used = t.darts.slice(0, t.used);
  let total;
  if (isX01(g)) {
    total = t.status === 'bust' ? 0 : t.start.score - p.score;
    st.pts += total;
    st.best = Math.max(st.best, total);
    if (t.status === 'won') st.finish = Math.max(st.finish, total);
  } else {
    total = turnMarks(used);
    st.marks += total;
    st.pts += p.points - t.start.points;
    st.best = Math.max(st.best, total);
  }
  st.darts += t.used; st.turns++;
  g.log.unshift({ p: g.cur, leg: g.leg, darts: used.map(label), total, status: t.status, rest: isX01(g) ? p.score : p.points });
  if (g.log.length > 60) g.log.length = 60;
  if (t.status === 'won') {
    p.legs++;
    if (p.legs >= g.cfg.legs) { g.over = true; g.winner = g.cur; return; }
    g.leg++;
    g.starter = (g.starter + 1) % g.players.length;
    startLeg(g);
    return;
  }
  g.cur = (g.cur + 1) % g.players.length;
  openTurn(g);
}

export function average(p, g) {
  if (!p.st.darts) return null;
  return isX01(g) ? p.st.pts / p.st.darts * 3 : p.st.marks / p.st.darts * 3;
}

// --- Checkout-Vorschläge --------------------------------------------------

const ALL = (() => {
  const a = [];
  for (let n = 20; n >= 1; n--) for (const m of [3, 1, 2]) a.push({ n, m });
  a.push({ n: 25, m: 1 }, { n: 25, m: 2 });
  return a;
})();

const DOUBLE_PREF = { 20: 10, 16: 10, 8: 9, 18: 9, 12: 8, 10: 8, 4: 7, 14: 7, 6: 6, 2: 6, 9: 6, 19: 6, 17: 6, 15: 6, 25: 5 };

function finPref(d, rule) {
  if (d.m === 2) return DOUBLE_PREF[d.n] ?? 5;
  if (d.m === 3) return 3;
  return rule === 'single' ? 11 : 0;
}

function setupPref(d) {
  if (d.n === 25) return d.m === 2 ? 1 : 2;
  if (d.m === 1) return 5;
  if (d.m === 3) return d.n === 20 ? 5 : d.n === 19 ? 4.5 : d.n >= 17 ? 4 : d.n >= 10 ? 3.5 : 2.5;
  return 2;
}

const memo = new Map();

// Bester Weg, rem mit höchstens left Darts zu beenden, oder null
export function checkout(rem, left, rule) {
  if (rem < 1 || rem > 180 || left < 1) return null;
  const key = `${rem}|${left}|${rule}`;
  if (memo.has(key)) return memo.get(key);
  const fin = ALL.filter(d => finishOk(d, rule));
  let best = null;
  for (let k = 1; k <= left && !best; k++) {
    let bs = -1;
    const consider = (path, sc) => {
      if (sc > bs || (sc === bs && value(path[0]) > value(best[0]))) { bs = sc; best = path; }
    };
    if (k === 1) {
      for (const f of fin) if (value(f) === rem) consider([f], finPref(f, rule));
    } else if (k === 2) {
      for (const a of ALL) {
        const r = rem - value(a);
        if (r < 1) continue;
        for (const f of fin) if (value(f) === r) consider([a, f], setupPref(a) + finPref(f, rule));
      }
    } else {
      for (const a of ALL) for (const b of ALL) {
        const r = rem - value(a) - value(b);
        if (r < 1) continue;
        for (const f of fin) if (value(f) === r) consider([a, b, f], setupPref(a) + setupPref(b) + finPref(f, rule));
      }
    }
  }
  const out = best && best.map(label);
  memo.set(key, out);
  return out;
}
