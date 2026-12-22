// Gemeinsamer Zustand, Speichern und kleine Helfer für alle Ansichten
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fmt = (v, d = 1) => (v == null || !isFinite(v) ? '–' : v.toFixed(d).replace('.', ','));

export const KEY = 'dartzaehler.v1';
export const HKEY = 'dartzaehler.hist';
export const MAX_PLAYERS = 6;
export const APP_VERSION = '7';

export const S = {
  setup: {
    kind: 'game', mode: '501', out: 'double', legs: 1, sets: 1, teams: false,
    lineup: [], tLineup: [], tFormat: 'ko', third: true, draw: true,
    me: null, botLevel: 3, botFirst: 'me', train: 'atc', voice: true, last: null, tv: false, tvKeys: true, tvHint: false,
    audio: { lang: 'de', voice: '', rate: 1, pitch: 1, darts: true, rest: true, way: false, sounds: true, fx: true }
  },
  profiles: [],
  history: [],
  game: null,
  tour: null,
  view: 'home',
  statsPid: null,
  cam: { cal: null, aspect: 0, sens: 6, shadow: true, tipLen: 26 }
};

// Flüchtiger Zustand der Oberfläche
export const ui = {
  mod: 1, edit: -1, camMode: 'off', hits: [], botHits: [], botT: 0, drag: -1, dragOff: null,
  stream: null, wake: null, status: null, step: 0, tourTab: null, undo: [], pop: -1, enter: 0, update: false
};

// Funktionen der einzelnen Ansichten, damit sie sich gegenseitig aufrufen können
export const app = {};

export const snapshot = () => ({ v: 4, setup: S.setup, profiles: S.profiles, game: S.game, tour: S.tour, view: S.view, statsPid: S.statsPid, cam: S.cam });
export function save() { try { localStorage.setItem(KEY, JSON.stringify(snapshot())); } catch { /* privat oder voll */ } }
export function saveHistory() { try { localStorage.setItem(HKEY, JSON.stringify(S.history)); } catch { /* voll */ } }

export const profile = pid => S.profiles.find(p => p.id === pid) || null;

// ---- Rückmeldungen ---------------------------------------------------------
let toastT = 0;
export function toast(msg, btn, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${btn ? `<button type="button">${esc(btn)}</button>` : ''}`;
  t.hidden = false;
  if (btn) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.hidden = true; }, btn ? 6000 : 2800);
}

// Dialog; Knöpfe mit data-do="name" rufen handlers.name auf und schließen den Dialog.
// keep: Knöpfe mit data-keep lassen ihn offen.
export function dialog(html, handlers = {}, cls = '') {
  const d = $('#dlg'), box = $('#dlgBox');
  // Effekte nicht über dem Dialog: Schriftzug weg, Konfetti dahinter
  document.querySelector('.fx-banner')?.remove();
  const conf = document.querySelector('.fx-confetti');
  if (conf) conf.style.zIndex = '55';
  box.className = 'dlg-box ' + cls;
  box.innerHTML = html;
  d.hidden = false;
  box.onclick = e => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    if (!b.hasAttribute('data-keep')) d.hidden = true;
    handlers[b.dataset.do]?.(b);
    if (d.hidden) app.afterDialog?.();
  };
  d.onclick = e => { if (e.target === d && cls.includes('sheet')) { d.hidden = true; app.afterDialog?.(); } };
  box.scrollTop = 0;
  box.querySelector('input, button')?.focus({ preventScroll: true });
}
export const closeDialog = () => { $('#dlg').hidden = true; };

export function ask(title, text, yes, onYes) {
  dialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
    <div class="btns"><button class="ghost" data-do="no">Abbrechen</button><button class="primary" data-do="yes">${esc(yes)}</button></div>`, { yes: onYes });
}

// Name eingeben (neuer Spieler, umbenennen); onOk(name) liefert false, wenn der Dialog offen bleiben soll
export function askName(title, value, btn, onOk) {
  dialog(`<h2>${esc(title)}</h2><form class="name-form" id="nameForm"><input id="nameIn" maxlength="16" placeholder="Name" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${esc(value)}"></form>
    <div class="btns"><button type="button" class="ghost" data-do="no">Abbrechen</button><button type="button" class="primary" data-do="ok" data-keep>${esc(btn)}</button></div>`, { ok: submit });
  function submit() {
    const n = $('#nameIn').value.trim().replace(/\s+/g, ' ');
    if (!n) { toast('Bitte einen Namen eingeben'); $('#nameIn').focus(); return; }
    if (onOk(n) !== false) closeDialog();
  }
  $('#nameForm').onsubmit = e => { e.preventDefault(); submit(); };
  const i = $('#nameIn');
  i.focus(); i.select();
}

