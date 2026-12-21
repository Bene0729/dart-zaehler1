// Turnier-Ansicht: nächstes Spiel, Gruppen und Tabelle, Turnierbaum, Siegerpodest
import { $, esc, S, ui, app, save, toast, ask, ICON, profile } from './core.js?v=4';
import { callDraw, callChampion } from './caller.js?v=4';
import { sound, confetti } from './fx.js?v=4';
import * as G from './game.js?v=4';
import * as Bot from './bot.js?v=4';
import * as T from './tour.js?v=4';

export function initTour() {
  $('#tour').addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (b) { playMatch(b.dataset.m); return; }
    const tab = e.target.closest('[data-ttab]');
    if (tab) { ui.tourTab = tab.dataset.ttab; renderTour(); return; }
    const a = e.target.closest('[data-tour]');
    if (!a) return;
    if (a.dataset.tour === 'new') app.openSetup('tour');
    if (a.dataset.tour === 'end') {
      ask('Turnier beenden?', 'Der Turnierplan und alle Ergebnisse werden gelöscht. Die Statistik der gespielten Spiele bleibt.', 'Beenden', () => {
        S.tour = null;
        if (S.game?.tour) { S.game = null; ui.undo = []; }
        app.show('home');
      });
    }
  });
  Object.assign(app, { renderTour, recordTourResult, startTour });
}

export function startTour(players, cfg, opt) {
  S.tour = T.createTour(players, cfg, opt);
  if (S.game?.tour) { S.game = null; ui.undo = []; }
  ui.tourTab = null;
  app.show('tour');
  callDraw();
}

const score = (g, i) => (g.cfg.sets > 1 ? g.players[i].sets : g.players[i].legs);

export function recordTourResult() {
  const g = S.game, t = S.tour;
  if (!g || !g.tour || !t) { app.show('home'); return; }
  const m = T.getMatch(t, g.tour);
  if (m && m.w == null && g.winner >= 0) T.finish(t, g.tour, g.winner === 0 ? 'a' : 'b', score(g, 0), score(g, 1));
  S.game = null; ui.undo = [];
  app.show('tour');
  announceDone(t);
}

function announceDone(t) {
  if (t.done) {
    const pod = T.podium(t);
    callChampion(t.players[pod[0][0]].name);
    confetti(true); sound.win();
  } else if (t.phase === 'ko' && t.type === 'groups' && ui.tourTab === 'groups') {
    ui.tourTab = 'ko'; renderTour();
    toast('Gruppenphase beendet – weiter mit der K.-o.-Runde');
  }
}

function playMatch(ref) {
  const t = S.tour, m = t && T.getMatch(t, ref), g = S.game;
  if (!m) return;
  if (g?.tour === ref) { app.show('game'); if (g.over) app.showResult(); return; }
  if (m.w != null) {
    if (!m.bye) toast(`${t.players[m.a].name} ${m.la}:${m.lb} ${t.players[m.b].name}`);
    return;
  }
  if (!T.ready(m)) { toast('Die Gegner für dieses Spiel stehen noch nicht fest'); return; }
  const pa = t.players[m.a], pb = t.players[m.b], cfg = { ...t.cfg, players: [pa, pb] };
  if (pa.bot && pb.bot) {
    const sim = Bot.autoPlay(G.newGame(cfg));
    const phase = t.phase;
    T.finish(t, ref, sim.winner === 0 ? 'a' : 'b', score(sim, 0), score(sim, 1));
    save(); renderTour();
    if (!t.done) toast(`${sim.players[sim.winner].name} gewinnt ${score(sim, 0)}:${score(sim, 1)}`);
    if (phase !== t.phase && ui.tourTab === 'groups') ui.tourTab = 'ko';
    announceDone(t);
    return;
  }
  const go = () => app.startGame(cfg, { tour: ref });
  if (g && !g.over) ask('Spiel starten?', 'Das laufende Spiel wird beendet.', 'Starten', go);
  else go();
}

