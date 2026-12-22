// Spielerprofile, Spielverlauf, Auswertung pro Spieler und Datensicherung
import { MODES } from './game.js?v=7';

export const COLORS = ['#c8261f', '#1d9c57', '#2f7fd8', '#e2b33c', '#9b59d0', '#e0712c', '#18a5a7', '#d6488f'];
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function newProfile(S, name) {
  const used = new Set(S.profiles.map(p => p.color));
  const color = COLORS.find(c => !used.has(c)) || COLORS[S.profiles.length % COLORS.length];
  const p = { id: uid(), name: name.trim().slice(0, 16) || `Spieler ${S.profiles.length + 1}`, color };
  S.profiles.push(p);
  return p;
}

export const initials = name => {
  const w = String(name).trim().split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 1)).toUpperCase();
};

const X01 = m => m === '501' || m === '301';
const CRI = m => m === 'cricket' || m === 'cut';

// Beendetes Spiel in den Verlauf schreiben (nur einmal pro Spiel)
export function record(S, g) {
  if (!g || !g.over || g.recorded) return false;
  g.recorded = true;
  const e = {
    id: uid(), ts: Date.now(), mode: g.cfg.mode, out: g.cfg.out, legs: g.cfg.legs, sets: g.cfg.sets,
    teams: !!g.cfg.teams, tour: !!g.tour,
    sides: g.players.map((p, i) => ({
      won: i === g.winner, legs: p.legs, sets: p.sets, points: p.points,
      members: p.members.map(m => ({ pid: m.pid, name: m.name, bot: m.bot || 0, st: { ...m.st } }))
    }))
  };
  if (g.co) e.co = { ...g.co };
  S.history.unshift(e);
  if (S.history.length > 1000) S.history.length = 1000;
  return true;
}

const avgOf = st => (st.darts ? st.pts / st.darts * 3 : null);

// Auswertung für einen Spieler
export function profileStats(S, pid, botName = l => `Computer ${l}`) {
  const mine = S.history.filter(e => e.sides.some(s => s.members.some(m => m.pid === pid)));
  const games = mine.filter(e => !MODES[e.mode]?.train);
  const r = {
    games: games.length, wins: 0,
    x01: { games: 0, darts: 0, pts: 0, n180: 0, n140: 0, n100: 0, coA: 0, coH: 0, finish: 0, bestAvg: 0, best: 0 },
    cri: { games: 0, darts: 0, marks: 0 },
    trend: [], h2h: new Map(), recent: [], atcBest: null, coBest: null, trainings: mine.length - games.length
  };
  for (const e of games) {
    const side = e.sides.find(s => s.members.some(m => m.pid === pid));
    const me = side.members.find(m => m.pid === pid), st = me.st;
    if (side.won) r.wins++;
    let avg = null;
    if (X01(e.mode)) {
      const x = r.x01;
      x.games++; x.darts += st.darts; x.pts += st.pts; x.n180 += st.n180 || 0; x.n140 += st.n140 || 0; x.n100 += st.n100 || 0;
      x.coA += st.coA || 0; x.coH += st.coH || 0; x.finish = Math.max(x.finish, st.finish || 0); x.best = Math.max(x.best, st.best || 0);
      avg = avgOf(st);
      if (avg != null) { x.bestAvg = Math.max(x.bestAvg, avg); if (r.trend.length < 20) r.trend.push({ ts: e.ts, v: avg }); }
    } else if (CRI(e.mode)) {
      r.cri.games++; r.cri.darts += st.darts; r.cri.marks += st.marks;
      avg = st.darts ? st.marks / st.darts * 3 : null;
    }
    if (e.sides.length === 2 && !e.teams) {
      const op = e.sides.find(s => s !== side).members[0];
      const key = op.pid || (op.bot ? `bot${op.bot}` : `n:${op.name}`);
      const name = op.pid ? (S.profiles.find(p => p.id === op.pid)?.name || op.name) : op.bot ? botName(op.bot) : op.name;
      const h = r.h2h.get(key) || { name, bot: op.pid ? 0 : +op.bot || 0, w: 0, l: 0, color: S.profiles.find(p => p.id === op.pid)?.color };
      side.won ? h.w++ : h.l++;
      r.h2h.set(key, h);
    }
    if (r.recent.length < 12) {
      const opp = e.sides.filter(s => s !== side).flatMap(s => s.members.map(m => (m.pid ? S.profiles.find(p => p.id === m.pid)?.name || m.name : m.bot ? botName(m.bot) : m.name)));
      r.recent.push({ ts: e.ts, mode: e.mode, won: side.won, opp, avg, legs: [side.legs, ...e.sides.filter(s => s !== side).map(s => s.legs)], sets: e.sets > 1 ? [side.sets, ...e.sides.filter(s => s !== side).map(s => s.sets)] : null, tour: e.tour, teams: e.teams });
    }
  }
  for (const e of mine) {
    if (e.mode === 'atc') { const d = e.sides[0].members[0].st.darts; if (r.atcBest == null || d < r.atcBest) r.atcBest = d; }
    if (e.mode === 'co' && e.co) { if (r.coBest == null || e.co.hits > r.coBest) r.coBest = e.co.hits; }
  }
  r.trend.reverse();
  r.h2h = [...r.h2h.values()].sort((a, b) => b.w + b.l - (a.w + a.l));
  return r;
}

// Bestwert im Training (für die Anzeige beim Einrichten)
export function trainBest(S, pid, mode, out) {
  let best = null;
  for (const e of S.history) {
    if (e.mode !== mode || e.sides[0].members[0].pid !== pid) continue;
    if (mode === 'co' && out && e.out !== out) continue;   // Single Out ist leichter, also getrennt werten
    const v = mode === 'atc' ? e.sides[0].members[0].st.darts : e.co?.hits;
    if (v == null) continue;
    if (best == null || (mode === 'atc' ? v < best : v > best)) best = v;
  }
  return best;
}

export function backup(S) {
  return JSON.stringify({ app: 'dart-zaehler', v: 3, ts: Date.now(), profiles: S.profiles, history: S.history, cam: S.cam });
}

export function restoreBackup(S, text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('Die Datei ist keine gültige Sicherung.'); }
  if (!d || d.app !== 'dart-zaehler' || !Array.isArray(d.profiles) || !Array.isArray(d.history)) throw new Error('Das ist keine Sicherung von Tops.');
  S.profiles = d.profiles.filter(p => p && /^[\w-]{1,40}$/.test(p.id) && p.name)
    .map((p, i) => ({ id: p.id, name: String(p.name).slice(0, 16), color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : COLORS[i % COLORS.length] }));
  S.history = d.history.filter(e => e && Array.isArray(e.sides) && e.sides.length && e.sides.every(s => s && Array.isArray(s.members) && s.members.length && s.members.every(m => m && m.st)));
  if (d.cam && typeof d.cam === 'object') Object.assign(S.cam, d.cam);
  return { profiles: S.profiles.length, games: S.history.length };
}
