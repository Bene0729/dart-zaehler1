// Tops (Dart-Zähler): Navigation, Startmenü, Spiel einrichten und Start der App
import { $, $$, esc, clamp, S, ui, app, save, saveHistory, toast, ask, askName, keepAwake, ICON, profile, snapshot, KEY, HKEY, MAX_PLAYERS, APP_VERSION } from './core.js?v=7';
import { unlock } from './fx.js?v=7';
import { LOGO_MARK } from './logo.js?v=7';
import { boardSVG } from './board.js?v=7';
import * as G from './game.js?v=7';
import * as Bot from './bot.js?v=7';
import * as T from './tour.js?v=7';
import { newProfile, initials, trainBest, record } from './stats.js?v=7';
import { initCam, camOn, camReady } from './cam.js?v=7';
import { initGame } from './play.js?v=7';
import { initTour } from './tourui.js?v=7';
import { initStats, renderStats, initSettings, renderSettings } from './statsui.js?v=7';

const VIEWS = ['home', 'setup', 'game', 'tour', 'stats', 'settings'];
const TABS = ['home', 'stats', 'settings'];
const KIND_TITLE = { game: 'Neues Spiel', bot: 'Gegen den Computer', tour: 'Neues Turnier', train: 'Training' };
const KIND_MODES = {
  game: ['501', '301', 'cricket', 'cut', 'killer', 'shanghai'],
  bot: ['501', '301', 'cricket', 'cut', 'killer', 'shanghai'],
  tour: ['501', '301', 'cricket', 'cut', 'shanghai']
};
const TRAIN_MODES = ['atc', 'co'];
const MAX_LEGS = 9, MAX_SETS = 7;

// ---- Navigation -------------------------------------------------------------
const RENDER = {
  home: renderHome, setup: renderSetup, stats: renderStats, settings: renderSettings,
  game: () => app.renderGame(), tour: () => app.renderTour()
};

function show(v) {
  if (v === 'game' && !S.game) v = 'home';
  if (v === 'tour' && !S.tour) v = 'home';
  if (!VIEWS.includes(v)) v = 'home';
  const changed = S.view !== v || $('#' + v).hidden;
  S.view = v;
  for (const x of VIEWS) $('#' + x).hidden = x !== v;
  // sanfter Wechsel zwischen den Seiten
  if (changed) { const el = $('#' + v); el.classList.remove('view-in'); void el.offsetWidth; el.classList.add('view-in'); }
  const tab = TABS.includes(v);
  $('#tabs').hidden = !tab;
  document.body.classList.toggle('has-tabs', tab);
  document.body.classList.toggle('v-game', v === 'game');
  for (const b of $$('#tabs [data-tab]')) b.setAttribute('aria-current', b.dataset.tab === v ? 'page' : 'false');
  $('#backBtn').hidden = tab;
  $('#undoBtn').hidden = $('#logBtn').hidden = $('#tvBtn').hidden = v !== 'game';
  if (v !== 'game') { app.stopBot?.(); document.body.classList.remove('tv', 'tv-nokeys'); }
  $('#dlg').hidden = true;
  window.scrollTo(0, 0);
  RENDER[v]();
  updateTitle();
  app.layoutCam?.();
  keepAwake(v === 'game' || camOn());
  save();
}

function updateTitle() {
  const v = S.view, g = S.game;
  if (v === 'home') { $('#title').innerHTML = `<span class="brand">${LOGO_MARK}<b>Tops</b></span>`; return; }
  let t = 'Tops';
  if (v === 'setup') t = KIND_TITLE[S.setup.kind] || t;
  else if (v === 'tour') t = 'Turnier';
  else if (v === 'stats') t = 'Statistik';
  else if (v === 'settings') t = 'Einstellungen';
  else if (v === 'game' && g) {
    const parts = [G.modeName(g.cfg.mode)];
    if (g.tour && S.tour) parts.unshift(T.matchName(S.tour, g.tour));
    else if (G.isX01(g) && (g.cfg.out !== 'double' || (g.cfg.legs < 2 && g.cfg.sets < 2))) parts.push(G.OUT[g.cfg.out].name);
    if (g.cfg.sets > 1) parts.push(`Set ${g.set} · Leg ${G.legNo(g)}`);
    else if (g.cfg.legs > 1) parts.push(`Leg ${g.leg}`);
    t = parts.join(' · ');
    if (S.setup.tv) { $('#title').innerHTML = `<span class="brand">${LOGO_MARK}<b>${esc(t)}</b></span>`; return; }
  }
  $('#title').textContent = t;
}

