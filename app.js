// Dart-Zähler: Oberfläche, Spielablauf und Kamera-Steuerung
import { boardSVG, label, spoken, R, ORDER } from './board.js?v=2';
import * as G from './game.js?v=2';
import { Detector, CAL_DEFAULT, CAL_NAMES, CAL_BOARD, solveH, mapH } from './vision.js?v=2';
import * as Bot from './bot.js?v=2';
import * as T from './tour.js?v=2';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const KEY = 'dartzaehler.v1';
const MAX_PLAYERS = 6;
const inFrame = (() => { try { return window.top !== window.self; } catch { return true; } })();

// ---- Zustand --------------------------------------------------------------
const human = n => ({ name: `Spieler ${n}`, bot: 0 });
const S = {
  setup: {
    format: 'game', mode: '501', out: 'double', legs: 1, voice: true, draw: true, botLevel: 3,
    players: [human(1), human(2)],
    tPlayers: [human(1), human(2), human(3), human(4)]
  },
  game: null,
  tour: null,
  view: 'setup',
  cam: { cal: null, aspect: 0, sens: 6, shadow: true, tipLen: 26 }
};
let undo = [];
const ui = { mod: 1, edit: -1, camMode: 'off', test: false, hits: [], botHits: [], botT: 0, drag: -1, dragOff: null, stream: null, wake: null, status: null };

const snapshot = () => ({ setup: S.setup, game: S.game, tour: S.tour, view: S.view, cam: S.cam });
const isTour = () => S.setup.format === 'tour';
const plist = () => (isTour() ? S.setup.tPlayers : S.setup.players);
const pmax = () => (isTour() ? T.MAX_TOUR : MAX_PLAYERS);
const curBot = g => !!(g && !g.over && g.players[g.cur].bot);
const BOT_ICON = '<svg class="bi" viewBox="0 0 24 24" aria-label="Computer"><rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13v.5M14.5 13v.5M9.5 16.5h5"/></svg>';
const TROPHY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4"/></svg>';
const pname = (p, i) => p.name.trim() || (p.bot ? 'Computer' : `Spieler ${i + 1}`);
function save() { try { localStorage.setItem(KEY, JSON.stringify(snapshot())); } catch { /* privat oder voll */ } }

// ---- Hilfen ---------------------------------------------------------------
let toastT = 0;
function toast(msg, btn, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${btn ? `<button type="button">${esc(btn)}</button>` : ''}`;
  t.hidden = false;
  if (btn) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, btn ? 6000 : 2800);
}

function dialog(html, handlers = {}) {
  const d = $('#dlg'), box = $('#dlgBox');
  box.innerHTML = html;
  d.hidden = false;
  box.onclick = e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    d.hidden = true;
    handlers[b.dataset.do]?.();
    scheduleBot();
  };
  box.querySelector('button')?.focus();
}

function say(text, interrupt) {
  if (!S.setup.voice || !('speechSynthesis' in window)) return;
  try {
    if (interrupt) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE'; u.rate = 1.05;
    const v = speechSynthesis.getVoices().find(x => x.lang && x.lang.startsWith('de'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  } catch { /* keine Sprachausgabe */ }
}

async function keepAwake(on) {
  try {
    if (on && !ui.wake && navigator.wakeLock) {
      ui.wake = await navigator.wakeLock.request('screen');
      ui.wake.addEventListener('release', () => { ui.wake = null; });
    } else if (!on && ui.wake) { await ui.wake.release(); ui.wake = null; }
  } catch { /* nicht unterstützt */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') keepAwake(S.view === 'game' || !!ui.stream);
});

// ---- Ansichten --------------------------------------------------------------
function show(v) {
  if (v === 'game' && !S.game) v = 'setup';
  if (v === 'tour' && !S.tour) v = 'setup';
  S.view = v;
  $('#setup').hidden = v !== 'setup';
  $('#game').hidden = v !== 'game';
  $('#tour').hidden = v !== 'tour';
  $('#homeBtn').hidden = v === 'setup';
  $('#undoBtn').hidden = v !== 'game';
  if (v !== 'game') stopBot();
  if (v === 'game') renderGame(); else if (v === 'tour') renderTour(); else renderSetup(true);
  layoutCam();
  keepAwake(v === 'game' || !!ui.stream);
  save();
  window.scrollTo(0, 0);
}

function updateTitle() {
  const g = S.game;
  if (S.view === 'tour') { $('#title').textContent = 'Turnier'; return; }
  if (S.view !== 'game' || !g) { $('#title').textContent = 'Dart-Zähler'; return; }
  const mode = g.cfg.mode === 'cricket' ? 'Cricket' : g.cfg.mode;
  const parts = [mode];
  if (g.tour && S.tour) parts.unshift(T.roundName(S.tour, g.tour[0]));
  else if (G.isX01(g)) parts.push(G.OUT[g.cfg.out].name);
  if (!(g.tour && g.cfg.legs === 1)) parts.push(`Leg ${g.leg}`);
  $('#title').textContent = parts.join(' · ');
}

// ---- Start-Bildschirm -----------------------------------------------------
function initSetup() {
  $('#heroBoard').innerHTML = boardSVG();
  const f = $('#setupForm');
  f.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.lvl != null) {
      const p = plist()[+t.dataset.lvl];
      if (p) { p.bot = S.setup.botLevel = +t.value; save(); }
      return;
    }
    if (t.name === 'mode') S.setup.mode = t.value;
    else if (t.name === 'out') S.setup.out = t.value;
    else if (t.name === 'format') { S.setup.format = t.value; renderSetup(true); save(); return; }
    else if (t.id === 'voice') S.setup.voice = t.checked;
    else if (t.id === 'draw') S.setup.draw = t.checked;
    else return;
    renderSetup(); save();
  });
  f.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.p == null) return;
    const p = plist()[+t.dataset.p];
    if (p) p.name = t.value;
    save();
  });
  $('#plist').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    plist().splice(+b.dataset.rm, 1);
    renderSetup(true); save();
  });
  const add = p => {
    const list = plist();
    if (list.length >= pmax()) return;
    list.push(p);
    renderSetup(true); save();
    const inp = $(`#p${list.length - 1}`);
    inp.focus(); inp.select();
  };
  $('#addPlayer').onclick = () => add(human(plist().filter(p => !p.bot).length + 1));
  $('#addBot').onclick = () => {
    const n = plist().filter(p => p.bot).length;
    add({ name: n ? `Computer ${n + 1}` : 'Computer', bot: S.setup.botLevel || 3 });
  };
  $('#legsMinus').onclick = () => { S.setup.legs = Math.max(1, S.setup.legs - 1); renderSetup(); save(); };
  $('#legsPlus').onclick = () => { S.setup.legs = Math.min(11, S.setup.legs + 1); renderSetup(); save(); };
  f.addEventListener('submit', e => {
    e.preventDefault();
    if (isTour()) {
      if (S.setup.tPlayers.length < 3) { toast('Für ein Turnier braucht ihr mindestens 3 Teilnehmer'); return; }
      if (S.tour && S.tour.winner < 0) {
        dialog(`<h2>Neues Turnier?</h2><p>Das laufende Turnier wird beendet.</p>
          <div class="btns"><button class="ghost" data-do="no">Abbrechen</button><button class="primary" data-do="yes">Neues Turnier</button></div>`,
        { yes: startTour });
      } else startTour();
      return;
    }
    if (S.game && !S.game.over) {
      dialog(`<h2>Neues Spiel?</h2><p>Das laufende Spiel wird beendet.</p>
        <div class="btns"><button class="ghost" data-do="no">Abbrechen</button><button class="primary" data-do="yes">Neues Spiel</button></div>`,
      { yes: () => startGame() });
    } else startGame();
  });
  $('#resumeBtn').onclick = () => show('game');
  $('#resumeTourBtn').onclick = () => show('tour');
  $('#camCardBtn').onclick = () => openCamSetup();
  renderSetup(true);
}