function who(t, x) {
  if (x == null) return '<span class="tbd">offen</span>';
  if (x < 0) return '<span class="tbd">Freilos</span>';
  const p = t.players[x], c = p.bot ? '#6f6a5c' : profile(p.pid)?.color || '#6f6a5c';
  return `<i class="sw" style="background:${c}"></i><span class="wn">${esc(p.name)}</span>${p.bot ? ICON.bot : ''}`;
}

export function renderTour() {
  const t = S.tour;
  if (!t || S.view !== 'tour') return;
  app.updateTitle?.();
  const g = S.game, live = g?.tour || null;
  const next = live || T.readyMatches(t)[0];
  const sets = t.cfg.sets > 1;
  const len = sets ? `First to ${t.cfg.sets} Sets` : t.cfg.legs === 1 ? '1 Leg' : `First to ${t.cfg.legs} Legs`;
  const info = `${T.FORMATS[t.type].name} · ${G.modeName(t.cfg.mode)}${G.MODES[t.cfg.mode]?.x01 ? ' · ' + G.OUT[t.cfg.out].name : ''} · ${len} · ${t.players.length} Teilnehmer`;

  let head = '';
  if (t.done) {
    const pod = T.podium(t), nm = ids => ids.map(i => esc(t.players[i].name)).join(' & ');
    head = `<div class="champ">${ICON.trophy}<div><small>Turniersieger</small><b>${nm(pod[0])}</b></div></div>
      <div class="podium">${pod[1] ? `<span><i>2</i>${nm(pod[1])}</span>` : ''}${pod[2] ? `<span><i>3</i>${nm(pod[2])}</span>` : ''}</div>
      <button type="button" class="primary big" data-tour="new">Neues Turnier</button>`;
  } else if (next) {
    const m = T.getMatch(t, next), bots = t.players[m.a].bot && t.players[m.b].bot;
    const btn = live ? (g.over ? 'Ergebnis eintragen' : 'Spiel fortsetzen') : bots ? 'Ergebnis simulieren' : 'Spiel starten';
    head = `<div class="next-match"><small>${live ? 'Läuft gerade' : 'Nächstes Spiel'} · ${esc(T.matchName(t, next))}</small>
      <div class="vs"><span>${who(t, m.a)}</span><i>gegen</i><span>${who(t, m.b)}</span></div>
      <button type="button" class="primary big" data-m="${next}">${btn}</button></div>`;
  }

  // Reiter
  let tabs = [];
  if (t.type === 'groups') tabs = [['groups', 'Gruppen'], ['ko', 'K.-o.-Runde']];
  if (t.type === 'league') tabs = [['table', 'Tabelle'], ['plan', 'Spielplan']];
  if (!tabs.some(([k]) => k === ui.tourTab)) ui.tourTab = tabs.length ? (t.type === 'groups' ? (t.phase === 'ko' ? 'ko' : 'groups') : 'table') : 'ko';
  const tabHtml = tabs.length ? `<div class="seg tabs2" role="tablist">${tabs.map(([k, l]) => `<button type="button" role="tab" data-ttab="${k}" aria-selected="${ui.tourTab === k}" class="${ui.tourTab === k ? 'on' : ''}"${k === 'ko' && !t.ko ? ' disabled' : ''}>${l}</button>`).join('')}</div>` : '';

  let body = '';
  if (ui.tourTab === 'groups') body = t.groups.map((_, gi) => groupCard(t, gi, next, 2)).join('');
  else if (ui.tourTab === 'table') body = groupCard(t, 0, next, 0, true);
  else if (ui.tourTab === 'plan') body = planCard(t, next);
  else body = t.ko ? bracket(t, next) : '<p class="fine">Die K.-o.-Runde beginnt nach der Gruppenphase.</p>';

  $('#tour').innerHTML = `<div class="tour-head">${head}<p class="fine tour-info">${esc(info)}</p>${tabHtml}</div>
    <div class="tour-body">${body}</div>
    <button type="button" class="ghost tour-end" data-tour="end">Turnier beenden</button>`;
  const br = $('#bracket');
  if (br) {
    const focus = t.done ? t.ko.rounds.length - 1 : next?.startsWith('k.') ? +next.split('.')[1] : next === 't' ? t.ko.rounds.length - 1 : 0;
    br.scrollLeft = Math.max(0, (br.children[focus]?.offsetLeft || 0) - br.children[0].offsetLeft - (focus ? 48 : 0));
  }
}