// ---- Spielerlisten ----------------------------------------------------------
const okEntry = e => !!e && (e.bot ? e.bot >= 1 && e.bot <= Bot.MAX_LEVEL : !!profile(e.pid));
const listKey = kind => (kind === 'tour' ? 'tLineup' : 'lineup');
const maxOf = kind => (kind === 'tour' ? T.MAX_TOUR : MAX_PLAYERS);

function lineup(kind = S.setup.kind) {
  const k = listKey(kind);
  S.setup[k] = (S.setup[k] || []).filter(okEntry).slice(0, maxOf(kind));
  return S.setup[k];
}

function entryName(list, i) {
  const e = list[i];
  if (!e.bot) return profile(e.pid).name;
  const n = list.filter(x => x.bot).length, k = list.slice(0, i).filter(x => x.bot).length;
  return n > 1 ? `Computer ${k + 1}` : 'Computer';
}

const playersOf = list => list.filter(okEntry).map((e, i, l) => (e.bot ? { name: entryName(l, i), bot: e.bot } : { name: profile(e.pid).name, bot: 0, pid: e.pid }));

export const botName = l => `Computer (${Bot.LEVELS[l]?.name || l})`;

// Alle Verweise auf gelöschte Spieler entfernen
export function cleanRefs() {
  lineup('game'); lineup('tour');
  if (!profile(S.setup.me)) S.setup.me = S.profiles[0]?.id || null;
  if (S.setup.last && !S.setup.last.lineup?.some(e => !e.bot && okEntry(e))) S.setup.last = null;
  if (!profile(S.statsPid)) S.statsPid = null;
}

// ---- Startmenü --------------------------------------------------------------
function cfgText(c) {
  const parts = [G.modeName(c.mode)];
  if (G.MODES[c.mode]?.x01) parts.push(G.OUT[c.out]?.name || '');
  if (c.teams) parts.push('Teams');
  if (c.sets > 1) parts.push(`${c.sets} Sets`);
  else if (c.legs > 1 && !G.MODES[c.mode]?.train) parts.push(`${c.legs} Legs`);
  return parts.join(' · ');
}

function initHome() {
  $('#home').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.kind) openSetup(b.dataset.kind);
    else if (b.dataset.go === 'game') { show('game'); if (S.game?.over) app.showResult(true); }
    else if (b.dataset.go === 'reload') location.reload();
    else if (b.dataset.go === 'tour') show('tour');
    else if (b.dataset.go === 'last') launch(S.setup.last);
    else if (b.dataset.go === 'drop') {
      ask('Spiel beenden?', 'Das laufende Spiel wird verworfen und zählt nicht für die Statistik.', 'Beenden', () => {
        S.game = null; ui.undo = []; save(); renderHome();
      });
    } else if (b.dataset.go === 'cam') camAction();
  });
}

export function camAction() {
  if (!camReady()) app.openCamSetup(0);
  else if (camOn()) app.openCamSetup();
  else app.startCam().then(ok => { if (ok) toast('Kamera läuft'); });
}

export const camBtnText = () => (!camReady() ? 'Einrichten' : camOn() ? 'Einstellen' : 'Starten');

