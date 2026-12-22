// Spielregeln: X01 (501/301), Cricket, Cut-Throat, Killer, Shanghai, Teams, Sets und Training.
import { value, label } from './board.js?v=7';

export const CRICKET = [20, 19, 18, 17, 16, 15, 25];
export const ATC = [...Array.from({ length: 20 }, (_, i) => i + 1), 25];
export const SHANGHAI_ROUNDS = 7;
export const KILLER_LIVES = 3;
export const CO_ROUNDS = 10;

export const MODES = {
  '501': { name: '501', x01: true, start: 501, teams: true, sets: true, hint: 'Von 501 auf genau 0 spielen.' },
  '301': { name: '301', x01: true, start: 301, teams: true, sets: true, hint: 'Von 301 auf genau 0 spielen.' },
  cricket: { name: 'Cricket', cricket: true, teams: true, sets: true, hint: '15 bis 20 und Bull schließen. Auf eigenen geschlossenen Zahlen gibt es Punkte, solange ein Gegner sie noch offen hat.' },
  cut: { name: 'Cut-Throat', cricket: true, cut: true, teams: true, sets: true, hint: 'Wie Cricket, aber deine Punkte bekommen die Gegner, die die Zahl noch offen haben. Wenig Punkte gewinnen.' },
  killer: { name: 'Killer', min: 2, hint: `Jeder bekommt eine Zahl. Triff dein Doppel, dann bist du Killer und jagst die Doppel der anderen. ${KILLER_LIVES} Leben, eigene Doppel als Killer kosten ein Leben.` },
  shanghai: { name: 'Shanghai', hint: `${SHANGHAI_ROUNDS} Runden auf die Zahlen 1 bis ${SHANGHAI_ROUNDS}. Nur die Rundenzahl zählt. Single, Double und Triple in einer Aufnahme = Shanghai, sofort gewonnen.` },
  atc: { name: 'Around the Clock', train: true, hint: '1 bis 20 der Reihe nach, zum Schluss Bull. Mit möglichst wenig Darts.' },
  co: { name: 'Checkout-Training', train: true, x01: true, hint: `${CO_ROUNDS} zufällige Restwerte, jeweils eine Aufnahme zum Auschecken.` }
};

export const OUT = {
  double: { name: 'Double Out', hint: 'Der letzte Dart muss ein Doppel oder das Bullseye sein.' },
  single: { name: 'Single Out', hint: 'Jedes Feld darf das Spiel beenden.' },
  master: { name: 'Master Out', hint: 'Der letzte Dart muss ein Doppel, Triple oder das Bullseye sein.' }
};

const MD = g => MODES[g.cfg.mode] || MODES['501'];
export const isX01 = g => !!MD(g).x01;
export const isCricket = g => !!MD(g).cricket;
export const modeName = m => MODES[m]?.name || m;

export function finishOk(d, rule) {
  if (rule === 'single') return d.n > 0;
  if (rule === 'master') return d.m >= 2;
  return d.m === 2;
}

// Kann rem mit einem einzigen Dart beendet werden? (für die Checkout-Quote)
export function oneDartFinish(rem, rule) {
  if (rem === 50) return true;
  const dbl = rem > 0 && rem <= 40 && rem % 2 === 0;
  if (rule === 'double') return dbl;
  const tri = rem > 0 && rem <= 60 && rem % 3 === 0;
  if (rule === 'master') return dbl || tri;
  return rem > 0 && (rem <= 20 || rem === 25 || dbl || tri);
}

export const asPlayer = p => {
  if (typeof p === 'string') return { name: p, bot: 0 };
  const o = { name: String(p.name), bot: p.bot || 0 };
  if (p.pid) o.pid = p.pid;
  return o;
};

const newSt = () => ({ darts: 0, pts: 0, marks: 0, best: 0, turns: 0, finish: 0, n180: 0, n140: 0, n100: 0, coA: 0, coH: 0 });

export const thrower = g => { const p = g.players[g.cur]; return p.members[p.mi]; };
export const curBot = g => !!(g && !g.over && thrower(g).bot);