function mrow(t, ref, m, next) {
  const done = m.w != null, isNext = ref === next;
  const cls = ['mrow', done ? 'done' : T.ready(m) ? 'ready' : 'wait', isNext ? 'next' : ''].join(' ');
  return `<button type="button" class="${cls}" data-m="${ref}"><span class="a ${done ? (m.w === m.a ? 'win' : 'lose') : ''}">${who(t, m.a)}</span>
    <b>${done ? `${m.la}:${m.lb}` : isNext ? 'jetzt' : '–'}</b><span class="b ${done ? (m.w === m.b ? 'win' : 'lose') : ''}">${who(t, m.b)}</span></button>`;
}

function standTable(t, gi, qual) {
  const rows = T.standings(t, gi).map((s, k) => `<tr class="${qual && k < qual ? 'q' : ''}"><td>${k + 1}</td><td class="nm">${who(t, s.p)}</td><td>${s.sp}</td><td>${s.w}</td><td>${s.l}</td><td>${s.lf}:${s.la}</td></tr>`).join('');
  return `<table class="standings"><tr><th>#</th><th>Spieler</th><th title="Spiele">Sp</th><th title="Siege">S</th><th title="Niederlagen">N</th><th>${t.cfg.sets > 1 ? 'Sets' : 'Legs'}</th></tr>${rows}</table>`;
}

function groupCard(t, gi, next, qual, tableOnly) {
  const gr = t.groups[gi];
  const matches = tableOnly ? '' : `<div class="mlist">${gr.matches.map((m, mi) => mrow(t, `g.${gi}.${mi}`, m, next)).join('')}</div>`;
  return `<section class="gcard"><h3>${t.type === 'league' ? 'Tabelle' : `Gruppe ${esc(gr.name)}`}</h3>${standTable(t, gi, qual)}${qual ? '<p class="fine">Die ersten zwei kommen in die K.-o.-Runde.</p>' : ''}${matches}</section>`;
}

function planCard(t, next) {
  const gr = t.groups[0], days = new Map();
  gr.matches.forEach((m, mi) => { if (!days.has(m.r)) days.set(m.r, []); days.get(m.r).push(mrow(t, `g.0.${mi}`, m, next)); });
  return [...days.entries()].map(([r, rows]) => `<section class="gcard"><h3>Spieltag ${r + 1}</h3><div class="mlist">${rows.join('')}</div></section>`).join('');
}

function bracket(t, next) {
  const R = t.ko.rounds;
  const cols = R.map((ms, r) => `<div class="round"><h3>${esc(T.roundName(t, r))}</h3><div class="slots">${ms.map((m, i) => {
    const ref = `k.${r}.${i}`, done = m.w != null;
    const cls = ['match', done ? 'done' : T.ready(m) ? 'ready' : 'wait', ref === next ? 'next' : '', m.bye ? 'bye' : ''].join(' ');
    const row = (x, l) => `<span class="pl ${done ? (m.w === x ? 'win' : 'lose') : ''}"><span class="nm">${who(t, x)}</span>${done && !m.bye ? `<b>${l}</b>` : ''}</span>`;
    return `<div class="slot ${i % 2 ? 'dn' : 'up'}"><button type="button" class="${cls}" data-m="${ref}" ${m.bye ? 'tabindex="-1"' : ''}>${row(m.a, m.la)}${row(m.b, m.lb)}</button></div>`;
  }).join('')}</div></div>`).join('');
  const th = t.ko.third;
  const third = th ? `<section class="gcard third"><h3>Spiel um Platz 3</h3><div class="mlist">${mrow(t, 't', th, next)}</div></section>` : '';
  return `<div class="bracket" id="bracket" style="--rows:${R[0].length}">${cols}</div>${third}`;
}
