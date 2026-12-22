// Ansagen wie beim Turnier-Caller, auf Deutsch oder Englisch, mit etwas Abwechslung
import { S, say } from './core.js?v=7';
import { spoken } from './board.js?v=7';
import * as G from './game.js?v=7';

const pick = a => a[Math.floor(Math.random() * a.length)];
const en = () => S.setup.audio.lang === 'en';
const A = () => S.setup.audio;
// Text mit {n}, {s} usw. füllen
const fill = (t, o) => t.replace(/\{(\w+)\}/g, (_, k) => o[k] ?? '');
const line = (de, enl, o = {}) => fill(pick(en() ? enl : de), o);

const TRAIN_NAME = { atc: ['Around the Clock', 'Around the Clock'], co: ['Checkout-Training', 'Checkout practice'] };

// Ein einzelner Dart
export function dartWord(d) {
  if (!en()) return spoken(d);
  if (d.n === 0) return 'Miss';
  if (d.n === 25) return d.m === 2 ? 'Bullseye' : 'Twenty-five';
  return (d.m === 3 ? 'Treble ' : d.m === 2 ? 'Double ' : '') + d.n;
}

// Checkout-Weg aus Kurzform (T19, D12, Bull, 25)
export function wayWords(labels) {
  return labels.map(l => {
    if (l === 'Bull') return 'Bull';
    if (l === '25') return en() ? 'Twenty-five' : 'Single Bull';
    const m = /^([TD])(\d+)$/.exec(l);
    if (!m) return l;
    return `${m[1] === 'T' ? (en() ? 'Treble' : 'Triple') : en() ? 'Double' : 'Doppel'} ${m[2]}`;
  }).join(', ');
}

export function callDart(d) { if (A().darts) say(dartWord(d)); }

export function callStart(g) {
  const m = g.cfg.mode;
  if (G.MODES[m].train) {
    const nm = TRAIN_NAME[m]?.[en() ? 1 : 0] || G.modeName(m);
    say(line(["{m}. Los geht's!", '{m}. Viel Erfolg!'], ["{m}. Let's go!", '{m}. Good luck!'], { m: nm }), true);
    return;
  }
  say(line(['Game on! {n} beginnt.', '{n} wirft zuerst. Game on!', "Auf geht's! {n} fängt an."],
    ['{n} to throw first. Game on!', 'Game on! {n} to throw first.'], { n: G.thrower(g).name }), true);
}

// Nach jeder Änderung des Aufnahme-Status: Punkte, Bust oder Sieg
export function callStatus(g) {
  const t = g.turn, tot = G.turnTotal(g), m = g.cfg.mode;
  if (t.status === 'done') {
    if (G.isX01(g) && m !== 'co') {
      if (tot === 180) say(en() ? 'One hundred and eighty!' : 'Einhundertachtzig!', false, { rate: 0.8, pitch: 1.18 });
      else if (tot === 0) say(line(['Kein Punkt', 'Null'], ['No score']));
      else say(String(tot), false, tot >= 140 ? { rate: 0.9, pitch: 1.1 } : tot >= 100 ? { pitch: 1.05 } : {});
    } else if (G.isCricket(g)) {
      if (tot >= 9) say(line(['Neun Marks! Stark!', 'Neun Marks!'], ['Nine marks!', 'Nine marks! Superb!']), false, { pitch: 1.1 });
      else if (!tot) say(en() ? 'No marks' : 'Keine Marks');
      else say(en() ? `${tot} ${tot === 1 ? 'mark' : 'marks'}` : `${tot} ${tot === 1 ? 'Mark' : 'Marks'}`);
    } else if (m === 'shanghai') say(tot ? (en() ? String(tot) : `${tot} Punkte`) : (en() ? 'No score' : 'Kein Punkt'));
    else if (m === 'co') say(line(['Leider nicht', 'Nicht ganz'], ['Not this time', 'So close']));
  } else if (t.status === 'bust') {
    say(line(['Überworfen!', 'Bust!', 'Überworfen, schade.'], ['Bust!', 'No score!']), false, { pitch: 0.92 });
  } else if (t.status === 'won') {
    const w = g.players[t.wi >= 0 ? t.wi : g.cur];
    if (m === 'co') { say(line(['Checkout!', 'Sauber gecheckt!'], ['Checkout!', 'Lovely checkout!'])); return; }
    if (m === 'atc') { say(line(['Geschafft!', 'Rund ums Board geschafft!'], ['Done!', 'All the way round!'])); return; }
    if (t.sh) { say(en() ? `Shanghai! ${w.name} wins!` : `Shanghai! ${w.name} gewinnt!`, false, { pitch: 1.12 }); return; }
    if (G.isX01(g) && tot >= 100) say(line(['Was für ein {t}er Finish!', '{t} Checkout!'], ['What a {t} checkout!', 'A {t} finish!'], { t: tot }), false, { pitch: 1.1 });
    const lv = G.winLevel(g), o = { n: w.name };
    const txt = lv === 'match'
      ? line(['Game shot und das Spiel! {n} gewinnt.', 'Game shot! {n} gewinnt das Spiel.'], ['Game shot, and the match! {n}!'], o)
      : lv === 'set'
        ? line(['Game shot und das Set für {n}!', 'Game shot! Das Set geht an {n}.'], ['Game shot, and the set! {n}!'], o)
        : line(['Game shot! {n} gewinnt das Leg.', 'Game shot und das Leg für {n}!'], ['Game shot, and the leg! {n}!'], o);
    say(txt, false, lv === 'match' ? { rate: 0.92, pitch: 1.08 } : {});
  }
}