function renderHome() {
  const g = S.game, t = S.tour, cards = [];
  if (g) {
    const sc = G.isX01(g) && g.cfg.mode !== 'co';
    const line = g.players.map(p => `${esc(p.name)}${sc ? ` <b>${p.score}</b>` : ''}`).join(' · ');
    const lbl = g.over ? 'Spiel beendet' : g.tour ? 'Turnierspiel läuft' : 'Laufendes Spiel';
    cards.push(`<div class="rcard live"><div class="rc-txt"><small>${lbl}</small><b>${esc(cfgText(g.cfg))}</b><span>${line}</span></div>
      <div class="rc-btns">${g.over || g.tour ? '' : `<button type="button" class="ghost small" data-go="drop">Beenden</button>`}<button type="button" class="primary" data-go="game">${g.over ? 'Ergebnis' : 'Weiter'}</button></div></div>`);
  }
  if (t) {
    const nx = T.readyMatches(t)[0], m = nx && T.getMatch(t, nx);
    const line = t.done ? `Sieger: ${esc(t.players[T.podium(t)[0][0]].name)}`
      : m ? `Als Nächstes: ${esc(t.players[m.a].name)} gegen ${esc(t.players[m.b].name)}` : '';
    cards.push(`<div class="rcard"><div class="rc-txt"><small>${t.done ? 'Turnier beendet' : 'Turnier läuft'}</small><b>${esc(T.FORMATS[t.type].name)} · ${esc(G.modeName(t.cfg.mode))}</b><span>${line}</span></div>
      <div class="rc-btns"><button type="button" class="primary" data-go="tour">Öffnen</button></div></div>`);
  }
  if (ui.update) {
    cards.unshift(`<div class="rcard upd"><div class="rc-txt"><small>Update</small><b>Neue Version verfügbar</b><span>Alle Daten bleiben erhalten.</span></div>
      <div class="rc-btns"><button type="button" class="primary" data-go="reload">Neu laden</button></div></div>`);
  }
  const l = S.setup.last;
  if (l && !(g && !g.over)) {
    const names = playersOf(l.lineup || []).map(p => esc(p.name)).join(', ');
    cards.push(`<div class="rcard again"><div class="rc-txt"><small>Nochmal wie zuletzt</small><b>${esc(cfgText(l))}</b><span>${names}</span></div>
      <div class="rc-btns"><button type="button" class="primary" data-go="last">Los</button></div></div>`);
  }
  const tile = (kind, icon, title, sub) => `<button type="button" class="tile" data-kind="${kind}">${icon}<b>${title}</b><small>${sub}</small></button>`;
  $('#home').innerHTML = `
    <div class="home-hero"><div><h1>Game on!</h1><p>Die Kamera sieht, wo deine Darts stecken, und rechnet mit.</p></div><div class="hero-board">${boardSVG({ numbers: false })}</div></div>
    ${cards.length ? `<div class="rcards">${cards.join('')}</div>` : ''}
    <div class="tiles">
      ${tile('game', ICON.people, 'Spiel', 'Bis 6 Spieler, auch Teams')}
      ${tile('bot', ICON.robot, 'Gegen Computer', '5 Stärken zum Üben')}
      ${tile('tour', ICON.bracket, 'Turnier', 'K.-o., Gruppen oder Liga')}
      ${tile('train', ICON.target, 'Training', 'Around the Clock, Checkout')}
    </div>
    <div class="camcard"><div><b>Kamera-Erkennung</b><p class="fine">${camReady() ? (camOn() ? 'Kamera läuft.' : 'Eingerichtet. Startet über das Kamera-Symbol oben.') : 'Noch nicht eingerichtet. Ohne Kamera tippst du die Punkte ein.'}</p></div>
      <button type="button" class="ghost" data-go="cam">${camBtnText()}</button></div>`;
}

// ---- Spiel einrichten -------------------------------------------------------
export function openSetup(kind) {
  S.setup.kind = KIND_TITLE[kind] ? kind : 'game';
  const s = S.setup;
  if (kind === 'tour' && !KIND_MODES.tour.includes(s.mode)) s.mode = '501';
  if (!s.me || !profile(s.me)) s.me = S.profiles[0]?.id || null;
  show('setup');
}