function renderSetup(list) {
  const s = S.setup, ps = plist(), max = pmax(), tour = isTour();
  for (const r of $$('input[name=format]')) r.checked = r.value === s.format;
  for (const r of $$('input[name=mode]')) r.checked = r.value === s.mode;
  for (const r of $$('input[name=out]')) r.checked = r.value === s.out;
  $('#formatHint').textContent = tour
    ? 'K.-o.-Turnier mit bis zu 16 Teilnehmern. Die App lost die Paarungen aus und führt den Turnierbaum.'
    : 'Bis zu 6 Spieler an einem Board, auch gegen den Computer.';
  $('#outSet').hidden = s.mode === 'cricket';
  $('#outHint').textContent = G.OUT[s.out].hint;
  $('#legsLegend').textContent = tour ? 'Legs zum Sieg (pro Spiel)' : 'Legs zum Sieg';
  $('#legsOut').textContent = s.legs;
  $('#voice').checked = s.voice;
  $('#draw').checked = s.draw;
  $('#drawRow').hidden = !tour;
  $('#pLegend').textContent = tour ? 'Teilnehmer' : 'Spieler';
  $('#pCount').textContent = `(${ps.length} von ${max})`;
  $('#addPlayer').disabled = $('#addBot').disabled = ps.length >= max;
  $('#startBtn').textContent = tour ? 'Turnier starten' : 'Spiel starten';
  if (list) {
    const lv = Bot.LEVELS.slice(1).map((l, k) => [k + 1, `${l.name} · Ø ${l.avg}`]);
    $('#plist').innerHTML = ps.map((p, i) => `<li class="${p.bot ? 'bot' : ''}"><span class="num">${p.bot ? BOT_ICON : i + 1}</span>
      <input id="p${i}" data-p="${i}" value="${esc(p.name)}" maxlength="16" aria-label="Name ${p.bot ? 'Computer' : 'Spieler'} ${i + 1}" enterkeyhint="done">
      ${ps.length > 1 ? `<button type="button" class="ghost" data-rm="${i}" aria-label="${esc(p.name)} entfernen">×</button>` : ''}
      ${p.bot ? `<select data-lvl="${i}" aria-label="Stärke ${esc(p.name)}">${lv.map(([v, t]) => `<option value="${v}"${v === p.bot ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}</li>`).join('');
  }
  $('#resumeBtn').hidden = !(S.game && !S.game.over && !(S.game.tour && S.tour));
  $('#resumeTourBtn').hidden = !(S.tour && S.tour.winner < 0);
  renderCamCard();
  updateTitle();
}

function renderCamCard() {
  const c = S.cam;
  const txt = !c.cal
    ? 'Noch nicht eingerichtet. Handy fest vor dem Board montieren, dann vier Punkte auf das Board ziehen.'
    : `Eingerichtet, Spitzenlänge ${c.tipLen} mm.` + (ui.stream ? ' Kamera läuft.' : ' Startet über das Kamera-Symbol oben.');
  $('#camCardTxt').textContent = txt;
  $('#camCardTxt').classList.toggle('ok', !!c.cal);
  $('#camCardBtn').textContent = ui.stream ? 'Kamera-Einstellungen' : c.cal ? 'Kamera starten' : 'Kamera einrichten';
}

function startGame(cfg, tourRef) {
  const s = S.setup;
  const ps = s.players.map((p, i) => ({ name: pname(p, i), bot: p.bot }));
  S.game = G.newGame(cfg || { mode: s.mode, out: s.out, legs: s.legs, players: ps });
  if (tourRef) S.game.tour = tourRef;
  undo = []; ui.edit = -1; ui.mod = 1; ui.hits = []; ui.botHits = [];
  $('#dlg').hidden = true;
  show('game');
  say(`Game on! ${S.game.players[S.game.cur].name} beginnt.`, true);
}

// ---- Spiel-Bildschirm -----------------------------------------------------
const MARK = [
  '',
  '<svg viewBox="0 0 30 30" aria-label="1"><path d="M8 22L22 8"/></svg>',
  '<svg viewBox="0 0 30 30" aria-label="2"><path d="M8 22L22 8M8 8l14 14"/></svg>',
  '<svg class="c3" viewBox="0 0 30 30" aria-label="zu"><circle cx="15" cy="15" r="11"/><path d="M10 20L20 10M10 10l10 10"/></svg>'
];

function initGame() {
  $('#nums').innerHTML = Array.from({ length: 20 }, (_, i) => `<button type="button" data-n="${i + 1}">${i + 1}</button>`).join('');
  $('#game').addEventListener('click', e => {
    const b = e.target.closest('button');
    const g = S.game;
    if (!b || !g || curBot(g)) return;
    if (b.dataset.mod) { const m = +b.dataset.mod; ui.mod = ui.mod === m ? 1 : m; renderKeypad(); return; }
    if (b.dataset.n) { enter({ n: +b.dataset.n, m: ui.mod }); return; }
    if (b.dataset.k) { const k = +b.dataset.k; enter(k === 50 ? { n: 25, m: 2 } : k === 25 ? { n: 25, m: 1 } : { n: 0, m: 1 }); return; }
    if (b.dataset.dart) {
      const i = +b.dataset.dart;
      if (g.over || i > g.turn.darts.length) return;
      ui.edit = ui.edit === i || i === g.turn.darts.length ? -1 : i;
      renderGame();
      if (ui.edit >= 0) toast(`Dart ${i + 1}: neuen Wert eintippen`);
      return;
    }
    if (b.dataset.act === 'del') {
      ui.edit = -1;
      if (!g.turn.darts.length) { toast('Keine Darts in dieser Aufnahme – Rückgängig oben nutzen'); return; }
      act(() => G.removeDart(g));
      return;
    }
    if (b.dataset.act === 'next') nextTurn(false);
  });
  $('#homeBtn').onclick = () => show(S.view === 'game' && S.game?.tour && S.tour ? 'tour' : 'setup');
  $('#undoBtn').onclick = doUndo;
}

function enter(d) {
  const g = S.game;
  if (g.over) return;
  ui.mod = 1;
  if (ui.edit >= 0 && ui.edit < g.turn.darts.length) {
    const i = ui.edit;
    ui.edit = -1;
    act(() => G.setDart(g, i, d));
    return;
  }
  ui.edit = -1;
  if (!act(() => G.addDart(g, d))) toast('Aufnahme ist voll – „Weiter“ tippen oder Darts ziehen');
}

// Führt eine Änderung am Spiel aus, mit Rückgängig-Punkt und Ansage
function act(fn) {
  const g = S.game, before = JSON.stringify(g), prev = g.turn.status;
  if (fn() === false) { renderGame(); return false; }
  undo.push(before);
  if (undo.length > 150) undo.shift();
  save(); renderGame();
  if (g.turn.status !== prev) announceStatus();
  return true;
}

function turnTotal(g) {
  const t = g.turn, p = g.players[g.cur];
  if (!G.isX01(g)) return G.turnMarks(t.darts.slice(0, t.used));
  return t.status === 'bust' ? 0 : t.start.score - p.score;
}

function announceStatus() {
  const g = S.game, t = g.turn, p = g.players[g.cur];
  if (t.status === 'done') say(G.isX01(g) ? String(turnTotal(g)) : `${turnTotal(g)} Marks`);
  else if (t.status === 'bust') say('Überworfen');
  else if (t.status === 'won') say(`Game shot! ${p.name} gewinnt ${p.legs + 1 >= g.cfg.legs ? 'das Spiel' : 'das Leg'}.`);
}

function announceNext() {
  const g = S.game, p = g.players[g.cur];
  if (G.isX01(g)) say(p.score <= 170 && G.checkout(p.score, 3, g.cfg.out) ? `${p.name}, du brauchst ${p.score}.` : `${p.name}, ${p.score}.`);
  else say(p.name);
}

function nextTurn(auto) {
  const g = S.game;
  if (!g || g.over) return;
  const before = JSON.stringify(g), leg = g.leg;
  G.nextTurn(g);
  undo.push(before);
  ui.edit = -1; ui.mod = 1; ui.hits = []; ui.botHits = [];
  save(); renderGame(); drawOverlay();
  if (g.over) { showResult(); return; }
  if (g.leg !== leg) toast(`Leg ${g.leg}: ${g.players[g.cur].name} beginnt`);
  else if (auto) toast(`Weiter: ${g.players[g.cur].name}`, 'Rückgängig', doUndo);
  announceNext();
}

function doUndo() {
  if (!undo.length || !S.game) { toast('Nichts zum Rückgängigmachen'); return; }
  stopBot();
  S.game = JSON.parse(undo.pop());
  // Würfe des Computers mit zurücknehmen, bis wieder ein Mensch dran ist
  while (undo.length && curBot(S.game) && S.game.players.some(p => !p.bot)) S.game = JSON.parse(undo.pop());
  ui.edit = -1; ui.mod = 1; ui.botHits = [];
  $('#dlg').hidden = true;
  try { window.speechSynthesis?.cancel(); } catch { /* egal */ }
  save(); renderGame();
}

function legDots(p, g) {
  if (g.cfg.legs < 2) return '';
  const n = Math.min(g.cfg.legs, 9);
  return `<span class="legdots" aria-label="${p.legs} Legs">${Array.from({ length: n }, (_, i) => `<i class="${i < p.legs ? 'w' : ''}"></i>`).join('')}</span>`;
}

function renderGame() {
  const g = S.game;
  if (!g) return;
  const x01 = G.isX01(g), t = g.turn, p = g.players[g.cur], st = t.status;
  updateTitle();

  // Aktiver Spieler
  let msg = '';
  if (st === 'won') msg = p.legs + 1 >= g.cfg.legs ? 'Spiel gewonnen!' : 'Leg gewonnen!';
  else if (st === 'bust') msg = `Überworfen – zurück auf ${t.start.score}`;
  else if (st === 'done') msg = ui.stream ? 'Darts ziehen – es geht automatisch weiter' : 'Aufnahme fertig';
  else if (x01) {
    const co = G.checkout(p.score, 3 - t.used, g.cfg.out);
    if (co) msg = `<span class="co">${co.map(c => `<b>${esc(c)}</b>`).join('')}</span>`;
    else if (p.score <= 170) msg = 'Kein Checkout möglich';
  } else msg = 'Punkte';
  const dartsHtml = [0, 1, 2].map(i => {
    const d = t.darts[i], off = d && i >= t.used;
    const cls = ['dart', d ? '' : 'empty', ui.edit === i ? 'edit' : '', off ? 'void' : ''].join(' ');
    return `<button type="button" class="${cls}" data-dart="${i}" aria-label="Dart ${i + 1}${d ? ': ' + label(d) : ''}">${d ? esc(label(d)) : i + 1}${d && d.cam ? '<span class="src" title="Von der Kamera erkannt"></span>' : ''}</button>`;
  }).join('');
  const tot = turnTotal(g);
  const bot = curBot(g);
  const nextLbl = st === 'won' ? (p.legs + 1 >= g.cfg.legs ? 'Ergebnis anzeigen' : 'Nächstes Leg') : 'Nächster Spieler';
  const legsTxt = g.cfg.legs > 1 ? `Legs ${p.legs}` : x01 ? `Ø ${fmtAvg(p, g)}` : `MPR ${fmtAvg(p, g)}`;
  const botBoard = bot ? `<div class="bot-board" aria-hidden="true">${boardSVG({ numbers: false, hitR: 22, hits: ui.botHits.map((h, k) => {
    const r = Math.hypot(h.x, h.y), f = r > 215 ? 215 / r : 1;
    return { x: h.x * f, y: h.y * f, t: k + 1 };
  }) })}</div>` : '';
  const a = $('#active');
  a.className = 'active ' + (st === 'won' ? 'won' : st === 'bust' ? 'bust' : '') + (bot ? ' isbot' : '');
  a.innerHTML = `<div class="act-top"><span class="act-name">${esc(p.name)}</span><span class="act-legs">${legsTxt}</span></div>
    ${bot ? `<div class="bot-tag">${BOT_ICON} Computer · ${esc(Bot.LEVELS[p.bot]?.name || '')}${st === 'open' ? ' · wirft …' : ''}</div>` : ''}
    ${botBoard}
    <div class="act-score">${x01 ? p.score : p.points}</div>
    <div class="act-msg">${msg}</div>
    <div class="darts">${dartsHtml}<span class="sum" aria-label="Summe">${x01 ? tot : tot + ' M'}</span></div>
    ${st !== 'open' && !bot ? `<button type="button" class="primary next-big" data-act="next">${nextLbl}</button>` : ''}`;

  // Alle Spieler
  if (x01) {
    $('#board2').innerHTML = `<ul class="players">${g.players.map((q, i) => {
      const last = g.log.find(l => l.p === i && l.leg === g.leg);
      return `<li class="${i === g.cur ? 'cur' : ''}"><span class="dot"></span>
        <div><div class="nm">${esc(q.name)}${q.bot ? BOT_ICON : ''}${legDots(q, g)}</div>
        <div class="st">Ø ${fmtAvg(q, g)} · ${q.st.darts} Darts${last ? ` · zuletzt ${last.status === 'bust' ? 'Bust' : last.total}` : ''}</div></div>
        <span class="sc">${q.score}</span></li>`;
    }).join('')}</ul>`;
  } else {
    const head = `<tr><th scope="col"></th>${g.players.map((q, i) => `<th scope="col" class="${i === g.cur ? 'cur' : ''}">${q.bot ? BOT_ICON : ''}${esc(q.name)}<small>${q.points}</small></th>`).join('')}</tr>`;
    const rows = G.CRICKET.map(n => {
      const dead = g.players.every(q => q.marks[n] >= 3);
      return `<tr class="${dead ? 'dead' : ''}"><td class="lbl">${n === 25 ? 'Bull' : n}</td>${g.players.map((q, i) => `<td class="${i === g.cur ? 'cur' : ''}">${MARK[Math.min(3, q.marks[n])]}</td>`).join('')}</tr>`;
    }).join('');
    const mpr = `<tr><td class="lbl">MPR</td>${g.players.map((q, i) => `<td class="${i === g.cur ? 'cur' : ''}">${fmtAvg(q, g)}${legDots(q, g)}</td>`).join('')}</tr>`;
    $('#board2').innerHTML = `<table class="cric">${head}${rows}${mpr}</table>`;
  }

  // Verlauf
  $('#log').innerHTML = g.log.slice(0, 30).map(l => {
    const right = x01 ? (l.status === 'bust' ? 'Bust' : `${l.total} → ${l.rest}`) : `${l.total} M · ${l.rest} P`;
    const cls = l.status === 'bust' ? 'b' : l.status === 'won' ? 'w' : '';
    return `<li><span>${esc(g.players[l.p].name)} <span class="d">${l.darts.map(esc).join(' ')}</span></span><span class="${cls}">${right}</span></li>`;
  }).join('') || '<li class="fine">Noch keine Aufnahmen</li>';

  renderKeypad();
  $('#undoBtn').disabled = !undo.length;
  scheduleBot();
}

// ---- Computer-Gegner --------------------------------------------------------
function stopBot() { clearTimeout(ui.botT); ui.botT = 0; }

function scheduleBot() {
  stopBot();
  const g = S.game;
  if (S.view !== 'game' || !curBot(g) || !$('#dlg').hidden) return;
  const st = g.turn.status;
  const wait = st === 'open' ? (g.turn.darts.length ? 1000 : 1400) : st === 'won' ? 2600 : 1800;
  ui.botT = setTimeout(botStep, wait);
}

function botStep() {
  ui.botT = 0;
  const g = S.game;
  if (S.view !== 'game' || !curBot(g)) return;
  if (g.turn.status !== 'open') { nextTurn(false); return; }
  if (!g.turn.darts.length) ui.botHits = [];
  const r = Bot.throwDart(g);
  ui.botHits.push({ x: r.x, y: r.y });
  act(() => G.addDart(g, { n: r.d.n, m: r.d.m }));
}

function fmtAvg(p, g) {
  const v = G.average(p, g);
  return v == null ? '–' : v.toFixed(G.isX01(g) ? 1 : 2).replace('.', ',');
}

function renderKeypad() {
  const k = $('#keypad');
  k.classList.toggle('d2', ui.mod === 2);
  k.classList.toggle('t3', ui.mod === 3);
  for (const b of $$('[data-mod]')) b.setAttribute('aria-pressed', String(+b.dataset.mod === ui.mod));
  const bot = curBot(S.game);
  const open = S.game && !S.game.over && !bot && (S.game.turn.status === 'open' || ui.edit >= 0);
  for (const b of $$('#nums button, .mods button')) b.disabled = !open;
  for (const b of $$('.acts button')) b.disabled = bot;
}

function showResult() {
  const g = S.game, w = g.players[g.winner], x01 = G.isX01(g);
  const head = x01
    ? '<tr><th>Spieler</th><th>Legs</th><th>Ø</th><th>Darts</th><th>Beste</th><th>Finish</th></tr>'
    : '<tr><th>Spieler</th><th>Legs</th><th>MPR</th><th>Darts</th><th>Beste</th><th>Punkte</th></tr>';
  const rows = g.players.map(p => `<tr><td>${esc(p.name)}</td><td>${p.legs}</td><td>${fmtAvg(p, g)}</td><td>${p.st.darts}</td><td>${p.st.best}${x01 ? '' : ' M'}</td><td>${x01 ? (p.st.finish || '–') : p.points}</td></tr>`).join('');
  say(`Game shot! ${w.name} gewinnt das Spiel.`);
  if (g.tour && S.tour) {
    dialog(`<h2>${esc(w.name)} gewinnt!</h2>
      <p class="fine">${esc(T.roundName(S.tour, g.tour[0]))} · ${g.players[0].legs}:${g.players[1].legs} Legs</p>
      <div class="scroll"><table class="stats">${head}${rows}</table></div>
      <div class="btns"><button class="ghost" data-do="undo">Letzten Wurf zurück</button><button class="primary" data-do="tour">Zum Turnierbaum</button></div>`,
    { tour: recordTourResult, undo: doUndo });
    return;
  }
  dialog(`<h2>${esc(w.name)} gewinnt!</h2>
    <p class="fine">${g.cfg.mode === 'cricket' ? 'Cricket' : g.cfg.mode + ' · ' + G.OUT[g.cfg.out].name} · ${g.leg} ${g.leg === 1 ? 'Leg' : 'Legs'} gespielt</p>
    <div class="scroll"><table class="stats">${head}${rows}</table></div>
    <div class="btns"><button class="ghost" data-do="new">Neues Spiel</button><button class="primary" data-do="again">Revanche</button></div>
    <button class="ghost wide" data-do="undo" style="margin-top:8px">Letzten Wurf zurücknehmen</button>`,
  {
    new: () => show('setup'),
    again: () => {
      const ps = g.players.map(p => ({ name: p.name, bot: p.bot || 0 }));
      ps.push(ps.shift());
      startGame({ ...g.cfg, players: ps });
    },
    undo: doUndo
  });
}

// ---- Turnier ----------------------------------------------------------------
function startTour() {
  const s = S.setup;
  const ps = s.tPlayers.map((p, i) => ({ name: pname(p, i), bot: p.bot }));
  S.tour = T.createTour(ps, { mode: s.mode, out: s.out, legs: s.legs }, s.draw);
  if (S.game?.tour) { S.game = null; undo = []; }
  show('tour');
  say('Die Paarungen stehen. Viel Erfolg!', true);
}

function recordTourResult() {
  const g = S.game, t = S.tour;
  if (!g || !g.tour || !t) { show('setup'); return; }
  const [r, i] = g.tour, m = t.rounds[r]?.[i];
  if (m && m.w == null && g.winner >= 0) T.finish(t, r, i, g.winner === 0 ? 'a' : 'b', g.players[0].legs, g.players[1].legs);
  S.game = null; undo = [];
  show('tour');
  if (t.winner >= 0) say(`${t.players[t.winner].name} gewinnt das Turnier!`, true);
}

function playMatch(r, i) {
  const t = S.tour, m = t?.rounds[r]?.[i], g = S.game;
  if (!m) return;
  if (g?.tour && g.tour[0] === r && g.tour[1] === i) { show('game'); if (g.over) showResult(); return; }
  if (m.w != null) {
    if (!m.bye) toast(`${t.players[m.a].name} ${m.la}:${m.lb} ${t.players[m.b].name}`);
    return;
  }
  if (!T.ready(m)) { toast('Die Gegner für dieses Spiel stehen noch nicht fest'); return; }
  const pa = t.players[m.a], pb = t.players[m.b], cfg = { ...t.cfg, players: [pa, pb] };
  if (pa.bot && pb.bot) {
    const sim = Bot.autoPlay(G.newGame(cfg));
    T.finish(t, r, i, sim.winner === 0 ? 'a' : 'b', sim.players[0].legs, sim.players[1].legs);
    save(); renderTour();
    if (t.winner >= 0) say(`${t.players[t.winner].name} gewinnt das Turnier!`, true);
    else toast(`${sim.players[sim.winner].name} gewinnt ${sim.players[0].legs}:${sim.players[1].legs}`);
    return;
  }
  const go = () => startGame(cfg, [r, i]);
  if (g && !g.over) {
    dialog(`<h2>Spiel starten?</h2><p>Das laufende Spiel wird beendet.</p>
      <div class="btns"><button class="ghost" data-do="no">Abbrechen</button><button class="primary" data-do="yes">Starten</button></div>`, { yes: go });
  } else go();
}

function initTour() {
  $('#tour').addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (b) { const [r, i] = b.dataset.m.split(',').map(Number); playMatch(r, i); return; }
    const a = e.target.closest('[data-tour]');
    if (!a) return;
    if (a.dataset.tour === 'new') { S.setup.format = 'tour'; show('setup'); }
    if (a.dataset.tour === 'end') {
      dialog(`<h2>Turnier beenden?</h2><p>Der Turnierbaum und alle Ergebnisse werden gelöscht.</p>
        <div class="btns"><button class="ghost" data-do="no">Abbrechen</button><button class="primary" data-do="yes">Beenden</button></div>`,
      { yes: () => { S.tour = null; if (S.game?.tour) { S.game = null; undo = []; } show('setup'); } });
    }
  });
}

