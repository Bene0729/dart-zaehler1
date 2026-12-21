// Statistik pro Spieler (mit Verlaufsgrafik) und Einstellungen mit Datensicherung
import { $, esc, fmt, S, app, save, saveHistory, toast, ask, askName, say, ICON, profile } from './core.js?v=3';
import * as G from './game.js?v=3';
import { profileStats, initials, newProfile, backup, restoreBackup } from './stats.js?v=3';
import { camText, camOn } from './cam.js?v=3';

const LINE = '#3fb377';      // auf der Kartenfläche geprüfte Linienfarbe
const SURFACE = '#191b18';
const day = ts => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
const dayLong = ts => new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

// ---- Statistik ---------------------------------------------------------------
export function initStats() {
  $('#stats').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pid) { S.statsPid = b.dataset.pid; save(); renderStats(); }
    if (b.dataset.go === 'newp') newPlayer(() => renderStats());
  });
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (S.view === 'stats') renderStats(); }, 200); });
}

function newPlayer(after) {
  askName('Neuer Spieler', '', 'Anlegen', name => {
    if (S.profiles.some(p => p.name.toLowerCase() === name.toLowerCase())) { toast(`${name} gibt es schon`); return false; }
    const p = newProfile(S, name);
    S.statsPid = p.id;
    save(); after();
  });
}

const gamesOf = pid => S.history.filter(e => e.sides.some(s => s.members.some(m => m.pid === pid))).length;