function initSetup() {
  const el = $('#setup');
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const s = S.setup, d = b.dataset, list = lineup();
    if (d.mode) { if (s.kind === 'train') s.train = d.mode; else s.mode = d.mode; }
    else if (d.out) s.out = d.out;
    else if (d.fmt) s.tFormat = d.fmt;
    else if (d.lvl) s.botLevel = +d.lvl;
    else if (d.first) s.botFirst = d.first;
    else if (d.me) s.me = d.me;
    else if (d.step) {
      const k = d.step, max = k === 'legs' ? MAX_LEGS : MAX_SETS;
      s[k] = clamp((s[k] || 1) + +d.d, 1, max);
    } else if (d.add) { if (list.length < maxOf(s.kind)) list.push({ pid: d.add }); }
    else if (d.up != null) { const i = +d.up; if (i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]]; }
    else if (d.rm != null) list.splice(+d.rm, 1);
    else if (d.act === 'addbot') { if (list.length < maxOf(s.kind)) list.push({ bot: s.botLevel || 3 }); }
    else if (d.act === 'shuffle') {
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      toast('Reihenfolge gemischt');
    } else if (d.act === 'newp') {
      askName('Neuer Spieler', '', 'Anlegen', name => {
        const p = addProfile(name);
        if (s.kind === 'bot' || s.kind === 'train') s.me = p.id;
        else if (!list.some(x => x.pid === p.id) && list.length < maxOf(s.kind)) list.push({ pid: p.id });
        save(); renderSetup();
      });
      return;
    } else if (d.act === 'start') { startFromSetup(); return; }
    else return;
    save(); renderSetup();
  });
  el.addEventListener('change', e => {
    const t = e.target, s = S.setup;
    if (t.dataset.botlvl != null) { const l = lineup(); l[+t.dataset.botlvl].bot = +t.value; s.botLevel = +t.value; }
    else if (t.dataset.opt) s[t.dataset.opt] = t.checked;
    else return;
    save(); renderSetup();
  });
}

function addProfile(name) {
  const same = S.profiles.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (same) { toast(`${same.name} gibt es schon`); return same; }
  return newProfile(S, name);
}

const segBtns = (items, cur, attr) => `<div class="seg">${items.map(([v, l]) => `<button type="button" data-${attr}="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
const card = (title, body, extra = '') => `<section class="card"${extra}>${title ? `<h3>${title}</h3>` : ''}${body}</section>`;

function modeCard(kind) {
  const s = S.setup, modes = kind === 'train' ? TRAIN_MODES : KIND_MODES[kind];
  const cur = kind === 'train' ? s.train : s.mode;
  return card(kind === 'train' ? 'Training' : 'Spielart', `<div class="modes${kind === 'train' ? ' two' : ''}">${modes.map(m => `<button type="button" data-mode="${m}" aria-pressed="${m === cur}">${esc(G.modeName(m))}</button>`).join('')}</div>
    <p class="fine">${esc(G.MODES[cur].hint)}</p>`);
}

function outCard(mode) {
  if (!G.MODES[mode]?.x01) return '';
  const s = S.setup;
  return card('Checkout', segBtns(Object.entries(G.OUT).map(([k, o]) => [k, o.name]), s.out, 'out') + `<p class="fine">${esc(G.OUT[s.out].hint)}</p>`);
}

function lengthCard(mode) {
  const s = S.setup, M = G.MODES[mode], sets = M.sets ? s.sets : 1;
  const step = (k, label, v) => `<div class="stp"><span>${label}</span><div class="stepper">
    <button type="button" class="ghost" data-step="${k}" data-d="-1" aria-label="${label}: weniger" ${v <= 1 ? 'disabled' : ''}>−</button><output>${v}</output>
    <button type="button" class="ghost" data-step="${k}" data-d="1" aria-label="${label}: mehr" ${v >= (k === 'legs' ? MAX_LEGS : MAX_SETS) ? 'disabled' : ''}>+</button></div></div>`;
  const txt = sets > 1 ? `Wer zuerst ${sets} Sets gewinnt. Ein Set gewinnt, wer zuerst ${s.legs} ${s.legs === 1 ? 'Leg' : 'Legs'} holt.`
    : s.legs > 1 ? `Wer zuerst ${s.legs} Legs gewinnt (First to ${s.legs}).` : 'Ein Leg entscheidet.';
  return card('Länge', `<div class="stps">${step('legs', sets > 1 ? 'Legs pro Set' : 'Legs zum Sieg', s.legs)}${M.sets ? step('sets', 'Sets zum Sieg', sets) : ''}</div><p class="fine">${txt}</p>`);
}