function renderTour() {
  const t = S.tour;
  if (!t) return;
  updateTitle();
  const g = S.game, live = g?.tour ? g.tour : null;
  const next = live || T.readyMatches(t)[0];
  const who = x => (x == null ? '<span class="tbd">offen</span>' : x < 0 ? '<span class="tbd">Freilos</span>'
    : `${esc(t.players[x].name)}${t.players[x].bot ? BOT_ICON : ''}`);
  const legsTxt = t.cfg.legs === 1 ? '1 Leg' : `First to ${t.cfg.legs} Legs`;
  const info = `${t.cfg.mode === 'cricket' ? 'Cricket' : `${t.cfg.mode} · ${G.OUT[t.cfg.out].name}`} · ${legsTxt} · ${t.players.length} Teilnehmer`;
  let head;
  if (t.winner >= 0) {
    head = `<div class="champ">${TROPHY}<div><small>Turniersieger</small><b>${esc(t.players[t.winner].name)}</b></div></div>
      <button type="button" class="primary big" data-tour="new">Neues Turnier</button>`;
  } else if (next) {
    const [r, i] = next, m = t.rounds[r][i], bots = t.players[m.a].bot && t.players[m.b].bot;
    const btn = live ? (g.over ? 'Ergebnis eintragen' : 'Spiel fortsetzen') : bots ? 'Ergebnis simulieren' : 'Spiel starten';
    head = `<div class="next-match"><small>${live ? 'Läuft gerade' : 'Nächstes Spiel'} · ${esc(T.roundName(t, r))}</small>
      <div class="vs"><span>${who(m.a)}</span><i>gegen</i><span>${who(m.b)}</span></div>
      <button type="button" class="primary big" data-m="${r},${i}">${btn}</button></div>`;
  } else head = '';
  const cols = t.rounds.map((ms, r) => `<div class="round"><h3>${esc(T.roundName(t, r))}</h3><div class="slots">${ms.map((m, i) => {
    const done = m.w != null, isNext = next && next[0] === r && next[1] === i;
    const cls = ['match', done ? 'done' : T.ready(m) ? 'ready' : 'wait', isNext ? 'next' : '', m.bye ? 'bye' : ''].join(' ');
    const row = (x, l) => `<span class="pl ${done ? (m.w === x ? 'win' : 'lose') : ''}"><span class="nm">${who(x)}</span>${done && !m.bye ? `<b>${l}</b>` : ''}</span>`;
    return `<div class="slot ${i % 2 ? 'dn' : 'up'}"><button type="button" class="${cls}" data-m="${r},${i}" ${m.bye ? 'tabindex="-1"' : ''}>${row(m.a, m.la)}${row(m.b, m.lb)}</button></div>`;
  }).join('')}</div></div>`).join('');
  $('#tourHead').innerHTML = `${head}<p class="fine tour-info">${esc(info)}</p>`;
  const br = $('#bracket');
  br.innerHTML = cols;
  br.style.setProperty('--rows', t.rounds[0].length);
  const focus = t.winner >= 0 ? t.rounds.length - 1 : next ? next[0] : 0;
  br.scrollLeft = Math.max(0, (br.children[focus]?.offsetLeft || 0) - br.children[0].offsetLeft - (focus ? 48 : 0));
}