// Wer als Nächstes wirft; before = Stand vor dem Wechsel
export function callNext(g, before) {
  const th = G.thrower(g), p = g.players[g.cur], m = g.cfg.mode, a = A();
  const way = rem => {
    const co = a.way && rem <= 170 && G.checkout(rem, 3, g.cfg.out);
    return co ? ` ${wayWords(co)}.` : '';
  };
  if (m === 'co') { say(`Checkout ${p.score}.${way(p.score)}`); return; }
  if (g.set !== before.set) { say(line(['Set {s}. {n} beginnt.'], ['Set {s}. {n} to throw first. Game on!'], { s: g.set, n: th.name })); return; }
  if (g.leg !== before.leg) { say(line(['Leg {l}. {n} beginnt.', 'Nächstes Leg. {n} fängt an.'], ['Leg {l}. {n} to throw first. Game on!'], { l: G.legNo(g), n: th.name })); return; }
  if (m === 'shanghai' && g.round !== before.round) {
    say(g.round > G.SHANGHAI_ROUNDS
      ? line(['Verlängerung! Runde {r}. {n}'], ['Extra round {r}! {n} to throw.'], { r: g.round, n: th.name })
      : line(['Runde {r}. {n}'], ['Round {r}. {n} to throw.'], { r: g.round, n: th.name }));
    return;
  }
  if (G.isX01(g)) {
    const s = p.score;
    if (s <= 170 && G.checkout(s, 3, g.cfg.out)) say(`${line(['{n}, du brauchst {s}.'], ['{n}, you require {s}.'], { n: th.name, s })}${way(s)}`);
    else if (a.rest) say(line(['{n}, noch {s}.', '{n}, {s}.'], ['{n}, {s} left.', '{n}, {s} remaining.'], { n: th.name, s }));
    else say(th.name);
    return;
  }
  if (g.players.length > 1) say(th.name);
}

export function callKiller(p, ev) {
  if (ev === 'out') say(en() ? `${p.name} is out!` : `${p.name} ist raus!`);
  else say(en() ? `${p.name} is a killer!` : `${p.name} ist Killer!`, false, { pitch: 1.08 });
}

export function callTrain(rec) {
  say(rec ? (en() ? 'New personal best!' : 'Neuer Bestwert!') : (en() ? 'Practice over.' : 'Training beendet.'), false, rec ? { pitch: 1.1 } : {});
}

export const callDraw = () => say(en() ? 'The draw is made. Good luck, everyone!' : 'Die Auslosung steht. Viel Erfolg!', true);
export const callChampion = name => say(en() ? `${name} wins the tournament!` : `${name} gewinnt das Turnier!`, true, { rate: 0.92, pitch: 1.1 });
export const callVoiceOn = () => say(en() ? 'Caller is on.' : 'Ansage ist an.', true);

// Probe für die Einstellungen
export function sample() {
  const n = S.profiles[0]?.name || (en() ? 'Anna' : 'Anna');
  say(en() ? `One hundred and eighty! ${n}, you require 32.${A().way ? ' Double 16.' : ''}` : `Einhundertachtzig! ${n}, du brauchst 32.${A().way ? ' Doppel 16.' : ''}`, true, { force: true });
}
