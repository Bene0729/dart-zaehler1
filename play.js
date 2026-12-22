// Spielbildschirm: Anzeige je Spielmodus, Tastatur, Computer-Gegner, Rückgängig und Ergebnis
import { $, $$, esc, fmt, S, ui, app, save, saveHistory, toast, dialog, hush, ICON, profile } from './core.js?v=7';
import { boardSVG, label } from './board.js?v=7';
import * as G from './game.js?v=7';
import * as Bot from './bot.js?v=7';
import * as T from './tour.js?v=7';
import { record, trainBest } from './stats.js?v=7';
import * as C from './caller.js?v=7';
import { sound, banner, confetti, shake, countTo, restart } from './fx.js?v=7';

const MARK = [
  '',
  '<svg viewBox="0 0 30 30" aria-label="1"><path d="M8 22L22 8"/></svg>',
  '<svg viewBox="0 0 30 30" aria-label="2"><path d="M8 22L22 8M8 8l14 14"/></svg>',
  '<svg class="c3" viewBox="0 0 30 30" aria-label="zu"><circle cx="15" cy="15" r="11"/><path d="M10 20L20 10M10 10l10 10"/></svg>'
];
const TEAM_COLORS = ['#c8261f', '#1d9c57'];

// Farbe eines Spielers bzw. Teams
function sideColor(g, i) {
  const p = g.players[i];
  if (p.members.length > 1) return TEAM_COLORS[i % 2];
  const m = p.members[0];
  return m.bot ? '#6f6a5c' : profile(m.pid)?.color || '#6f6a5c';
}

export function startGame(cfg, extra = {}) {
  finishGame();
  S.game = G.newGame(cfg);
  if (extra.tour) S.game.tour = extra.tour;
  ui.undo = []; ui.edit = -1; ui.mod = 1; ui.hits = []; ui.botHits = []; ui.peek = false; ui.enter = performance.now() + 500;
  $('#dlg').hidden = true;
  app.show('game');
  C.callStart(S.game);
}