function avatar(e, list, i) {
  if (e.bot) return `<span class="av bot">${ICON.bot}</span>`;
  const p = profile(e.pid);
  return `<span class="av" style="background:${p.color}">${esc(initials(p.name))}</span>`;
}

function lineupCard(kind) {
  const s = S.setup, list = lineup(kind), max = maxOf(kind), M = G.MODES[s.mode];
  const teams = kind === 'game' && M.teams && s.teams;
  const items = list.map((e, i) => `<li class="${teams ? (i < 2 ? 't1' : i < 4 ? 't2' : '') : ''}">${avatar(e, list, i)}
    <span class="ln">${esc(entryName(list, i))}${e.bot ? `<select data-botlvl="${i}" aria-label="Stärke ${esc(entryName(list, i))}">${Bot.LEVELS.slice(1).map((l, k) => `<option value="${k + 1}" ${e.bot === k + 1 ? 'selected' : ''}>Stärke: ${esc(l.name)}</option>`).join('')}</select>` : ''}</span>
    <button type="button" class="icon sm" data-up="${i}" aria-label="${esc(entryName(list, i))} nach oben" ${i ? '' : 'disabled'}>${ICON.up}</button>
    <button type="button" class="icon sm" data-rm="${i}" aria-label="${esc(entryName(list, i))} entfernen">${ICON.x}</button></li>`).join('');
  const free = S.profiles.filter(p => !list.some(e => e.pid === p.id));
  const chips = list.length < max ? `<div class="chips">${free.map(p => `<button type="button" class="chip" data-add="${p.id}"><i style="background:${p.color}"></i>${esc(p.name)}</button>`).join('')}
    <button type="button" class="chip new" data-act="newp">${ICON.plus}Neuer Spieler</button>
    <button type="button" class="chip" data-act="addbot">${ICON.bot}Computer</button></div>` : `<p class="fine">Maximal ${max} ${kind === 'tour' ? 'Teilnehmer' : 'Spieler'}.</p>`;
  let extra = '';
  if (kind === 'game' && M.teams) {
    const tm = teams && list.length === 4 ? `Team 1: ${esc(entryName(list, 0))} & ${esc(entryName(list, 1))} · Team 2: ${esc(entryName(list, 2))} & ${esc(entryName(list, 3))}` : 'Genau 4 Spieler: die ersten zwei gegen die letzten zwei, abwechselnd am Board.';
    extra = `<label class="switch"><input type="checkbox" data-opt="teams" ${s.teams ? 'checked' : ''}><span>Teams 2 gegen 2<small class="fine">${tm}</small></span></label>`;
  }
  if (kind === 'tour') extra = `<label class="switch"><input type="checkbox" data-opt="draw" ${s.draw ? 'checked' : ''}><span>Paarungen auslosen<small class="fine">${s.draw ? 'Die App lost Gruppen und Paarungen aus.' : 'Die Reihenfolge der Liste ist die Setzliste.'}</small></span></label>`;
  const title = `${kind === 'tour' ? 'Teilnehmer' : 'Spieler'} <span class="count">${list.length}/${max}</span>`;
  return `<section class="card"><div class="card-head"><h3>${title}</h3>${list.length > 1 ? `<button type="button" class="ghost small" data-act="shuffle">${ICON.shuffle}Mischen</button>` : ''}</div>
    ${list.length ? `<ol class="lineup">${items}</ol>` : `<p class="fine">${S.profiles.length ? 'Tippe unten auf Namen, um sie hinzuzufügen.' : 'Lege die Spieler einmal an, dann merkt sich die App sie und führt ihre Statistik.'}</p>`}
    ${chips}${extra}</section>`;
}

