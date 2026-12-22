// Kamera: Bild, Einrichtungs-Assistent, Kalibrierpunkte, Lupe und Weitergabe erkannter Darts
import { $, esc, clamp, S, ui, app, save, dialog, say, keepAwake, toast } from './core.js?v=7';
import { label, spoken, R, ORDER } from './board.js?v=7';
import { Detector, CAL_DEFAULT, CAL_NAMES, CAL_BOARD, solveH, mapH } from './vision.js?v=7';

const inFrame = (() => { try { return window.top !== window.self; } catch { return true; } })();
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
const STEPS = [
  { t: 'Handy montieren', x: 'Handy fest montieren, zum Beispiel mit Stativ oder Halterung: schräg seitlich, unter oder über dem Board, etwa 40–70 cm entfernt. Das ganze Board muss im Bild sein. Bildschirmdrehung im Kontrollzentrum sperren.' },
  { t: 'Vier Punkte setzen', x: 'Ziehe die vier Punkte auf den äußeren Rand des Doppelrings, jeweils in die Mitte der Felder 20, 6, 3 und 11. Beim Ziehen hilft die Lupe. Danach muss das Gitter genau auf den Drähten liegen.' },
  { t: 'Spitze kalibrieren', x: 'Board leer machen, auf „Spitze kalibrieren“ tippen und einen Dart von Hand genau ins Bullseye stecken. Die App misst, wie lang die Spitze deiner Darts sichtbar ist. Du kannst den Schritt auch überspringen.' },
  { t: 'Testen', x: 'Wirf ein paar Darts. Oben erscheint das erkannte Feld, gezählt wird nichts. Stimmt es nicht, geh zurück zu den Punkten oder schau in die Feineinstellungen.' }
];

export const camOn = () => !!ui.stream;
export const camReady = () => !!S.cam.cal;

export function camText() {
  const c = S.cam;
  if (!c.cal) return 'Noch nicht eingerichtet. Handy fest vor dem Board montieren, dann vier Punkte auf das Board ziehen.';
  return `Eingerichtet, Spitzenlänge ${String(c.tipLen).replace('.', ',')} mm.` + (ui.stream ? ' Kamera läuft.' : ' Startet über das Kamera-Symbol oben.');
}

export function initCam() {
  applyCamOpts();
  det.on('status', onStatus).on('dart', onDart).on('big', onBig).on('fell', onFell).on('tipcal', onTipCal).on('frame', drawOverlay);
  $('#camBtn').onclick = async () => {
    if (!ui.stream) {
      if (await startCam()) { if (!S.cam.cal) openCamSetup(0); else { layoutCam(); toast('Kamera läuft'); } }
    } else openCamSetup();
  };
  $('#setupCamBtn').onclick = () => openCamSetup();
  $('#pauseBtn').onclick = () => { turned = false; det.pause(!det.paused); onStatus({ s: det.paused ? 'paused' : det.st }); };
  $('#camDone').onclick = closeCamSetup;
  $('#camPrev').onclick = () => setStep(ui.step - 1);
  $('#camNext').onclick = () => (ui.step >= STEPS.length - 1 ? closeCamSetup() : setStep(ui.step + 1));
  $('#camOffBtn').onclick = () => { stopCam(); };
  $('#tipCalBtn').onclick = () => {
    det.calibrateTip(!det.tipCal);
    $('#hitOut').textContent = det.tipCal ? 'Board leer lassen, dann einen Dart von Hand ins Bullseye stecken' : '';
    onStatus({ s: det.st });
  };
  $('#relearnBtn').onclick = () => { det.relearn(); ui.hits = []; drawOverlay(); toast('Board wird neu eingelernt'); };
  $('#calResetBtn').onclick = () => {
    S.cam.cal = CAL_DEFAULT.map(p => ({ ...p }));
    S.cam.aspect = video.videoWidth / video.videoHeight || 0;
    det.setCal(S.cam.cal); save(); drawOverlay();
    setStep(1);
  };
  $('#sens').oninput = e => { S.cam.sens = +e.target.value; applyCamOpts(); save(); };
  $('#tipLen').oninput = e => { S.cam.tipLen = +e.target.value; applyCamOpts(); save(); };
  $('#shadow').onchange = e => { S.cam.shadow = e.target.checked; applyCamOpts(); save(); };
  video.addEventListener('resize', checkAspect);
  video.addEventListener('pause', () => { if (ui.stream) video.play().catch(() => {}); });
  window.addEventListener('resize', () => drawOverlay());
  document.addEventListener('pointerdown', () => { if (ui.stream) det.touched(); }, { capture: true, passive: true });
  // Zurück aus dem Hintergrund: Licht und Bild können anders sein, also neu einlernen statt weiterschalten
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ui.stream && !det.paused) det.relearn(); });

  ov.addEventListener('pointerdown', e => {
    if (ui.camMode !== 'full') { openCamSetup(); return; }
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
  Object.assign(app, { layoutCam, drawOverlay, openCamSetup, stopCam, startCam });
}

function applyCamOpts() {
  const c = S.cam;
  det.setOpts({ sens: 62 - 5 * c.sens, shadow: c.shadow, tipLen: c.tipLen });
  $('#sens').value = c.sens; $('#sensOut').textContent = `${c.sens} von 10`;
  $('#tipLen').value = c.tipLen; $('#tipOut').textContent = `${String(c.tipLen).replace('.', ',')} mm`;
  $('#shadow').checked = c.shadow;
}

let starting = null;
export function startCam() {
  if (ui.stream) return Promise.resolve(true);
  // doppeltes Tippen darf die Kamera nicht zweimal öffnen
  return (starting ||= openStream().finally(() => { starting = null; }));
}

async function openStream() {
  if (!navigator.mediaDevices?.getUserMedia) { camError('nosupport'); return false; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    });
    ui.stream = stream;
    if (ui.camMode === 'off') ui.camMode = 'auto';   // sonst fehlen Gitter und Treffer im kleinen Bild
    video.srcObject = stream;
    await video.play().catch(() => {});
    stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (ui.stream === stream) { stopCam(); toast('Kamera wurde beendet', 'Starten', () => startCam()); } });
    det.setCal(S.cam.cal);
    det.start();
    if (!S.cam.cal) onStatus({ s: 'nocal' });
    keepAwake(true);
    layoutCam(); app.camChanged?.();
    return true;
  } catch (e) {
    camError(e && e.name);
    return false;
  }
}