// cfg: {mode, out, legs, sets, teams, players: [{name, bot, pid}]}
export function newGame(cfg, rng = Math.random) {
  const ps = cfg.players.map(asPlayer);
  const M = MODES[cfg.mode] || MODES['501'];
  const teams = !!(cfg.teams && M.teams && ps.length === 4);
  const sides = teams ? [[ps[0], ps[1]], [ps[2], ps[3]]] : ps.map(p => [p]);
  const g = {
    ver: 3,
    cfg: { mode: cfg.mode, out: cfg.out || 'double', legs: Math.max(1, cfg.legs || 1), sets: M.sets ? Math.max(1, cfg.sets || 1) : 1, teams, players: ps.map(p => ({ ...p })) },
    leg: 1, set: 1, starter: 0, cur: 0, over: false, winner: -1, log: [], round: 1,
    players: sides.map(ms => ({
      name: ms.map(m => m.name).join(' & '),
      members: ms.map(m => ({ ...m, st: newSt() })), mi: 0,
      legs: 0, sets: 0, st: newSt()
    }))
  };
  if (M.train) g.cfg.legs = g.cfg.sets = 1;
  if (cfg.mode === 'killer') {
    const nums = Array.from({ length: 20 }, (_, i) => i + 1);
    for (let i = nums.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [nums[i], nums[j]] = [nums[j], nums[i]]; }
    g.players.forEach((p, i) => { p.num = nums[i]; });
  }
  if (cfg.mode === 'co') g.co = { n: 0, hits: 0 };
  startLeg(g);
  return g;
}

function startLeg(g) {
  const start = MD(g).start || 0;
  for (const p of g.players) {
    p.score = start;
    p.marks = Object.fromEntries(CRICKET.map(n => [n, 0]));
    p.points = 0; p.lives = KILLER_LIVES; p.killer = false; p.out = false; p.target = 0;
  }
  if (g.cfg.mode === 'co') g.players[0].score = coTarget(g.cfg.out);
  g.round = 1;
  g.cur = g.starter;
  openTurn(g);
}

const snapshot = g => g.players.map(p => ({ score: p.score, marks: { ...p.marks }, points: p.points, lives: p.lives, killer: p.killer, out: p.out, target: p.target }));
function restore(g, snap) { g.players.forEach((p, i) => Object.assign(p, snap[i], { marks: { ...snap[i].marks } })); }

function openTurn(g) {
  g.turn = { darts: [], used: 0, status: 'open', snap: snapshot(g), wi: -1, sh: false };
}

// ---- Wertung eines einzelnen Darts je Spielmodus ---------------------------
// Rückgabe: 'open' (weiter), 'bust' (überworfen), 'won' (Leg gewonnen), 'end' (Aufnahme vorbei)
const DART = {
  x01(g, d) {
    const p = g.players[g.cur], ns = p.score - value(d);
    if (ns < 0 || (ns === 0 && !finishOk(d, g.cfg.out)) || (ns === 1 && g.cfg.out !== 'single')) return 'bust';
    p.score = ns;
    return ns === 0 ? 'won' : 'open';
  },
  cricket(g, d) {
    const p = g.players[g.cur], cut = MD(g).cut;
    const others = g.players.filter((_, j) => j !== g.cur);
    if (CRICKET.includes(d.n)) {
      for (let k = 0; k < d.m; k++) {
        if (p.marks[d.n] < 3) { p.marks[d.n]++; continue; }
        if (cut) { for (const o of others) if (o.marks[d.n] < 3) o.points += d.n; }
        else if (others.some(o => o.marks[d.n] < 3)) p.points += d.n;
      }
    }
    const closed = CRICKET.every(c => p.marks[c] >= 3);
    const ahead = cut ? others.every(o => o.points >= p.points) : others.every(o => o.points <= p.points);
    return closed && ahead ? 'won' : 'open';
  },
  killer(g, d) {
    const p = g.players[g.cur];
    if (d.m !== 2 || d.n === 25) return 'open';
    const ti = g.players.findIndex(o => !o.out && o.num === d.n);
    if (ti < 0) return 'open';
    const o = g.players[ti];
    if (!p.killer) { if (o === p) p.killer = true; return 'open'; }
    o.lives = Math.max(0, o.lives - 1);
    if (!o.lives) o.out = true;
    const alive = g.players.map((q, i) => i).filter(i => !g.players[i].out);
    if (alive.length === 1) { g.turn.wi = alive[0]; return 'won'; }
    return p.out ? 'end' : 'open';
  },
  shanghai(g, d) {
    const p = g.players[g.cur], n = g.round, t = g.turn;
    if (d.n === n) p.points += n * d.m;
    const ms = new Set(t.darts.slice(0, t.used).filter(x => x.n === n).map(x => x.m));
    if (ms.size === 3) { t.sh = true; return 'won'; }
    return 'open';
  },
  atc(g, d) {
    const p = g.players[g.cur];
    if (d.n === ATC[p.target]) p.target++;
    return p.target >= ATC.length ? 'won' : 'open';
  }
};
const dartFn = g => (isCricket(g) ? DART.cricket : isX01(g) ? DART.x01 : DART[g.cfg.mode] || DART.x01);