function meCard(title) {
  const s = S.setup;
  return card(title, `<div class="chips">${S.profiles.map(p => `<button type="button" class="chip" data-me="${p.id}" aria-pressed="${p.id === s.me}"><i style="background:${p.color}"></i>${esc(p.name)}</button>`).join('')}
    <button type="button" class="chip new" data-act="newp">${ICON.plus}Neuer Spieler</button></div>`);
}

function renderSetup() {
  const s = S.setup, k = s.kind;
  let html = '';
  if (k === 'tour') {
    const f = T.FORMATS[s.tFormat] ? s.tFormat : (s.tFormat = 'ko');
    html += card('Format', segBtns(Object.entries(T.FORMATS).map(([v, o]) => [v, o.name]), f, 'fmt') + `<p class="fine">${esc(T.FORMATS[f].hint)}</p>`
      + (f !== 'league' ? `<label class="switch"><input type="checkbox" data-opt="third" ${s.third ? 'checked' : ''}><span>Spiel um Platz 3</span></label>` : ''));
  }
  if (k === 'train') {
    if (!TRAIN_MODES.includes(s.train)) s.train = 'atc';
    html += modeCard(k) + outCard(s.train) + meCard('Spieler');
    const best = s.me && trainBest(S, s.me, s.train, s.out);
    if (best != null) html += `<p class="best-line">${ICON.trophy}Bestwert: <b>${s.train === 'atc' ? `${best} Darts` : `${best} von ${G.CO_ROUNDS}`}</b></p>`;
  } else {
    if (!KIND_MODES[k].includes(s.mode)) s.mode = '501';
    html += modeCard(k) + outCard(s.mode) + lengthCard(s.mode);
    if (k === 'bot') {
      html += meCard('Du spielst als');
      html += card('Stärke des Computers', `<div class="levels">${Bot.LEVELS.slice(1).map((l, i) => `<button type="button" data-lvl="${i + 1}" aria-pressed="${s.botLevel === i + 1}"><b>${esc(l.name)}</b><small>Ø ${l.avg}</small></button>`).join('')}</div>
        <p class="fine">Ø ist der ungefähre 3-Dart-Average bei 501.</p>`);
      html += card('Wer beginnt?', segBtns([['me', 'Ich'], ['bot', 'Computer']], s.botFirst, 'first'));
    } else html += lineupCard(k);
  }
  const err = setupError();
  const label = k === 'tour' ? 'Turnier starten' : k === 'train' ? 'Training starten' : 'Spiel starten';
  html += `<div class="start-bar">${err ? `<p class="fine warn">${esc(err)}</p>` : ''}<button type="button" class="primary big" data-act="start" ${err ? 'aria-disabled="true"' : ''}>${label}</button></div>`;
  $('#setup').innerHTML = html;
}

function setupError() {
  const s = S.setup, k = s.kind;
  if (k === 'bot' || k === 'train') return profile(s.me) ? '' : 'Lege zuerst einen Spieler an.';
  const list = lineup(k), M = G.MODES[s.mode];
  if (k === 'tour') {
    const F = T.FORMATS[s.tFormat];
    return list.length < F.min ? `${F.name} braucht mindestens ${F.min} Teilnehmer.` : '';
  }
  if (!list.length) return 'Füge mindestens einen Spieler hinzu.';
  if (M.min && list.length < M.min) return `${M.name} braucht mindestens ${M.min} Spieler.`;
  if (s.teams && M.teams && list.length !== 4) return 'Für Teams braucht es genau 4 Spieler.';
  return '';
}