export function renderStats() {
  const el = $('#stats');
  if (S.view !== 'stats') return;
  if (!S.profiles.length) {
    el.innerHTML = `<div class="empty">${ICON.chart}<h2>Noch keine Spieler</h2><p class="fine">Lege Spieler an. Nach jedem Spiel sammelt die App hier Averages, 180er, Checkout-Quote und den direkten Vergleich.</p>
      <button type="button" class="primary" data-go="newp">Spieler anlegen</button></div>`;
    return;
  }
  if (!profile(S.statsPid)) {
    const ranked = S.profiles.map(p => [p, gamesOf(p.id)]).sort((a, b) => b[1] - a[1]);
    S.statsPid = ranked[0][0].id;
  }
  const p = profile(S.statsPid), r = profileStats(S, p.id, app.botName);
  const chips = `<div class="chips pchips" role="tablist">${S.profiles.map(q => `<button type="button" class="chip" role="tab" data-pid="${q.id}" aria-pressed="${q.id === p.id}"><i style="background:${q.color}"></i>${esc(q.name)}</button>`).join('')}</div>`;
  if (!r.games && !r.trainings) {
    el.innerHTML = `${chips}<div class="empty"><span class="av big" style="background:${p.color}">${esc(initials(p.name))}</span><h2>${esc(p.name)}</h2>
      <p class="fine">Noch keine Spiele. Nach dem ersten beendeten Spiel erscheint hier die Statistik.</p></div>`;
    return;
  }
  const x = r.x01, avg = x.darts ? x.pts / x.darts * 3 : null, mpr = r.cri.darts ? r.cri.marks / r.cri.darts * 3 : null;
  const tile = (label, value, sub = '') => `<div class="stile"><small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  const tiles = [
    tile('Spiele', r.games, r.games ? `${r.wins} ${r.wins === 1 ? 'Sieg' : 'Siege'} · ${Math.round(r.wins / r.games * 100)} %` : ''),
    tile('Average', fmt(avg, 1), x.games ? `Bester: ${fmt(x.bestAvg, 1)}` : '501 und 301'),
    tile('180er', x.n180, `140+: ${x.n140} · 100+: ${x.n100}`),
    tile('Höchstes Finish', x.finish || '–', x.best ? `Beste Aufnahme: ${x.best}` : ''),
    tile('Checkout-Quote', x.coA ? `${Math.round(x.coH / x.coA * 100)} %` : '–', x.coA ? `${x.coH} von ${x.coA} Darts` : 'Darts auf ein Doppel zum Sieg'),
    tile('Cricket', fmt(mpr, 2), r.cri.games ? `MPR · ${r.cri.games} Spiele` : 'Marks pro Runde')
  ].join('');
  const train = r.atcBest != null || r.coBest != null
    ? `<section class="card"><h3>Training</h3><div class="train-row">${r.atcBest != null ? `<span>Around the Clock <b>${r.atcBest} Darts</b></span>` : ''}${r.coBest != null ? `<span>Checkout-Training <b>${r.coBest} von ${G.CO_ROUNDS}</b></span>` : ''}</div></section>` : '';
  const h2h = r.h2h.length ? `<section class="card"><h3>Direkter Vergleich</h3><ul class="h2h">${r.h2h.slice(0, 8).map(h => {
    const n = h.w + h.l;
    return `<li><span class="nm"><i style="background:${h.color || '#6f6a5c'}"></i>${esc(h.name)}</span><span class="bar" aria-hidden="true"><i style="width:${h.w / n * 100}%"></i></span><b>${h.w}:${h.l}</b></li>`;
  }).join('')}</ul><p class="fine">Siege : Niederlagen in Spielen eins gegen eins.</p></section>` : '';
  const recent = `<section class="card"><h3>Letzte Spiele</h3><ul class="recent">${r.recent.map(e => {
    const score = e.sets ? `${e.sets.join(':')} Sets` : e.legs.length === 2 ? e.legs.join(':') : '';
    const av = e.avg == null ? '' : ['501', '301'].includes(e.mode) ? `Ø ${fmt(e.avg, 1)}` : ['cricket', 'cut'].includes(e.mode) ? `MPR ${fmt(e.avg, 2)}` : '';
    const tags = [G.modeName(e.mode), e.teams ? 'Teams' : '', e.tour ? 'Turnier' : ''].filter(Boolean).join(' · ');
    return `<li><span class="res ${e.won ? 'w' : 'l'}" aria-label="${e.won ? 'Sieg' : 'Niederlage'}">${e.won ? 'S' : 'N'}</span>
      <div class="rt"><b>${esc(tags)}</b><small>${day(e.ts)}${e.opp.length ? ` · gegen ${esc(e.opp.join(', '))}` : ''}</small></div>
      <span class="rv">${esc(score)}${score && av ? '<br>' : ''}${esc(av)}</span></li>`;
  }).join('') || '<li class="fine">Bisher nur Training.</li>'}</ul></section>`;

  el.innerHTML = `${chips}
    <div class="stiles">${tiles}</div>
    <section class="card"><div class="card-head"><h3>Average-Verlauf</h3><span class="fine">${r.trend.length === 1 ? 'erstes Spiel' : `letzte ${r.trend.length} Spiele`} 501/301</span></div>
      ${r.trend.length ? `<div class="chart" id="chart"></div>` : '<p class="fine">Noch keine Spiele 501 oder 301.</p>'}</section>
    ${h2h}${train}${recent}`;
  if (r.trend.length) drawChart($('#chart'), r.trend);
}

// Linie mit Punkten; Antippen zeigt Datum und Wert
function drawChart(box, data) {
  const W = Math.round(Math.max(260, box.clientWidth || 320)), H = 180;
  const pad = { l: 34, r: 58, t: 14, b: 26 };
  const vals = data.map(d => d.v);
  let lo = Math.max(0, Math.floor((Math.min(...vals) - 2) / 10) * 10), hi = Math.ceil((Math.max(...vals) + 2) / 10) * 10;
  if (hi - lo < 20) hi = lo + 20;
  const step = hi - lo > 60 ? 20 : 10;
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const X = i => pad.l + (data.length === 1 ? iw / 2 : i * iw / (data.length - 1));
  const Y = v => pad.t + (hi - v) / (hi - lo) * ih;
  let grid = '';
  for (let v = lo; v <= hi; v += step) grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${pad.l - 6}" y="${Y(v)}" text-anchor="end">${v}</text>`;
  const path = data.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(d.v).toFixed(1)}`).join('');
  const dots = data.map((d, i) => `<circle cx="${X(i)}" cy="${Y(d.v)}" r="4" fill="${LINE}" stroke="${SURFACE}" stroke-width="2"/>`).join('');
  const last = data[data.length - 1];
  const xl = data.length > 1 ? `<text class="ax" x="${X(0)}" y="${H - 6}" text-anchor="start">${day(data[0].ts)}</text><text class="ax" x="${X(data.length - 1)}" y="${H - 6}" text-anchor="end">${day(last.ts)}</text>` : '';
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Average der letzten ${data.length} Spiele, zuletzt ${fmt(last.v, 1)}">
    ${grid}${xl}<line class="cross" id="cross" x1="0" x2="0" y1="${pad.t}" y2="${H - pad.b}" visibility="hidden"/>
    <path d="${path}" fill="none" stroke="${LINE}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}
    <circle id="hot" r="6" fill="${LINE}" stroke="${SURFACE}" stroke-width="2" visibility="hidden"/>
    <text class="endv" x="${X(data.length - 1) + 10}" y="${Y(last.v)}">Ø ${fmt(last.v, 1)}</text></svg><div class="tip" hidden></div>`;
  const svg = box.querySelector('svg'), tip = box.querySelector('.tip'), cross = svg.querySelector('#cross'), hot = svg.querySelector('#hot');
  const pick = e => {
    const b = svg.getBoundingClientRect(), sx = (e.clientX - b.left) * W / b.width;
    let i = 0, bd = Infinity;
    data.forEach((_, k) => { const dd = Math.abs(X(k) - sx); if (dd < bd) { bd = dd; i = k; } });
    const d = data[i], px = X(i) * b.width / W, py = Y(d.v) * b.height / H;
    cross.setAttribute('x1', X(i)); cross.setAttribute('x2', X(i)); cross.setAttribute('visibility', 'visible');
    hot.setAttribute('cx', X(i)); hot.setAttribute('cy', Y(d.v)); hot.setAttribute('visibility', 'visible');
    tip.innerHTML = `<small>${dayLong(d.ts)}</small><b>Ø ${fmt(d.v, 1)}</b>`;
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(px, 50), b.width - 50)}px`;
    tip.style.top = `${py}px`;
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); hot.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', pick);
  svg.addEventListener('pointerleave', hide);
}

// ---- Einstellungen -------------------------------------------------------------
export function initSettings() {
  const el = $('#settings');
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.s === 'cam') app.camAction();
    else if (d.s === 'camoff') app.stopCam();
    else if (d.s === 'newp') newPlayer(() => renderSettings());
    else if (d.s === 'backup') doBackup();
    else if (d.s === 'restore') $('#restoreFile').click();
    else if (d.s === 'clear') {
      ask('Statistik löschen?', `Alle ${S.history.length} gespeicherten Spiele werden gelöscht. Die Spieler bleiben erhalten. Tipp: vorher eine Sicherung speichern.`, 'Löschen', () => {
        S.history = []; saveHistory(); renderSettings(); toast('Statistik gelöscht');
      });
    } else if (d.ren) {
      const p = profile(d.ren);
      askName('Umbenennen', p.name, 'Speichern', name => {
        if (S.profiles.some(q => q !== p && q.name.toLowerCase() === name.toLowerCase())) { toast(`${name} gibt es schon`); return false; }
        p.name = name; save(); renderSettings();
      });
    } else if (d.del) {
      const p = profile(d.del);
      ask(`${p.name} löschen?`, 'Der Spieler verschwindet aus allen Listen. Gespielte Spiele bleiben bei den Gegnern in der Statistik.', 'Löschen', () => {
        S.profiles = S.profiles.filter(q => q !== p);
        app.cleanRefs(); save(); renderSettings();
      });
    }
  });
  el.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.set === 'voice') { S.setup.voice = t.checked; save(); if (t.checked) say('Ansage ist an', true); }
    if (t.id === 'restoreFile' && t.files[0]) {
      const f = t.files[0];
      t.value = '';
      f.text().then(text => {
        ask('Sicherung laden?', 'Spieler und Statistik auf diesem Gerät werden durch die Sicherung ersetzt.', 'Laden', () => {
          try {
            const r = restoreBackup(S, text);
            app.cleanRefs(); save(); saveHistory(); renderSettings();
            toast(`Geladen: ${r.profiles} Spieler, ${r.games} Spiele`);
          } catch (err) { toast(err.message); }
        });
      });
    }
  });
}

async function doBackup() {
  const text = backup(S), name = `dart-zaehler-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
  let file = null;
  try { file = new File([text], name, { type: 'application/json' }); } catch { /* alter Browser */ }
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Dart-Zähler Sicherung' }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file || new Blob([text], { type: 'application/json' }));
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Sicherung gespeichert');
}