export function initGame() {
  $('#nums').innerHTML = Array.from({ length: 20 }, (_, i) => `<button type="button" data-n="${i + 1}">${i + 1}</button>`).join('');
  $('#game').addEventListener('click', e => {
    const b = e.target.closest('button');
    const g = S.game;
    if (b?.hasAttribute('data-tvkeys')) {
      if (ui.peek) ui.peek = false; else { S.setup.tvKeys = !S.setup.tvKeys; save(); }
      renderGame(); return;
    }
    if (!b || !g || G.curBot(g)) return;
    if (b.dataset.mod) { const m = +b.dataset.mod; ui.mod = ui.mod === m ? 1 : m; renderKeypad(); return; }
    if (b.dataset.n) { enter({ n: +b.dataset.n, m: ui.mod }); return; }
    if (b.dataset.k) { const k = +b.dataset.k; enter(k === 50 ? { n: 25, m: 2 } : k === 25 ? { n: 25, m: 1 } : { n: 0, m: 1 }); return; }
    if (b.dataset.dart) {
      const i = +b.dataset.dart;
      if (g.over || i > g.turn.darts.length) return;
      // TV-Ansicht ohne Tastatur: Tippen auf das nächste leere Feld blendet die Tastatur für diese Aufnahme ein
      if (S.setup.tv && !S.setup.tvKeys && i === g.turn.darts.length) { ui.peek = !ui.peek; renderGame(); return; }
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
  $('#undoBtn').onclick = doUndo;
  $('#logBtn').onclick = showLog;
  $('#tvBtn').onclick = toggleTv;
  Object.assign(app, { renderGame, startGame, showResult, scheduleBot, stopBot, onCamDart, onCamBig, onCamFell, afterDialog: scheduleBot });
}

function enter(d) {
  const g = S.game;
  if (g.over) return;
  ui.mod = 1;
  if (ui.edit >= 0 && ui.edit < g.turn.darts.length) {
    const i = ui.edit;
    ui.edit = -1;
    ui.pop = i;
    act(() => G.setDart(g, i, d));
    return;
  }
  ui.edit = -1;
  if (!act(() => G.addDart(g, d))) toast('Aufnahme ist voll – „Weiter“ tippen oder Darts ziehen');
}

// Großer Wert des aktiven Spielers als Zahl (für das Hochzählen)
function bigNum(g) { const v = bigValue(g, g.players[g.cur]); return typeof v === 'number' ? v : NaN; }

// Führt eine Änderung am Spiel aus, mit Rückgängig-Punkt, Ansage, Ton und Effekt.
// src: key (getippt), cam (Kamera) oder bot (Computer)
function act(fn, src = 'key') {
  const g = S.game, before = JSON.stringify(g), prev = g.turn.status, nd = g.turn.darts.length, cur = g.cur, pb = bigNum(g);
  const was = g.players.map(p => [p.killer, p.out]);
  if (fn() === false) { renderGame(); return false; }
  ui.undo.push(before);
  if (ui.undo.length > 150) ui.undo.shift();
  const added = g.turn.darts.length > nd ? g.turn.darts[g.turn.darts.length - 1] : null;
  if (added) ui.pop = g.turn.darts.length - 1;
  save(); renderGame();
  if (g.cur === cur) countTo($('#game [data-big]'), pb, bigNum(g));
  if (added) {
    sound.hit(added);
    if (src !== 'key') C.callDart(added);
  }
  if (g.cfg.mode === 'killer') {
    g.players.forEach((p, i) => {
      if (p.out && !was[i][1]) C.callKiller(p, 'out');
      else if (p.killer && !was[i][0]) { C.callKiller(p, 'killer'); banner('KILLER', 'red', p.name); }
    });
  }
  if (g.turn.status !== prev) { C.callStatus(g); statusFx(g); }
  return true;
}

// Ton und Bild zum Ende einer Aufnahme
function statusFx(g) {
  const t = g.turn, tot = G.turnTotal(g), m = g.cfg.mode, later = f => setTimeout(f, 140);
  if (t.status === 'bust') { shake(turnEl()); later(() => sound.bust()); return; }
  if (t.status === 'done') {
    if (G.isX01(g) && m !== 'co') {
      if (tot === 180) { banner('180', 'gold'); later(() => sound.big()); confetti(false); }
      else if (tot >= 100) { restart($('#game .sum'), 'pulse'); later(() => sound.ton()); }
    } else if (G.isCricket(g) && tot >= 9) { banner('9 MARKS', 'gold'); later(() => sound.big()); }
    return;
  }
  if (t.status !== 'won') return;
  const w = g.players[t.wi >= 0 ? t.wi : g.cur];
  if (m === 'co') { restart($('#game .sum'), 'pulse'); later(() => sound.leg()); return; }
  if (m === 'atc') { banner('GESCHAFFT', 'green'); later(() => sound.win()); confetti(false); return; }
  if (t.sh) { banner('SHANGHAI!', 'gold', w.name); later(() => sound.win()); confetti(true); return; }
  const lv = G.winLevel(g);
  const what = lv === 'match' ? `${w.name} gewinnt das Spiel` : lv === 'set' ? `Set für ${w.name}` : `Leg für ${w.name}`;
  banner('GAME SHOT', 'green', G.isX01(g) && tot >= 100 ? `${tot} Finish · ${what}` : what);
  if (lv === 'match') { later(() => sound.win()); confetti(true); } else { later(() => sound.leg()); if (lv === 'set') confetti(false); }
}

function nextTurn(auto) {
  const g = S.game;
  if (!g || g.over) return;
  const before = JSON.stringify(g), leg = g.leg, set = g.set, round = g.round;
  G.nextTurn(g);
  ui.undo.push(before);
  ui.edit = -1; ui.mod = 1; ui.hits = []; ui.botHits = []; ui.peek = false; ui.enter = performance.now() + 500;
  save(); renderGame(); app.drawOverlay?.();
  if (g.over) { showResult(); return; }
  const who = G.thrower(g).name;
  if (g.set !== set) toast(`Set ${g.set}: ${who} beginnt`);
  else if (g.leg !== leg) toast(`Leg ${G.legNo(g)}: ${who} beginnt`);
  else if (g.cfg.mode === 'shanghai' && g.round !== round) toast(g.round > G.SHANGHAI_ROUNDS ? `Gleichstand – Verlängerung, Runde ${g.round}` : `Runde ${g.round}: nur die ${g.round} zählt`);
  else if (auto && g.players.length > 1) toast(`Weiter: ${who}`, 'Rückgängig', doUndo);
  C.callNext(g, { round, leg, set });
}

function doUndo() {
  if (!ui.undo.length || !S.game) { toast('Nichts zum Rückgängigmachen'); return; }
  stopBot();
  S.game = JSON.parse(ui.undo.pop());
  // Würfe des Computers mit zurücknehmen, bis wieder ein Mensch dran ist
  while (ui.undo.length && G.curBot(S.game) && S.game.players.some(p => p.members.some(m => !m.bot))) S.game = JSON.parse(ui.undo.pop());
  ui.edit = -1; ui.mod = 1; ui.botHits = [];
  $('#dlg').hidden = true;
  hush();
  save(); renderGame();
}

// ---- Anzeige ---------------------------------------------------------------
function legDots(p, g) {
  if (g.cfg.legs < 2) return '';
  const n = Math.min(g.cfg.legs, 9);
  return `<span class="legdots" aria-label="${p.legs} Legs">${Array.from({ length: n }, (_, i) => `<i class="${i < p.legs ? 'w' : ''}"></i>`).join('')}</span>`;
}

const hearts = n => `<span class="hearts" aria-label="${n} Leben">${Array.from({ length: G.KILLER_LIVES }, (_, i) => `<i class="${i < n ? 'on' : ''}">${ICON.heart}</i>`).join('')}</span>`;

function avgTxt(st, g) {
  const v = G.average(st, g);
  if (G.isX01(g)) return `Ø ${fmt(v, 1)}`;
  if (G.isCricket(g)) return `MPR ${fmt(v, 2)}`;
  return '';
}

function infoTxt(g, p) {
  const m = g.cfg.mode;
  if (m === 'co') return `${g.co.n + 1}/${G.CO_ROUNDS} · ${g.co.hits} ✓`;
  if (m === 'atc') return `${p.st.darts + g.turn.used} Darts`;
  if (g.cfg.sets > 1) return `Sets ${p.sets} · Legs ${p.legs}`;
  if (g.cfg.legs > 1) return `Legs ${p.legs}`;
  if (m === 'shanghai') return `Runde ${g.round}${g.round <= G.SHANGHAI_ROUNDS ? ` / ${G.SHANGHAI_ROUNDS}` : ''}`;
  if (m === 'killer') return hearts(p.lives);
  return avgTxt(G.thrower(g).st, g);
}

function bigValue(g, p) {
  const m = g.cfg.mode;
  if (G.isX01(g)) return p.score;
  if (m === 'killer') return `D${p.num}`;
  if (m === 'atc') { const n = G.ATC[p.target]; return n === 25 ? 'Bull' : n ?? '✓'; }
  return p.points;
}

function openMsg(g, p, t) {
  const m = g.cfg.mode;
  if (G.isX01(g)) {
    const co = G.checkout(p.score, 3 - t.used, g.cfg.out);
    if (co) return `<span class="co">${co.map(c => `<b>${esc(c)}</b>`).join('')}</span>`;
    return p.score <= 170 ? 'Kein Checkout möglich' : '';
  }
  if (G.isCricket(g)) {
    const open = G.CRICKET.filter(n => p.marks[n] < 3).map(n => (n === 25 ? 'Bull' : n));
    return `<span class="sub">${G.MODES[m].cut ? 'Punkte · wenig ist gut' : 'Punkte'}</span>${open.length ? `Offen: ${open.join(' ')}` : 'Alles zu'}`;
  }
  if (m === 'killer') return p.killer ? '<span class="tag">KILLER</span> Triff die Doppel der anderen' : `Triff D${p.num}, dann bist du Killer`;
  if (m === 'shanghai') return `<span class="sub">Punkte</span>Nur die ${g.round} zählt`;
  if (m === 'atc') return `<span class="sub">Ziel</span>Noch ${G.ATC.length - p.target} Felder`;
  return '';
}

function statusMsg(g, p, t) {
  const m = g.cfg.mode;
  if (t.status === 'won') {
    if (m === 'co') return 'Checkout geschafft!';
    if (m === 'atc') return 'Geschafft!';
    if (t.sh) return 'Shanghai!';
    const w = g.players[t.wi >= 0 ? t.wi : g.cur], lv = G.winLevel(g);
    const what = lv === 'match' ? 'Spiel' : lv === 'set' ? 'Set' : 'Leg';
    return w === p ? `${what} gewonnen!` : `${esc(w.name)} gewinnt das ${what}!`;
  }
  if (t.status === 'bust') return m === 'co' ? 'Überworfen' : `Überworfen – zurück auf ${t.snap[g.cur].score}`;
  if (t.status === 'done') return ui.stream ? 'Darts ziehen – es geht automatisch weiter' : 'Aufnahme fertig';
  return openMsg(g, p, t);
}

function nextLabel(g, t) {
  if (g.cfg.mode === 'co') return g.co.n + 1 >= G.CO_ROUNDS ? 'Ergebnis anzeigen' : 'Nächster Checkout';
  if (t.status === 'won') {
    if (G.MODES[g.cfg.mode].train) return 'Ergebnis anzeigen';
    const lv = G.winLevel(g);
    return lv === 'match' ? 'Ergebnis anzeigen' : lv === 'set' ? 'Nächstes Set' : 'Nächstes Leg';
  }
  return g.players.length > 1 ? 'Nächster Spieler' : 'Nächste Aufnahme';
}

export function renderGame() {
  const g = S.game;
  if (!g || S.view !== 'game') return;
  app.updateTitle?.();
  const t = g.turn, p = g.players[g.cur], th = G.thrower(g), st = t.status, bot = G.curBot(g);
  const dartsHtml = [0, 1, 2].map(i => {
    const d = t.darts[i], off = d && i >= t.used;
    const cls = ['dart', d ? '' : 'empty', ui.edit === i ? 'edit' : '', off ? 'void' : '', d && ui.pop === i ? 'pop' : ''].join(' ');
    return `<button type="button" class="${cls}" data-dart="${i}" aria-label="Dart ${i + 1}${d ? ': ' + label(d) : ''}">${d ? esc(label(d)) : i + 1}${d && d.cam ? '<span class="src" title="Von der Kamera erkannt"></span>' : ''}</button>`;
  }).join('');
  ui.pop = -1;
  const tot = G.turnTotal(g);
  const sum = G.isCricket(g) ? `${tot} M` : g.cfg.mode === 'killer' ? (tot ? `−${tot}` : '') : g.cfg.mode === 'atc' ? `+${tot}` : tot;
  const tv = !!S.setup.tv;
  document.body.classList.toggle('tv', tv);
  document.body.classList.toggle('tv-nokeys', tv && !S.setup.tvKeys && ui.edit < 0 && !ui.peek);
  $('#tvBtn').classList.toggle('on', tv);
  $('#tvBtn').setAttribute('aria-pressed', String(tv));
  if (tv) {
    const a0 = $('#active');
    a0.className = 'active'; a0.innerHTML = '';
    $('#board2').innerHTML = tvView(g, dartsHtml, sum);
    renderKeypad();
    $('#undoBtn').disabled = !ui.undo.length;
    scheduleBot();
    return;
  }
  const botBoard = bot ? `<div class="bot-board" aria-hidden="true">${boardSVG({ numbers: false, hitR: 22, hits: ui.botHits.map((h, k) => {
    const r = Math.hypot(h.x, h.y), f = r > 215 ? 215 / r : 1;
    return { x: h.x * f, y: h.y * f, t: k + 1 };
  }) })}</div>` : '';
  const team = p.members.length > 1;
  const a = $('#active');
  a.className = 'active ' + (st === 'won' ? 'won' : st === 'bust' ? 'bust' : '') + (bot ? ' isbot' : '') + (performance.now() < (ui.enter || 0) ? ' enter' : '');
  a.style.setProperty('--pc', sideColor(g, g.cur));
  a.innerHTML = `<div class="act-top"><span class="act-name">${esc(th.name)}</span><span class="act-info">${infoTxt(g, p)}</span></div>
    ${team ? `<div class="act-sub">Team ${esc(p.name)}</div>` : ''}
    ${bot ? `<div class="bot-tag">${ICON.bot} Computer · ${esc(Bot.LEVELS[th.bot]?.name || '')}${st === 'open' ? ' · wirft …' : ''}</div>` : ''}
    <div class="act-row"><div class="act-score" data-big>${esc(bigValue(g, p))}</div>${bot ? botBoard : `<div class="act-msg">${statusMsg(g, p, t)}</div>`}</div>
    ${bot ? `<div class="act-msg">${statusMsg(g, p, t)}</div>` : ''}
    <div class="darts">${dartsHtml}<span class="sum" aria-label="Summe">${sum}</span></div>
    ${st !== 'open' && !bot ? `<button type="button" class="primary next-big" data-act="next">${nextLabel(g, t)}</button>` : ''}`;
  $('#board2').innerHTML = middle(g);
  renderKeypad();
  $('#undoBtn').disabled = !ui.undo.length;
  scheduleBot();
}

// ---- TV-Ansicht ------------------------------------------------------------
// Großer Spielstand für den Fernseher (Bildschirmsynchronisierung per AirPlay) oder zum Ablesen vom Abwurf
const turnEl = () => (S.setup.tv ? $('#board2 .tv-turn') : $('#active'));

function toggleTv() {
  S.setup.tv = !S.setup.tv;
  save(); renderGame(); app.layoutCam?.();
  if (S.setup.tv && !S.setup.tvHint) { S.setup.tvHint = true; save(); tvHelp(); }
  else toast(S.setup.tv ? 'TV-Ansicht an' : 'TV-Ansicht aus');
}

function tvHelp() {
  dialog(`<h2>TV-Ansicht</h2>
    <p>Der Spielstand wird groß angezeigt, gut lesbar für alle im Raum. Am besten das Handy quer halten.</p>
    <h3 class="dlg-sub">So kommt das Bild auf den Fernseher</h3>
    <ol class="steps">
      <li>Kontrollzentrum öffnen (oben rechts nach unten wischen).</li>
      <li>„Bildschirmsynchronisierung“ tippen.</li>
      <li>Apple TV oder Fernseher auswählen.</li>
    </ol>
    <p class="fine">Das klappt mit Apple TV und vielen neueren Fernsehern mit AirPlay. Ohne AirPlay geht es mit einem Adapter von USB-C bzw. Lightning auf HDMI. Mit Kamera-Erkennung kannst du die Tastatur mit dem Tastatur-Symbol ausblenden. Hat die Kamera einen Dart verpasst, tippst du auf das leere Feld und gibst ihn ein. Das Symbol oben schaltet zurück.</p>
    <div class="btns one"><button class="primary" data-do="ok">Verstanden</button></div>`);
}

function stageLine(g) {
  const m = g.cfg.mode;
  if (m === 'co') return `Checkout ${Math.min(g.co.n + 1, G.CO_ROUNDS)} / ${G.CO_ROUNDS}`;
  if (m === 'shanghai') return `Runde ${g.round}${g.round <= G.SHANGHAI_ROUNDS ? ` / ${G.SHANGHAI_ROUNDS}` : ''} · Ziel ${g.round}`;
  if (m === 'killer') return `${g.players.filter(p => !p.out).length} von ${g.players.length} im Spiel`;
  return 'Spieler';
}

function lastTxt(g, i) {
  const l = g.log.find(x => x.p === i && x.leg === g.leg);
  return l ? (l.status === 'bust' ? 'Bust' : l.total) : '–';
}

// Tabelle: eine Zeile je Spieler, die große Zahl in der Mitte
function tvTable(g) {
  const m = g.cfg.mode, pre = [], post = [];
  if (g.cfg.sets > 1) pre.push(['Sets', q => q.sets]);
  if (g.cfg.legs > 1 || g.cfg.sets > 1) pre.push(['Legs', q => q.legs]);
  let big;
  if (m === 'co') { big = ['Rest', q => q.score]; post.push(['Geschafft', () => `${g.co.hits} / ${G.CO_ROUNDS}`]); }
  else if (G.isX01(g)) { big = ['Rest', q => q.score]; post.push(['Ø', q => fmt(G.average(q.st, g), 1)], ['Zuletzt', (q, i) => lastTxt(g, i), 0, 'opt']); }
  else if (m === 'killer') { big = ['Zahl', q => `D${q.num}`]; post.push(['Leben', q => hearts(q.lives), 1], ['', q => (q.out ? 'raus' : q.killer ? '<span class="tag">KILLER</span>' : ''), 1]); }
  else if (m === 'shanghai') { big = ['Punkte', q => q.points]; post.push(['Zuletzt', (q, i) => lastTxt(g, i), 0, 'opt']); }
  else if (m === 'atc') { big = ['Ziel', q => (G.ATC[q.target] === 25 ? 'Bull' : G.ATC[q.target] ?? '✓')]; post.push(['Darts', q => q.st.darts + g.turn.used]); }
  else big = ['Punkte', q => q.points];
  const cell = ([, f, html, opt], q, i, cls) => `<td class="${cls}${opt ? ' opt' : ''}">${html ? f(q, i) : esc(f(q, i))}</td>`;
  const head = `<tr><th class="mk"></th><th class="nm">${esc(stageLine(g))}</th>${pre.map(c => `<th>${c[0]}</th>`).join('')}<th class="big">${big[0]}</th>${post.map(c => `<th${c[3] ? ' class="opt"' : ''}>${c[0]}</th>`).join('')}</tr>`;
  const rows = g.players.map((q, i) => {
    const cur = i === g.cur, bot = q.members.length === 1 && q.members[0].bot;
    const who = q.members.length > 1 ? `<small>wirft: ${esc(q.members[q.mi].name)}</small>` : '';
    return `<tr class="${cur ? 'cur' : ''}${q.out ? ' out' : ''}" style="--pc:${sideColor(g, i)}"><td class="mk"></td>
      <td class="nm"><span><em>${esc(q.name)}</em>${bot ? ICON.bot : ''}</span>${who}</td>${pre.map(c => cell(c, q, i, 'num')).join('')}
      <td class="big"${cur ? ' data-big' : ''}>${esc(big[1](q, i))}</td>${post.map(c => cell(c, q, i, 'sm')).join('')}</tr>`;
  }).join('');
  return `<table class="tv-tab">${head}${rows}</table>`;
}

function tvView(g, dartsHtml, sum) {
  const m = g.cfg.mode, t = g.turn, p = g.players[g.cur], th = G.thrower(g), st = t.status, bot = G.curBot(g);
  const body = G.isCricket(g)
    ? `<div class="tv-body cric-wrap">${middle(g)}</div>`
    : `<div class="tv-body" style="--n:${g.players.length}">${tvTable(g)}</div>${m === 'atc' || m === 'co' ? `<div class="tv-strip">${middle(g)}</div>` : ''}`;
  const msg = statusMsg(g, p, t), keys = !document.body.classList.contains('tv-nokeys');
  const sub = bot && st === 'open' ? 'Computer wirft …' : msg || (p.members.length > 1 ? `Team ${esc(p.name)}` : 'ist dran');
  const cls = ['tv-turn', st === 'won' ? 'won' : st === 'bust' ? 'bust' : '', performance.now() < (ui.enter || 0) ? 'enter' : ''].join(' ');
  const turn = `<div class="${cls}" style="--pc:${sideColor(g, g.cur)}">
    <div class="tv-who"><b>${esc(th.name)}</b><div class="tv-msg">${sub}</div></div>
    <div class="darts">${dartsHtml}<span class="sum" aria-label="Summe">${sum}</span></div>
    <button type="button" class="icon tv-kbd" data-tvkeys aria-pressed="${keys}" aria-label="Tastatur ${keys ? 'ausblenden' : 'einblenden'}"><svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/></svg></button>
    ${st !== 'open' && !bot && !keys ? `<button type="button" class="primary next-big" data-act="next">${nextLabel(g, t)}</button>` : ''}
  </div>`;
  return `<div class="tv">${body}${turn}</div>`;
}

function nameOf(g, i) {
  const p = g.players[i];
  const bot = p.members.length === 1 && p.members[0].bot;
  return `${esc(p.name)}${bot ? ICON.bot : ''}`;
}

// Mittlerer Bereich je Spielmodus
function middle(g) {
  const m = g.cfg.mode;
  if (G.isCricket(g)) {
    const head = `<tr><th scope="col"></th>${g.players.map((q, i) => `<th scope="col" class="${i === g.cur ? 'cur' : ''}" style="--pc:${sideColor(g, i)}">${nameOf(g, i)}<small>${q.points}</small></th>`).join('')}</tr>`;
    const rows = G.CRICKET.map(n => {
      const dead = g.players.every(q => q.marks[n] >= 3);
      return `<tr class="${dead ? 'dead' : ''}"><td class="lbl">${n === 25 ? 'Bull' : n}</td>${g.players.map((q, i) => `<td class="${i === g.cur ? 'cur' : ''}">${MARK[Math.min(3, q.marks[n])]}</td>`).join('')}</tr>`;
    }).join('');
    const foot = `<tr><td class="lbl">${g.cfg.legs > 1 || g.cfg.sets > 1 ? 'Legs' : 'MPR'}</td>${g.players.map((q, i) => `<td class="${i === g.cur ? 'cur' : ''}">${g.cfg.legs > 1 || g.cfg.sets > 1 ? `${g.cfg.sets > 1 ? q.sets + ' · ' : ''}${q.legs}` : fmt(G.average(q.st, g), 2)}</td>`).join('')}</tr>`;
    return `<table class="cric">${head}${rows}${foot}</table>`;
  }
  if (m === 'atc') {
    const p = g.players[0];
    return `<div class="atc">${G.ATC.map((n, i) => `<span class="${i < p.target ? 'done' : i === p.target ? 'now' : ''}">${n === 25 ? 'B' : n}</span>`).join('')}</div>`;
  }
  if (m === 'co') {
    const done = g.log.filter(l => l.status !== 'open').slice().reverse();
    return `<div class="co-list">${Array.from({ length: G.CO_ROUNDS }, (_, i) => {
      const l = done[i];
      if (!l) return `<span class="${i === g.co.n ? 'now' : ''}">${i === g.co.n ? g.players[0].score : '·'}</span>`;
      return `<span class="${l.status === 'won' ? 'ok' : 'no'}">${l.rest + l.total}${l.status === 'won' ? ' ✓' : ''}</span>`;
    }).join('')}</div>`;
  }
  return `<ul class="sides">${g.players.map((q, i) => {
    let main, sub;
    if (m === 'killer') {
      main = `D${q.num}`;
      sub = `${hearts(q.lives)}${q.killer && !q.out ? '<span class="tag">KILLER</span>' : ''}`;
    } else if (m === 'shanghai') {
      main = q.points;
      const last = g.log.find(l => l.p === i && l.leg === g.leg);
      sub = last ? `zuletzt ${last.total}` : '';
    } else {
      main = q.score;
      const last = g.log.find(l => l.p === i && l.leg === g.leg);
      sub = `${avgTxt(q.st, g)}${last ? ` · zuletzt ${last.status === 'bust' ? 'Bust' : last.total}` : ''}`;
    }
    const next = q.members.length > 1 ? `<span class="who">wirft: ${esc(q.members[q.mi].name)}</span>` : '';
    return `<li class="${i === g.cur ? 'cur' : ''} ${q.out ? 'out' : ''}" style="--pc:${sideColor(g, i)}">
      <div class="nm"><span>${nameOf(g, i)}</span>${legDots(q, g)}</div><b class="sc">${esc(main)}</b>
      <div class="st">${g.cfg.sets > 1 ? `Sets ${q.sets} · ` : ''}${sub}${next}</div></li>`;
  }).join('')}</ul>`;
}

function renderKeypad() {
  const k = $('#keypad'), g = S.game;
  k.classList.toggle('d2', ui.mod === 2);
  k.classList.toggle('t3', ui.mod === 3);
  k.classList.toggle('cri', !!g && G.isCricket(g));
  for (const b of $$('[data-mod]')) b.setAttribute('aria-pressed', String(+b.dataset.mod === ui.mod));
  const bot = G.curBot(g);
  const open = g && !g.over && !bot && (g.turn.status === 'open' || ui.edit >= 0);
  for (const b of $$('#nums button, .mods button')) b.disabled = !open;
  for (const b of $$('.acts button')) b.disabled = bot || !g || g.over;
}

function showLog() {
  const g = S.game;
  if (!g) return;
  const x01 = G.isX01(g), m = g.cfg.mode;
  const rows = g.log.map(l => {
    const right = x01 ? (l.status === 'bust' ? 'Bust' : `${l.total} → ${l.rest}`)
      : G.isCricket(g) ? `${l.total} M · ${l.rest} P`
        : m === 'killer' ? (l.total ? `−${l.total} Leben` : '–')
          : m === 'atc' ? `+${l.total}` : `${l.total} → ${l.rest}`;
    const cls = l.status === 'bust' ? 'b' : l.status === 'won' ? 'w' : '';
    return `<li><span>${esc(l.who || g.players[l.p].name)} <span class="d">${l.darts.map(esc).join(' ')}</span></span><span class="${cls}">${right}</span></li>`;
  }).join('') || '<li class="fine">Noch keine Aufnahmen</li>';
  dialog(`<div class="sheet-head"><h2>Verlauf</h2><button class="ghost small" data-do="close">Schließen</button></div><ol class="loglist">${rows}</ol>`, {}, 'sheet');
}

// ---- Computer-Gegner --------------------------------------------------------
export function stopBot() { clearTimeout(ui.botT); ui.botT = 0; }

export function scheduleBot() {
  stopBot();
  const g = S.game;
  if (S.view !== 'game' || !G.curBot(g) || !$('#dlg').hidden) return;
  const st = g.turn.status;
  const wait = st === 'open' ? (g.turn.darts.length ? 1000 : 1400) : st === 'won' ? 2600 : 1800;
  ui.botT = setTimeout(botStep, wait);
}

function botStep() {
  ui.botT = 0;
  const g = S.game;
  if (S.view !== 'game' || !G.curBot(g)) return;
  if (g.turn.status !== 'open') { nextTurn(false); return; }
  if (!g.turn.darts.length) ui.botHits = [];
  const r = Bot.throwDart(g);
  ui.botHits.push({ x: r.x, y: r.y });
  act(() => G.addDart(g, { n: r.d.n, m: r.d.m }), 'bot');
}

// ---- Kamera ----------------------------------------------------------------
function onCamDart(h) {
  const g = S.game;
  if (!g || S.view !== 'game' || g.over) return;
  if (G.curBot(g)) { toast('Der Computer ist dran'); return; }
  if (g.turn.status !== 'open') { toast('Aufnahme ist voll – bitte Darts ziehen'); return; }
  ui.edit = -1;
  act(() => G.addDart(g, { n: h.s.n, m: h.s.m, cam: 1 }), 'cam');
}

// Ein Dart steckt nicht mehr, ohne dass jemand am Board war
function onCamFell(e) {
  const g = S.game;
  if (!g || S.view !== 'game' || g.over || G.curBot(g) || !g.turn.darts.length) return;
  if (e.empty && g.turn.status !== 'open') { nextTurn(true); return; }   // Darts vorsichtig gezogen
  toast('Dart herausgefallen? Dann den Dart oben antippen und 0 eingeben');
}

function onCamBig() {
  const g = S.game;
  if (!g || S.view !== 'game' || g.over || G.curBot(g)) return;
  if (g.turn.status === 'open' && !g.turn.darts.length) return;
  nextTurn(true);
}

// ---- Ergebnis --------------------------------------------------------------
function finishGame() {
  if (S.game && record(S, S.game)) saveHistory();
}

// quiet: beim Neuladen ohne Ansage und Effekte
export function showResult(quiet = false) {
  const g = S.game, M = G.MODES[g.cfg.mode];
  stopBot();
  if (M.train) { trainResult(g, quiet); return; }
  const w = g.players[g.winner], m = g.cfg.mode, x01 = G.isX01(g), cri = G.isCricket(g);
  const sets = g.cfg.sets > 1;
  const cols = x01 ? ['Ø', 'Darts', '180', 'Finish', 'Check']
    : cri ? ['MPR', 'Darts', 'Punkte'] : m === 'killer' ? ['Leben', 'Darts'] : ['Punkte', 'Darts'];
  const cell = (q) => {
    const s = q.st;
    if (x01) return [fmt(G.average(s, g), 1), s.darts, s.n180 || 0, s.finish || '–', s.coA ? `${Math.round(s.coH / s.coA * 100)} %` : '–'];
    if (cri) return [fmt(G.average(s, g), 2), s.darts, q.points];
    if (m === 'killer') return [q.lives, s.darts];
    return [q.points, s.darts];
  };
  const legCol = g.cfg.legs > 1 || sets;
  const head = `<tr><th>Spieler</th>${legCol ? `<th>${sets ? 'Sets' : 'Legs'}</th>` : ''}${cols.map(c => `<th>${c}</th>`).join('')}</tr>`;
  const rows = g.players.map((q, i) => `<tr class="${i === g.winner ? 'win' : ''}"><td>${esc(q.name)}</td>${legCol ? `<td>${sets ? q.sets : q.legs}</td>` : ''}${cell(q).map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('');
  const sub = `${G.modeName(m)}${x01 ? ' · ' + G.OUT[g.cfg.out].name : ''}${g.tour && S.tour ? ' · ' + T.matchName(S.tour, g.tour) : ''}`;
  // Nach dem Neuladen gibt es nichts mehr zurückzunehmen
  const canUndo = ui.undo.length > 0;
  const btns = g.tour && S.tour
    ? `<div class="btns${canUndo ? '' : ' one'}">${canUndo ? '<button class="ghost" data-do="undo">Letzten Wurf zurück</button>' : ''}<button class="primary" data-do="tour">Zum Turnier</button></div>`
    : `<div class="btns"><button class="ghost" data-do="home">Startmenü</button><button class="primary" data-do="again">Revanche</button></div>
       ${canUndo ? '<button class="ghost wide" data-do="undo" style="margin-top:8px">Letzten Wurf zurücknehmen</button>' : ''}`;
  dialog(`<div class="res-head">${ICON.trophy}<div><h2>${esc(w.name)} gewinnt!</h2><p class="fine">${esc(sub)}</p></div></div>
    <div class="scroll"><table class="stats">${head}${rows}</table></div>${btns}`,
  {
    home: () => { finishGame(); S.game = null; app.show('home'); },
    again: () => { finishGame(); startGame({ ...g.cfg, players: G.rotate(g.cfg) }); },
    tour: () => { finishGame(); app.recordTourResult(); },
    undo: doUndo
  });
}

function trainResult(g, quiet) {
  const p = g.players[0].members[0], m = g.cfg.mode;
  const best = p.pid ? trainBest(S, p.pid, m, g.cfg.out) : null;
  let big, txt, rec;
  if (m === 'atc') {
    big = `${p.st.darts} Darts`; txt = 'für 1 bis 20 und Bull';
    rec = best == null || p.st.darts < best;
  } else {
    big = `${g.co.hits} von ${G.CO_ROUNDS}`; txt = 'Checkouts geschafft';
    rec = best == null || g.co.hits > best;
  }
  if (!quiet) {
    C.callTrain(rec && best != null);
    if (rec && best != null) { confetti(true); sound.win(); }
  }
  dialog(`<div class="res-head">${ICON.target}<div><h2>${esc(big)}</h2><p class="fine">${esc(txt)} · ${esc(p.name)}</p></div></div>
    <p class="train-best">${best == null ? 'Dein erster Wert in diesem Training.' : rec ? `Neuer Bestwert! Bisher: ${best}` : `Bestwert: ${best}${m === 'atc' ? ' Darts' : ''}`}</p>
    <div class="btns"><button class="ghost" data-do="home">Startmenü</button><button class="primary" data-do="again">Nochmal</button></div>
    ${ui.undo.length ? '<button class="ghost wide" data-do="undo" style="margin-top:8px">Letzten Wurf zurücknehmen</button>' : ''}`,
  {
    home: () => { finishGame(); S.game = null; app.show('home'); },
    again: () => { finishGame(); startGame({ ...g.cfg }); },
    undo: doUndo
  });
}