// Wertet die aktuelle Aufnahme vom Stand zu Beginn der Aufnahme aus neu aus.
// status: open | done (3 Darts) | bust (überworfen) | won (Leg gewonnen)
export function evalTurn(g) {
  const t = g.turn, fn = dartFn(g);
  restore(g, t.snap);
  t.status = 'open'; t.used = 0; t.wi = -1; t.sh = false;
  for (const d of t.darts) {
    t.used++;
    const r = fn(g, d);
    if (r === 'bust') { restore(g, t.snap); t.status = 'bust'; break; }
    if (r === 'won') { t.status = 'won'; break; }
    if (r === 'end' || t.used === 3) { t.status = 'done'; break; }
  }
  return t.status;
}

export function addDart(g, d) {
  if (g.over || g.turn.status !== 'open') return false;
  g.turn.darts = g.turn.darts.slice(0, g.turn.used);
  g.turn.darts.push({ n: d.n, m: d.m, ...(d.cam ? { cam: 1 } : {}) });
  evalTurn(g);
  return true;
}

export function setDart(g, i, d) {
  if (g.over || i > g.turn.darts.length || i > 2) return false;
  g.turn.darts[i] = { n: d.n, m: d.m };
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

// Punkte bzw. Wert der aktuellen Aufnahme für die Anzeige
export function turnTotal(g) {
  const t = g.turn, p = g.players[g.cur], s = t.snap[g.cur];
  const used = t.darts.slice(0, t.used);
  if (isX01(g)) return t.status === 'bust' ? 0 : s.score - p.score;
  if (isCricket(g)) return turnMarks(used);
  if (g.cfg.mode === 'killer') return g.players.reduce((a, q, i) => a + (i === g.cur ? 0 : t.snap[i].lives - q.lives), 0);
  if (g.cfg.mode === 'atc') return p.target - s.target;
  return p.points - s.points;
}

// Wer würde mit dem aktuellen Leg-Gewinn was gewinnen? 'leg' | 'set' | 'match'
export function winLevel(g, wi = g.turn.wi >= 0 ? g.turn.wi : g.cur) {
  const p = g.players[wi];
  if (p.legs + 1 < g.cfg.legs) return 'leg';
  if (g.cfg.sets > 1 && p.sets + 1 < g.cfg.sets) return 'set';
  return 'match';
}

function turnStats(g, p, th, used) {
  const t = g.turn, s = t.snap[g.cur], total = turnTotal(g);
  const sts = th.st === p.st ? [p.st] : [p.st, th.st];
  for (const st of sts) {
    st.darts += t.used; st.turns++;
    st.best = Math.max(st.best, total);
    if (isX01(g)) {
      st.pts += total;
      if (total === 180) st.n180++; else if (total >= 140) st.n140++; else if (total >= 100) st.n100++;
      let rem = s.score;
      for (const d of used) { if (oneDartFinish(rem, g.cfg.out)) st.coA++; rem -= value(d); }
      if (t.status === 'won') { st.coH++; st.finish = Math.max(st.finish, total); }
    } else if (isCricket(g)) {
      st.marks += total;
      st.pts += MD(g).cut ? g.players.reduce((a, q, i) => a + (i === g.cur ? 0 : q.points - t.snap[i].points), 0) : p.points - s.points;
    } else st.pts += total;
  }
  return total;
}

// Leg-Nummer für die Anzeige: bei Sets zählt jedes Set wieder ab 1
export const legNo = g => (g.cfg.sets > 1 ? (g.over ? 0 : 1) + g.players.reduce((a, p) => a + p.legs, 0) : g.leg);

// Schließt die Aufnahme ab (fehlende Darts zählen als daneben) und wechselt den Spieler.
export function nextTurn(g) {
  if (g.over) return;
  const t = g.turn;
  if (t.status === 'open') {
    t.darts = t.darts.slice(0, t.used);
    while (t.darts.length < 3) t.darts.push({ n: 0, m: 1 });
    evalTurn(g);
  }
  const p = g.players[g.cur], th = p.members[p.mi], used = t.darts.slice(0, t.used);
  const total = turnStats(g, p, th, used);
  const rest = isX01(g) ? p.score : g.cfg.mode === 'killer' ? p.lives : g.cfg.mode === 'atc' ? (ATC[p.target] ?? '✓') : p.points;
  g.log.unshift({ p: g.cur, who: p.members.length > 1 ? th.name : undefined, leg: g.leg, darts: used.map(label), total, status: t.status, sh: t.sh || undefined, rest });
  if (g.log.length > 80) g.log.length = 80;
  p.mi = (p.mi + 1) % p.members.length;

  if (g.cfg.mode === 'co') {
    g.co.n++;
    if (t.status === 'won') g.co.hits++;
    if (g.co.n >= CO_ROUNDS) { g.over = true; g.winner = 0; return; }
    p.score = coTarget(g.cfg.out);
    openTurn(g);
    return;
  }
  if (t.status === 'won') { legWon(g, t.wi >= 0 ? t.wi : g.cur); return; }

  const n = g.players.length;
  do { g.cur = (g.cur + 1) % n; } while (g.players[g.cur].out);
  if (g.cfg.mode === 'shanghai' && g.cur === g.starter) {
    g.round++;
    if (g.round > SHANGHAI_ROUNDS) {
      const top = Math.max(...g.players.map(q => q.points));
      const lead = g.players.map((q, i) => i).filter(i => g.players[i].points === top);
      if (lead.length === 1 || g.round > 20) { legWon(g, lead[0]); return; }
    }
  }
  openTurn(g);
}

function legWon(g, wi) {
  const p = g.players[wi];
  p.legs++;
  let setDone = false, over = false;
  if (p.legs >= g.cfg.legs) {
    if (g.cfg.sets > 1) {
      p.sets++; setDone = true;
      over = p.sets >= g.cfg.sets;
    } else over = true;
  }
  if (over) { g.over = true; g.winner = wi; g.cur = wi; return; }
  g.leg++;
  // Anwurf: wechselt von Leg zu Leg, und jedes neue Set beginnt der Nächste in der Reihe
  if (setDone) { for (const q of g.players) q.legs = 0; g.set++; g.starter = (g.set - 1) % g.players.length; }
  else g.starter = (g.starter + 1) % g.players.length;
  startLeg(g);
}

export function average(st, g) {
  if (!st.darts) return null;
  if (isX01(g)) return st.pts / st.darts * 3;
  if (isCricket(g)) return st.marks / st.darts * 3;
  if (g.cfg.mode === 'shanghai') return st.turns ? st.pts / st.turns : null;
  return null;
}

// Zufälliger Restwert für das Checkout-Training
export function coTarget(rule, rng = Math.random) {
  for (;;) {
    const v = 41 + Math.floor(rng() * 130);
    if (checkout(v, 3, rule)) return v;
  }
}

// Spielreihenfolge für eine Revanche: der nächste beginnt
export function rotate(cfg) {
  const ps = cfg.players.map(p => ({ ...p }));
  if (cfg.teams && ps.length === 4) return [...ps.slice(2), ...ps.slice(0, 2)];
  ps.push(ps.shift());
  return ps;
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