function startFromSetup() {
  const err = setupError();
  if (err) { toast(err); return; }
  const s = S.setup, k = s.kind, M = G.MODES[s.mode];
  if (k === 'tour') {
    const players = playersOf(lineup('tour'));
    const go = () => {
      if (S.game?.over && record(S, S.game)) saveHistory();
      app.startTour(players, { mode: s.mode, out: s.out, legs: s.legs, sets: M.sets ? s.sets : 1 }, { format: s.tFormat, third: s.third, draw: s.draw });
    };
    if (S.tour && !S.tour.done) ask('Neues Turnier starten?', 'Das laufende Turnier wird beendet.', 'Neues Turnier', go);
    else go();
    return;
  }
  let l;
  if (k === 'train') l = { kind: k, mode: s.train, out: s.out, legs: 1, sets: 1, teams: false, lineup: [{ pid: s.me }] };
  else if (k === 'bot') {
    const me = { pid: s.me }, bot = { bot: s.botLevel || 3 };
    l = { kind: k, mode: s.mode, out: s.out, legs: s.legs, sets: M.sets ? s.sets : 1, teams: false, lineup: s.botFirst === 'bot' ? [bot, me] : [me, bot] };
  } else l = { kind: k, mode: s.mode, out: s.out, legs: s.legs, sets: M.sets ? s.sets : 1, teams: !!(M.teams && s.teams), lineup: lineup('game').map(e => ({ ...e })) };
  launch(l);
}

function launch(l) {
  if (!l) return;
  const list = (l.lineup || []).filter(okEntry);
  const M = G.MODES[l.mode];
  if (!M || !list.length || (M.min && list.length < M.min) || (l.teams && list.length !== 4)) {
    toast('Ein Spieler fehlt – bitte neu einrichten');
    openSetup(l.kind || 'game');
    return;
  }
  const cfg = { mode: l.mode, out: l.out, legs: l.legs, sets: l.sets, teams: l.teams, players: playersOf(list) };
  const go = () => {
    if (S.game?.over && record(S, S.game)) saveHistory();
    S.setup.last = { ...l, lineup: list };
    app.startGame(cfg);
  };
  if (S.game && !S.game.over) ask('Neues Spiel starten?', 'Das laufende Spiel wird beendet und zählt nicht für die Statistik.', 'Neues Spiel', go);
  else go();
}

// ---- Daten laden und von älteren Versionen übernehmen -----------------------
const DEFAULT_NAME = /^Spieler \d+$/;

function migrate(d) {
  const s = S.setup, ds = d.setup || {};
  for (const k of ['mode', 'out', 'tFormat', 'botFirst', 'train']) if (typeof ds[k] === 'string') s[k] = ds[k];
  for (const k of ['legs', 'sets', 'botLevel']) if (Number.isFinite(+ds[k]) && ds[k] != null) s[k] = Math.round(+ds[k]);
  for (const k of ['teams', 'third', 'draw', 'voice', 'tv', 'tvKeys', 'tvHint']) if (typeof ds[k] === 'boolean') s[k] = ds[k];
  const da = ds.audio && typeof ds.audio === 'object' ? ds.audio : {}, a = s.audio;
  if (da.lang === 'de' || da.lang === 'en') a.lang = da.lang;
  if (typeof da.voice === 'string') a.voice = da.voice.slice(0, 300);
  if (Number.isFinite(+da.rate) && da.rate != null) a.rate = clamp(+da.rate, 0.7, 1.4);
  if (Number.isFinite(+da.pitch) && da.pitch != null) a.pitch = clamp(+da.pitch, 0.7, 1.3);
  for (const k of ['darts', 'rest', 'way', 'sounds', 'fx']) if (typeof da[k] === 'boolean') a[k] = da[k];
  s.legs = clamp(s.legs, 1, MAX_LEGS); s.sets = clamp(s.sets, 1, MAX_SETS); s.botLevel = clamp(s.botLevel, 1, Bot.MAX_LEVEL);
  if (!G.MODES[s.mode] || G.MODES[s.mode].train) s.mode = '501';
  if (!G.OUT[s.out]) s.out = 'double';
  if (!T.FORMATS[s.tFormat]) s.tFormat = 'ko';
  if (!TRAIN_MODES.includes(s.train)) s.train = 'atc';
  if (s.botFirst !== 'bot') s.botFirst = 'me';
  if (KIND_TITLE[ds.kind]) s.kind = ds.kind;
  if (Array.isArray(d.profiles)) S.profiles = d.profiles.filter(p => p && p.id && p.name);

  if (d.v >= 3) {
    s.lineup = Array.isArray(ds.lineup) ? ds.lineup : [];
    s.tLineup = Array.isArray(ds.tLineup) ? ds.tLineup : [];
    s.me = ds.me || null;
    s.last = ds.last && typeof ds.last === 'object' ? ds.last : null;
    S.game = d.game && d.game.ver === 3 && d.game.turn ? d.game : null;
  } else {
    // Version 2: Spielerlisten mit Namen in Profile umwandeln
    const conv = l => (Array.isArray(l) ? l : []).map(p => {
      const o = typeof p === 'string' ? { name: p, bot: 0 } : { name: String(p?.name ?? ''), bot: +p?.bot || 0 };
      if (o.bot) return { bot: clamp(Math.round(o.bot), 1, Bot.MAX_LEVEL) };
      const name = o.name.trim().slice(0, 16);
      if (!name || DEFAULT_NAME.test(name)) return null;
      const p2 = S.profiles.find(x => x.name.toLowerCase() === name.toLowerCase()) || newProfile(S, name);
      return { pid: p2.id };
    }).filter(Boolean);
    s.lineup = conv(ds.players);
    s.tLineup = conv(ds.tPlayers);
    if (ds.format === 'tour') s.kind = 'tour';
    S.game = null;
  }
  S.tour = T.upgrade(d.tour);
  if (d.cam && typeof d.cam === 'object') Object.assign(S.cam, d.cam);
  S.statsPid = d.statsPid || null;
  S.view = VIEWS.includes(d.view) ? d.view : 'home';
  if (S.view === 'setup' && !(d.v >= 3)) S.view = 'home';
  cleanRefs();
}