// ---- Kamera ---------------------------------------------------------------
const video = $('#vid');
const det = new Detector(video);
const ov = $('#ov'), octx = ov.getContext('2d');
const STATUS = {
  learn: 'Lerne das leere Board …',
  ready: 'Bereit – wirf!',
  motion: 'Bewegung …',
  busy: 'Hand im Bild – warte …',
  tipcal: 'Stecke einen Dart von Hand genau ins Bullseye',
  nocal: 'Bitte die vier Punkte setzen',
  paused: 'Pausiert'
};

function initCam() {
  applyCamOpts();
  det.on('status', onStatus).on('dart', onDart).on('big', onBig).on('tipcal', onTipCal).on('frame', drawOverlay);
  $('#camBtn').onclick = async () => {
    if (!ui.stream) {
      if (await startCam()) { if (!S.cam.cal) openCamSetup(); else { layoutCam(); toast('Kamera läuft'); } }
    } else openCamSetup();
  };
  $('#setupCamBtn').onclick = () => openCamSetup();
  $('#pauseBtn').onclick = () => { det.pause(!det.paused); onStatus({ s: det.paused ? 'paused' : det.st }); };
  $('#camDone').onclick = closeCamSetup;
  $('#camOffBtn').onclick = () => { stopCam(); };
  $('#tipCalBtn').onclick = () => {
    det.calibrateTip(!det.tipCal);
    $('#hitOut').textContent = det.tipCal ? 'Board leer lassen, dann einen Dart von Hand ins Bullseye stecken' : '';
    onStatus({ s: det.st });
  };
  $('#relearnBtn').onclick = () => { det.relearn(); ui.hits = []; drawOverlay(); };
  $('#calResetBtn').onclick = () => {
    S.cam.cal = CAL_DEFAULT.map(p => ({ ...p }));
    S.cam.aspect = video.videoWidth / video.videoHeight || 0;
    det.setCal(S.cam.cal); save(); drawOverlay();
  };
  $('#sens').oninput = e => { S.cam.sens = +e.target.value; applyCamOpts(); save(); };
  $('#tipLen').oninput = e => { S.cam.tipLen = +e.target.value; applyCamOpts(); save(); };
  $('#shadow').onchange = e => { S.cam.shadow = e.target.checked; applyCamOpts(); save(); };
  $('#testMode').onchange = e => { ui.test = e.target.checked; };
  video.addEventListener('resize', checkAspect);
  video.addEventListener('pause', () => { if (ui.stream) video.play().catch(() => {}); });
  window.addEventListener('resize', () => drawOverlay());

  ov.addEventListener('pointerdown', e => {
    if (ui.camMode !== 'full') { openCamSetup(); return; }
    if (ui.camMode !== 'full') return;
    const r = videoRect(), b = ov.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    const pts = (S.cam.cal || CAL_DEFAULT).map(p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h }));
    let best = -1, bd = 48;
    pts.forEach((p, i) => { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = i; } });
    if (best < 0) return;
    if (!S.cam.cal) S.cam.cal = CAL_DEFAULT.map(p => ({ ...p }));
    ui.drag = best; ui.dragOff = { x: pts[best].x - x, y: pts[best].y - y };
    ov.setPointerCapture(e.pointerId);
    e.preventDefault();
    moveHandle(e);
  });
  ov.addEventListener('pointermove', e => { if (ui.drag >= 0) moveHandle(e); });
  ov.addEventListener('pointerup', endDrag);
  ov.addEventListener('pointercancel', endDrag);
}