export function stopCam() {
  det.stop();
  if (ui.stream) for (const t of ui.stream.getTracks()) t.stop();
  ui.stream = null; video.srcObject = null; ui.hits = [];
  ui.camMode = 'off';
  layoutCam(); app.camChanged?.();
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

// Einrichtung öffnen; ohne Angabe beim ersten Mal ab Schritt 1, sonst beim Testen
export async function openCamSetup(step) {
  if (!ui.stream && !(await startCam())) return;
  ui.camMode = 'full';
  setStep(step ?? (S.cam.cal ? 3 : 0));
  layoutCam();
}

function setStep(i) {
  ui.step = clamp(i, 0, STEPS.length - 1);
  const s = STEPS[ui.step];
  $('#camStepNo').textContent = `Schritt ${ui.step + 1} von ${STEPS.length}`;
  $('#camStepTitle').textContent = s.t;
  $('#camStepTxt').textContent = s.x;
  $('#camPrev').disabled = ui.step === 0;
  $('#camNext').textContent = ui.step === STEPS.length - 1 ? 'Fertig' : ui.step === 2 ? 'Weiter / Überspringen' : 'Weiter';
  $('#tipCalBtn').hidden = ui.step !== 2;
  if (ui.step !== 2 && det.tipCal) det.calibrateTip(false);
  $('#hitOut').textContent = ui.step === 1 && !S.cam.cal ? 'Ziehe die vier Punkte auf den Rand des Doppelrings' : '';
  onStatus({ s: det.st });
  drawOverlay();
}

export function closeCamSetup() {
  if (det.tipCal) det.calibrateTip(false);
  ui.camMode = ui.stream ? 'auto' : 'off';
  layoutCam();
  app.camChanged?.();
}

export function layoutCam() {
  let m = 'off';
  if (ui.stream) m = ui.camMode === 'full' ? 'full' : S.view === 'game' ? 'mini' : 'pip';
  $('#cam').className = 'cam ' + m;
  $('#camBtn').classList.toggle('on', !!ui.stream);
  document.body.style.overflow = m === 'full' ? 'hidden' : '';
  document.body.classList.toggle('has-mini', m === 'mini');
  if (m !== 'off') requestAnimationFrame(() => drawOverlay());
}

let turned = false;   // wegen gedrehtem Bild angehalten
function checkAspect() {
  const a = video.videoWidth / video.videoHeight;
  if (!S.cam.cal || !S.cam.aspect || !a) return;
  if (Math.abs(a - S.cam.aspect) > 0.05) {
    if (!det.paused) { turned = true; det.pause(true); }
    $('#camStatus').textContent = 'Kamerabild hat sich gedreht – bitte neu einrichten';
    $('#camStatus').className = 'cam-status wait';
    toast('Kamerabild hat sich gedreht – bitte die vier Punkte neu setzen', 'Einrichten', () => openCamSetup(1));
  } else if (turned) {
    // wieder in der richtigen Lage: von selbst weiter
    turned = false;
    if (det.paused) { det.pause(false); toast('Kamera läuft weiter'); }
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
  if (ui.camMode === 'full') { $('#hitOut').textContent = `Erkannt: ${lbl}`; say(spoken(h.s), true); return; }
  app.onCamDart?.(h);
}

function onBig() {
  ui.hits = [];
  drawOverlay();
  if (ui.camMode === 'full') { $('#hitOut').textContent = ''; return; }
  app.onCamBig?.();
}

function onFell(e) {
  if (ui.camMode !== 'full') app.onCamFell?.(e);
}

function onTipCal(e) {
  S.cam.tipLen = e.len;
  applyCamOpts(); save(); app.camChanged?.();
  $('#hitOut').textContent = `Spitzenlänge gemessen: ${String(e.len).replace('.', ',')} mm. Dart wieder herausziehen.`;
  onStatus({ s: 'ready' });
  say('Spitze kalibriert');
}

function videoRect() {
  const st = $('#stage'), W = st.clientWidth, H = st.clientHeight;
  const vw = video.videoWidth || 16, vh = video.videoHeight || 9;
  const sc = Math.min(W / vw, H / vh), w = vw * sc, h = vh * sc;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h, W, H, sc, vw, vh };
}

export function drawOverlay() {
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
  turned = false;
  if (det.paused) det.pause(false);
  ui.hits = [];
  save(); drawOverlay(); app.camChanged?.();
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