function boot(data) {
  let d = data && (data.setup || data.v) ? data : null;
  if (!d) { try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { d = null; } }
  if (d && typeof d === 'object') migrate(d);
  try { const h = JSON.parse(localStorage.getItem(HKEY) || '[]'); S.history = Array.isArray(h) ? h : []; } catch { S.history = []; }
  Object.assign(app, { show, updateTitle, openSetup, renderHome, renderSetup, cleanRefs, camAction, camBtnText, botName });
  app.camChanged = () => { if (S.view === 'home') renderHome(); if (S.view === 'settings') renderSettings(); };
  initCam(); initGame(); initTour(); initHome(); initSetup(); initStats(); initSettings();
  $('#backBtn').onclick = () => show(S.view === 'game' && S.game?.tour && S.tour ? 'tour' : 'home');
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) show(b.dataset.tab); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake(S.view === 'game' || camOn());
  });
  // Audio und Sprache brauchen auf dem iPhone eine erste Berührung
  document.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  show(S.view);
  if (S.view === 'game' && S.game?.over) app.showResult(true);
  // Vom Home-Bildschirm gestartet: Speicher dauerhaft behalten
  if (navigator.standalone) navigator.storage?.persist?.().catch(() => { /* nicht unterstützt */ });
  initOffline();
}

// ---- Offline-Modus -----------------------------------------------------------
// Der Service Worker legt alle Dateien auf dem Handy ab. Gibt es eine neue Version,
// erscheint ein Hinweis zum Neuladen; das laufende Spiel bleibt gespeichert.
function initOffline() {
  const sw = navigator.serviceWorker;
  if (!sw || location.protocol === 'file:' || window.claude?.hot) return;
  const had = !!sw.controller;
  sw.addEventListener('message', e => {
    const m = e.data;
    if (!m || m.type !== 'sw-activated') return;
    if (had && m.version !== APP_VERSION) {
      ui.update = true;
      toast('Neue Version verfügbar', 'Neu laden', () => location.reload());
      if (S.view === 'home') renderHome();
    }
    if (S.view === 'settings') renderSettings();
  });
  sw.register('sw.js').then(reg => {
    let last = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 60000) return;
      last = Date.now();
      reg.update().catch(() => { /* offline */ });
    });
  }).catch(() => { /* nicht verfügbar */ });
}

window.claude?.hot?.snapshot?.(() => snapshot());
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});