function applyCamOpts() {
  const c = S.cam;
  det.setOpts({ sens: 62 - 5 * c.sens, shadow: c.shadow, tipLen: c.tipLen });
  $('#sens').value = c.sens; $('#sensOut').textContent = `${c.sens} von 10`;
  $('#tipLen').value = c.tipLen; $('#tipOut').textContent = `${c.tipLen} mm`;
  $('#shadow').checked = c.shadow;
}

async function startCam() {
  if (ui.stream) return true;
  if (!navigator.mediaDevices?.getUserMedia) { camError('nosupport'); return false; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    ui.stream = stream;
    video.srcObject = stream;
    await video.play().catch(() => {});
    stream.getVideoTracks()[0]?.addEventListener('ended', stopCam);
    det.setCal(S.cam.cal);
    det.start();
    if (!S.cam.cal) onStatus({ s: 'nocal' });
    keepAwake(true);
    layoutCam(); renderCamCard();
    return true;
  } catch (e) {
    camError(e && e.name);
    return false;
  }
}

function stopCam() {
  det.stop();
  if (ui.stream) for (const t of ui.stream.getTracks()) t.stop();
  ui.stream = null; video.srcObject = null; ui.hits = [];
  ui.camMode = 'off';
  layoutCam(); renderCamCard();
  if (S.view === 'game') renderGame();
  keepAwake(S.view === 'game');
}