// ---- Sprachausgabe -----------------------------------------------------------
// Stimmen laden manche Browser erst später (voiceschanged)
const hasSpeech = typeof window !== 'undefined' && 'speechSynthesis' in window;
let voices = [];
const voiceSubs = new Set();
function loadVoices() {
  try { voices = speechSynthesis.getVoices() || []; } catch { voices = []; }
  voiceSubs.forEach(f => f());
}
if (hasSpeech) {
  loadVoices();
  try { speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch { speechSynthesis.onvoiceschanged = loadVoices; }
}
export const speechOk = () => hasSpeech;
export const onVoices = f => voiceSubs.add(f);

// Spaßstimmen von Apple und Co., die für Ansagen nicht taugen
const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|rocko|shelley|grandma|grandpa|eddy|flo|reed|sandy|junior|ralph|kathy|fred)\b/i;
const vLang = v => String(v.lang || '').replace('_', '-').toLowerCase();
export const voiceId = v => v.voiceURI || v.name;

function voiceScore(v, lang) {
  const n = v.name || '', l = vLang(v);
  let sc = 0;
  if (/premium/i.test(n)) sc += 4;
  if (/enhanced|erweitert|verbessert|natural|neural|online/i.test(n)) sc += 3;
  if (lang === 'en') { if (l === 'en-gb') sc += 2; else if (l === 'en-ie' || l === 'en-au') sc += 1; if (/^(daniel|arthur|oliver)\b/i.test(n)) sc += 1; }
  if (lang === 'de' && l === 'de-de') sc += 1;
  if (v.localService) sc += 0.5;
  return sc;
}

// Brauchbare Stimmen einer Sprache, beste zuerst
export function voicesFor(lang) {
  return voices.filter(v => vLang(v).startsWith(lang) && !NOVELTY.test(v.name || ''))
    .map(v => [v, voiceScore(v, lang)]).sort((a, b) => b[1] - a[1] || a[0].name.localeCompare(b[0].name)).map(x => x[0]);
}

export function pickVoice(lang) {
  const id = S.setup.audio.voice;
  const own = id && voices.find(v => voiceId(v) === id && vLang(v).startsWith(lang));
  return own || voicesFor(lang)[0] || null;
}

// o: { rate, pitch } als Faktor für besondere Momente, force: auch bei ausgeschalteter Ansage (Probe)
export function say(text, interrupt, o = {}) {
  if (!text || !hasSpeech || (!S.setup.voice && !o.force)) return;
  try {
    const a = S.setup.audio, lang = a.lang === 'en' ? 'en' : 'de';
    if (interrupt) speechSynthesis.cancel();
    if (speechSynthesis.paused) speechSynthesis.resume();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice(lang);
    u.lang = v ? v.lang : lang === 'en' ? 'en-GB' : 'de-DE';
    if (v) u.voice = v;
    u.rate = clamp(1.05 * (+a.rate || 1) * (o.rate || 1), 0.5, 2);
    u.pitch = clamp((+a.pitch || 1) * (o.pitch || 1), 0.1, 2);
    speechSynthesis.speak(u);
  } catch { /* keine Sprachausgabe */ }
}
export function hush() { try { if (hasSpeech) speechSynthesis.cancel(); } catch { /* egal */ } }

export async function keepAwake(on) {
  try {
    if (on && !ui.wake && navigator.wakeLock) {
      ui.wake = await navigator.wakeLock.request('screen');
      ui.wake.addEventListener('release', () => { ui.wake = null; });
    } else if (!on && ui.wake) { await ui.wake.release(); ui.wake = null; }
  } catch { /* nicht unterstützt */ }
}

// ---- Symbole ---------------------------------------------------------------
const svg = (d, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  bot: svg('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9.5 13v.5M14.5 13v.5M9.5 16.5h5"/>', 'bi'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M10 17h4"/>'),
  play: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
  people: svg('<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.6"/><path d="M15.5 14.2A5 5 0 0 1 21 19"/>'),
  robot: svg('<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6M2 13v2M22 13v2"/>'),
  bracket: svg('<path d="M3 5h5v5H3zM3 14h5v5H3zM8 7.5h3v9H8M11 12h4M15 9.5h6v5h-6z"/>'),
  target: svg('<circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.5"/>'),
  chart: svg('<path d="M4 20V4M4 20h16"/><path d="M7 15l4-4 3 3 5-6"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  shuffle: svg('<path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3-1.5 4-3.5M15 7h5M17 4l3 3-3 3M17 14l3 3-3 3"/>'),
  home: svg('<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  up: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  trash: svg('<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'),
  heart: svg('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>', 'hi')
};