export function renderSettings() {
  if (S.view !== 'settings') return;
  const plist = S.profiles.map(p => {
    const n = gamesOf(p.id);
    return `<li><span class="av" style="background:${p.color}">${esc(initials(p.name))}</span><span class="ln">${esc(p.name)}<small>${n} ${n === 1 ? 'Spiel' : 'Spiele'}</small></span>
      <button type="button" class="ghost small" data-ren="${p.id}">Umbenennen</button>
      <button type="button" class="icon sm" data-del="${p.id}" aria-label="${esc(p.name)} löschen">${ICON.trash}</button></li>`;
  }).join('');
  $('#settings').innerHTML = `
    <section class="card"><h3>Allgemein</h3>
      <label class="switch"><input type="checkbox" data-set="voice" ${S.setup.voice ? 'checked' : ''}><span>Ansage<small class="fine">Liest Punkte, Restwerte und Gewinner vor</small></span></label></section>
    <section class="card"><h3>Kamera</h3><p class="fine">${esc(camText())}</p>
      <div class="btn-row"><button type="button" class="ghost" data-s="cam">${app.camBtnText()}</button>${camOn() ? '<button type="button" class="ghost" data-s="camoff">Ausschalten</button>' : ''}</div></section>
    <section class="card"><div class="card-head"><h3>Spieler <span class="count">${S.profiles.length}</span></h3><button type="button" class="ghost small" data-s="newp">${ICON.plus}Neu</button></div>
      ${plist ? `<ul class="plist2">${plist}</ul>` : '<p class="fine">Noch keine Spieler angelegt.</p>'}</section>
    <section class="card"><h3>Daten</h3>
      <p class="fine">Alles bleibt nur auf diesem Gerät. Mit einer Sicherung nimmst du Spieler und Statistik auf ein anderes Handy mit oder bewahrst sie auf.</p>
      <div class="btn-row"><button type="button" class="ghost" data-s="backup">Sicherung speichern</button><button type="button" class="ghost" data-s="restore">Sicherung laden</button></div>
      <input type="file" id="restoreFile" accept="application/json,.json" hidden>
      <button type="button" class="ghost wide danger" data-s="clear" ${S.history.length ? '' : 'disabled'}>Statistik löschen (${S.history.length} Spiele)</button></section>
    <section class="card about"><h3>Über</h3><p class="fine">Dart-Zähler, Version 3. Läuft komplett im Browser, kostenlos und ohne Anmeldung. Das Kamerabild wird nur auf dem Handy ausgewertet und nirgends hochgeladen.</p></section>`;
}