function camError(name) {
  const msg = inFrame
    ? 'In dieser eingebetteten Vorschau ist die Kamera gesperrt. Öffne die App über ihre eigene Adresse direkt in Safari, dann funktioniert die Kamera-Erkennung.'
    : name === 'NotAllowedError'
      ? 'Der Kamerazugriff wurde verweigert. In Safari: „aA“ in der Adressleiste › Website-Einstellungen › Kamera › Erlauben. Danach neu laden.'
      : name === 'nosupport'
        ? 'Dieser Browser erlaubt hier keinen Kamerazugriff. Die App muss über eine https-Adresse geöffnet werden.'
        : name === 'NotFoundError' ? 'Es wurde keine Kamera gefunden.' : 'Die Kamera konnte nicht gestartet werden.';
  dialog(`<h2>Kamera</h2><p>${esc(msg)}</p><p class="fine">Die Punkte kannst du jederzeit über die Tastatur eingeben.</p>
    <div class="btns"><span></span><button class="primary" data-do="ok">OK</button></div>`);
}

async function openCamSetup() {
  if (!ui.stream && !(await startCam())) return;
  ui.camMode = 'full';
  ui.test = !(S.game && !S.game.over && S.view === 'game');
  $('#testMode').checked = ui.test;
  $('#hitOut').textContent = S.cam.cal ? '' : 'Ziehe die vier Punkte auf den Rand des Doppelrings';
  layoutCam();
}

function closeCamSetup() {
  if (det.tipCal) det.calibrateTip(false);
  ui.camMode = ui.stream ? 'auto' : 'off';
  ui.test = false;
  layoutCam();
  if (S.view === 'game') renderGame(); else renderSetup();
}

function layoutCam() {
  let m = 'off';
  if (ui.stream) m = ui.camMode === 'full' ? 'full' : S.view === 'game' ? 'mini' : 'pip';
  $('#cam').className = 'cam ' + m;
  $('#camBtn').classList.toggle('on', !!ui.stream);
  document.body.style.overflow = m === 'full' ? 'hidden' : '';
  if (m !== 'off') requestAnimationFrame(() => drawOverlay());
}

function checkAspect() {
  const a = video.videoWidth / video.videoHeight;
  if (S.cam.cal && S.cam.aspect && Math.abs(a - S.cam.aspect) > 0.05) {
    det.pause(true);
    $('#camStatus').textContent = 'Kamerabild hat sich gedreht – bitte neu einrichten';
    $('#camStatus').className = 'cam-status wait';
    toast('Kamerabild hat sich gedreht – bitte die vier Punkte neu setzen', 'Einrichten', openCamSetup);
  }
}

function onStatus(e) {
  ui.status = e;
  let t = STATUS[e.s] || '';
  if (e.s === 'hit' && e.hit) t = `Erkannt: ${label(e.hit)}`;
  if (det.paused) t = STATUS.paused;
  if (ui.stream && !S.cam.cal) t = STATUS.nocal;
  const el = $('#camStatus');
  el.textContent = t;
  el.className = 'cam-status ' + (['ready', 'hit'].includes(e.s) && !det.paused ? 'live' : 'wait');
  $('#pauseBtn').textContent = det.paused ? 'Fortsetzen' : 'Pause';
  $('#tipCalBtn').textContent = det.tipCal ? 'Kalibrierung abbrechen' : 'Spitze kalibrieren';
  if (ui.camMode === 'full' && det.tipCal) $('#hitOut').textContent = e.s === 'learn' ? STATUS.learn : STATUS.tipcal;
}

function onDart(h) {
  const lbl = label(h.s);
  ui.hits.push({ x: h.ix, y: h.iy, t: lbl });
  if (ui.hits.length > 3) ui.hits.shift();
  drawOverlay();
  if (ui.camMode === 'full') $('#hitOut').textContent = `Erkannt: ${lbl}`;
  if (ui.camMode === 'full' && ui.test) { say(spoken(h.s), true); return; }
  const g = S.game;
  if (!g || S.view !== 'game' || g.over) return;
  if (curBot(g)) { toast('Der Computer ist dran'); return; }
  if (g.turn.status !== 'open') { toast('Aufnahme ist voll – bitte Darts ziehen'); return; }
  say(spoken(h.s));
  ui.edit = -1;
  act(() => G.addDart(g, { n: h.s.n, m: h.s.m, cam: 1 }));
}

function onBig() {
  ui.hits = [];
  drawOverlay();
  if (ui.camMode === 'full' && ui.test) { $('#hitOut').textContent = ''; return; }
  const g = S.game;
  if (!g || S.view !== 'game' || g.over || curBot(g)) return;
  if (g.turn.status === 'open' && !g.turn.darts.length) return;
  nextTurn(true);
}

function onTipCal(e) {
  S.cam.tipLen = e.len;
  applyCamOpts(); save(); renderCamCard();
  $('#hitOut').textContent = `Spitzenlänge gemessen: ${e.len} mm. Dart wieder herausziehen.`;
  onStatus({ s: 'ready' });
  say('Spitze kalibriert');
}

function videoRect() {
  const st = $('#stage'), W = st.clientWidth, H = st.clientHeight;
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const sc = Math.min(W / vw, H / vh), w = vw * sc, h = vh * sc;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H, sc, vw, vh };
}

function drawOverlay() {
  if (ui.camMode === 'off' || !$('#cam').matches('.mini, .full, .pip')) return;
  const r = videoRect(), dpr = window.devicePixelRatio || 1;
  const cw = Math.round(r.W * dpr), ch = Math.round(r.H * dpr);
  if (ov.width !== cw || ov.height !== ch) { ov.width = cw; ov.height = ch; }
  octx.setTransform(dpr, 0, 0, dpr, 0, 0);
  octx.clearRect(0, 0, r.W, r.H);
  const full = ui.camMode === 'full';
  const pts = S.cam.cal || (full ? CAL_DEFAULT : null);
  if (pts) {
    const P = pts.map(p => ({ x: r.x + p.x * r.w, y: r.y + p.y * r.h }));
    const H = solveH(CAL_BOARD, P);
    if (H) {
      const at = (rad, deg) => { const t = deg * Math.PI / 180; return mapH(H, rad * Math.sin(t), -rad * Math.cos(t)); };
      octx.strokeStyle = 'rgba(125, 249, 255, .85)';
      octx.lineWidth = full ? 1.5 : 1;
      for (const rad of [R.bull, R.outer, R.tIn, R.tOut, R.dIn, R.dOut]) {
        octx.beginPath();
        for (let a = 0; a <= 360; a += 4) { const q = at(rad, a); a ? octx.lineTo(q.x, q.y) : octx.moveTo(q.x, q.y); }
        octx.stroke();
      }
      octx.beginPath();
      for (let i = 0; i < 20; i++) { const a = at(R.outer, i * 18 + 9), b = at(R.dOut, i * 18 + 9); octx.moveTo(a.x, a.y); octx.lineTo(b.x, b.y); }
      octx.stroke();
      if (full) {
        octx.font = '600 14px Barlow, sans-serif'; octx.textAlign = 'center'; octx.textBaseline = 'middle';
        octx.fillStyle = 'rgba(125, 249, 255, .95)';
        ORDER.forEach((n, i) => { const q = at(190, i * 18); octx.fillText(n, q.x, q.y); });
        P.forEach((q, i) => {
          octx.lineWidth = 3; octx.strokeStyle = '#0e0f0d';
          octx.beginPath(); octx.arc(q.x, q.y, 17, 0, Math.PI * 2); octx.stroke();
          octx.lineWidth = 2; octx.strokeStyle = ui.drag === i ? '#4fc283' : '#fff7e6';
          octx.beginPath(); octx.arc(q.x, q.y, 17, 0, Math.PI * 2); octx.stroke();
          octx.fillStyle = '#e03a31';
          octx.beginPath(); octx.arc(q.x, q.y, 2.5, 0, Math.PI * 2); octx.fill();
          const lx = q.x + 24, ly = q.y - 22;
          octx.fillStyle = '#c8261f';
          octx.beginPath(); octx.roundRect ? octx.roundRect(lx - 16, ly - 12, 32, 24, 6) : octx.rect(lx - 16, ly - 12, 32, 24); octx.fill();
          octx.fillStyle = '#fff7e6'; octx.font = '700 15px Barlow, sans-serif';
          octx.fillText(CAL_NAMES[i], lx, ly + 1);
        });
      }
    }
  }
  octx.font = '700 15px Barlow, sans-serif'; octx.textAlign = 'left'; octx.textBaseline = 'middle';
  for (const h of ui.hits) {
    const x = r.x + h.x * r.w, y = r.y + h.y * r.h;
    octx.fillStyle = '#fff'; octx.strokeStyle = '#000'; octx.lineWidth = 2;
    octx.beginPath(); octx.arc(x, y, full ? 7 : 5, 0, Math.PI * 2); octx.fill(); octx.stroke();
    if (full) {
      octx.lineWidth = 4; octx.strokeStyle = '#000'; octx.strokeText(h.t, x + 11, y);
      octx.fillStyle = '#fff'; octx.fillText(h.t, x + 11, y);
    }
  }
}

function moveHandle(e) {
  const r = videoRect(), b = ov.getBoundingClientRect();
  const x = e.clientX - b.left + ui.dragOff.x, y = e.clientY - b.top + ui.dragOff.y;
  const p = S.cam.cal[ui.drag];
  p.x = clamp((x - r.x) / r.w, 0, 1);
  p.y = clamp((y - r.y) / r.h, 0, 1);
  drawOverlay();
  drawLoupe(p, r);
}

function endDrag() {
  if (ui.drag < 0) return;
  ui.drag = -1;
  $('#loupe').hidden = true;
  S.cam.cal = S.cam.cal.map(p => ({ ...p }));
  S.cam.aspect = video.videoWidth / video.videoHeight || 0;
  det.setCal(S.cam.cal);
  if (det.paused) det.pause(false);
  ui.hits = [];
  save(); drawOverlay(); renderCamCard();
  $('#hitOut').textContent = '';
}

function drawLoupe(p, r) {
  const L = $('#loupe'), c = L.getContext('2d'), size = L.width, zoom = 4;
  L.hidden = false;
  const left = r.x + p.x * r.w > r.W / 2;
  L.style.left = left ? '10px' : 'auto';
  L.style.right = left ? 'auto' : '10px';
  const src = size / 2 / (zoom * r.sc);
  c.fillStyle = '#000'; c.fillRect(0, 0, size, size);
  try { c.drawImage(video, p.x * r.vw - src / 2, p.y * r.vh - src / 2, src, src, 0, 0, size, size); } catch { /* Video noch nicht bereit */ }
  c.strokeStyle = '#7df9ff'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(size / 2, 0); c.lineTo(size / 2, size / 2 - 12); c.moveTo(size / 2, size / 2 + 12); c.lineTo(size / 2, size);
  c.moveTo(0, size / 2); c.lineTo(size / 2 - 12, size / 2); c.moveTo(size / 2 + 12, size / 2); c.lineTo(size, size / 2); c.stroke();
}

// ---- Start ----------------------------------------------------------------
function valid(g) {
  return g && g.cfg && Array.isArray(g.players) && g.players.length && g.turn && Array.isArray(g.turn.darts);
}

function boot(data) {
  let d = data && data.setup ? data : null;
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { d = null; } }
  if (d) {
    const def = { players: S.setup.players, tPlayers: S.setup.tPlayers };
    Object.assign(S.setup, d.setup || {});
    const toP = (p, i) => (typeof p === 'string' ? { name: p, bot: 0 }
      : { name: String(p?.name ?? `Spieler ${i + 1}`), bot: clamp(Math.round(+p?.bot || 0), 0, Bot.MAX_LEVEL) });
    for (const [k, max] of [['players', MAX_PLAYERS], ['tPlayers', T.MAX_TOUR]]) {
      const l = S.setup[k];
      S.setup[k] = Array.isArray(l) && l.length ? l.slice(0, max).map(toP) : def[k];
    }
    S.setup.format = S.setup.format === 'tour' ? 'tour' : 'game';
    S.game = valid(d.game) ? d.game : null;
    S.tour = T.valid(d.tour) ? d.tour : null;
    S.view = S.game && d.view === 'game' ? 'game' : S.tour && d.view === 'tour' ? 'tour' : 'setup';
    Object.assign(S.cam, d.cam || {});
  }
  initSetup(); initGame(); initTour(); initCam();
  show(S.view);
  if (S.game && S.game.over && S.view === 'game') showResult();
}

window.claude?.hot?.snapshot?.(() => snapshot());
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
