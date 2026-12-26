'use strict';
// Camera QR scanner. Runs in a normal tab because Chrome closes the toolbar popup
// when it asks for camera permission. The result is handed to the popup via session storage.
const api = globalThis.browser ?? globalThis.chrome;
const $ = (s) => document.querySelector(s);
const video = $('#video');
const statusEl = $('#status');
const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
let generation = 0, retryTimer, stream = null, raf = 0, done = false;

const isOtp = (t) => /^otpauth(-migration)?:\/\//i.test(t.trim());

function setStatus(text, cls = '') { statusEl.textContent = text; statusEl.className = 'status ' + cls; }

function stop() {
  generation++;
  done = true;
  clearTimeout(retryTimer);
  video.srcObject = null;
  cancelAnimationFrame(raf);
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

async function start(deviceId) {
  stop();
  const id = generation;
  done = false;
  $('#btn-retry').classList.add('hidden');
  $('.viewfinder').classList.remove('found');
  setStatus('Starting camera…');
  try {
    const next = await navigator.mediaDevices.getUserMedia({
      video: deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    if (id !== generation) return next.getTracks().forEach(track => track.stop());
    stream = next;
  } catch (ex) {
    if (id !== generation) return;
    const denied = ex && (ex.name === 'NotAllowedError' || ex.name === 'SecurityError');
    const none = ex && (ex.name === 'NotFoundError' || ex.name === 'OverconstrainedError');
    setStatus(denied ? 'Camera access was blocked. Allow it from the camera icon in the address bar, then try again.'
      : none ? 'No camera found on this device.' : 'Could not start the camera: ' + (ex.message || ex), 'err');
    $('#btn-retry').classList.remove('hidden');
    return;
  }
  video.srcObject = stream;
  await video.play().catch(() => {});
  if (id !== generation) return;
  setStatus('Point the camera at a QR code…');
  await fillCameraList().catch(() => {});
  if (id !== generation) return;
  raf = requestAnimationFrame(tick);
}

async function fillCameraList() {
  const sel = $('#camera-select');
  const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  if (cams.length < 2) return sel.classList.add('hidden');
  const current = stream?.getVideoTracks()[0]?.getSettings().deviceId;
  sel.innerHTML = '';
  cams.forEach((c, i) => {
    const o = document.createElement('option');
    o.value = c.deviceId; o.textContent = c.label || 'Camera ' + (i + 1);
    if (c.deviceId === current) o.selected = true;
    sel.appendChild(o);
  });
  sel.classList.remove('hidden');
}

function tick() {
  if (done) return;
  if (video.readyState >= 2 && video.videoWidth) {
    // downscale big frames: faster, and jsQR copes fine
    const scale = Math.min(1, 800 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const res = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    if (res && res.data) return found(res.data);
  }
  raf = requestAnimationFrame(tick);
}

async function found(text) {
  if (!isOtp(text)) {
    // some other QR code – keep looking
    setStatus('That QR code is not a 2FA code. Keep looking…', 'err');
    retryTimer = setTimeout(() => { if (!done) raf = requestAnimationFrame(tick); }, 600);
    return;
  }
  await handoff(text);
}

async function handoff(text) {
  done = true;
  $('.viewfinder').classList.add('found');
  stop();
  await api.storage.session.set({ avPendingScan: { text: text.trim(), ts: Date.now() } });
  await api.alarms.create('authvault-scan', { delayInMinutes: 10 });
  setStatus('QR code read. Opening AuthVault…', 'ok');
  try {
    await api.action.openPopup();
    // Leave this tab open: closing it can close the popup before the account is saved.
    setStatus('QR code read, not saved yet. Click Add account in the AuthVault popup to save it. If the popup closes, click the AuthVault icon in the toolbar.', 'ok');
  } catch {
    setStatus('QR code read, not saved yet. Click the AuthVault icon in the toolbar, then click Add account to save it.', 'ok');
  }
}

// The popup removes the scan once it is saved or cancelled; the expiry alarm does so after 10 minutes.
api.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && done && changes.avPendingScan && !changes.avPendingScan.newValue) {
    setStatus('This scan was saved, cancelled or has expired. You can close this tab.');
  }
});

/* ---- image upload / paste / drop ---- */
function decodeImage(img) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  for (const scale of [1, 0.5, 0.25, 2]) {
    const cw = Math.round(w * scale), ch = Math.round(h * scale);
    if (cw < 60 || ch < 60 || cw > 4000 || ch > 4000) continue;
    canvas.width = cw; canvas.height = ch;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); // transparent PNGs
    ctx.drawImage(img, 0, 0, cw, ch);
    const d = ctx.getImageData(0, 0, cw, ch);
    const r = window.jsQR(d.data, cw, ch, { inversionAttempts: 'attemptBoth' });
    if (r && r.data) return r.data;
  }
  return null;
}

async function scanImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return setStatus('Please choose an image file.', 'err');
  setStatus('Reading image…');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read that image.')); i.src = url; });
    const text = decodeImage(img);
    if (!text) return setStatus('No QR code found in that image. Try a larger, clearer one.', 'err');
    if (!isOtp(text)) return setStatus('That QR code is not a 2FA code.', 'err');
    await handoff(text);
  } catch (ex) { setStatus(ex.message || String(ex), 'err'); }
  finally { URL.revokeObjectURL(url); }
}

function setMode(mode) {
  const file = mode === 'file';
  $('#tab-camera').classList.toggle('active', !file);
  $('#tab-file').classList.toggle('active', file);
  $('#pane-camera').classList.toggle('hidden', file);
  $('#cam-actions').classList.toggle('hidden', file);
  $('#pane-file').classList.toggle('hidden', !file);
  $('#hint').textContent = file ? 'Nothing leaves your device.' : 'Hold the QR code in front of your camera. Nothing leaves your device.';
  if (file) { stop(); setStatus('Choose, drop or paste a screenshot or photo of the QR code.'); $('#pane-file').focus(); }
  else start();
}
$('#tab-camera').onclick = () => setMode('camera');
$('#tab-file').onclick = () => setMode('file');
$('#btn-choose').onclick = () => $('#file-input').click();
$('#file-input').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; scanImageFile(f); };
const dz = $('#pane-file');
document.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('over'); });
document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dz.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  e.preventDefault(); dz.classList.remove('over');
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
  if (f) scanImageFile(f);
});
document.addEventListener('paste', (e) => {
  const it = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (it) { e.preventDefault(); scanImageFile(it.getAsFile()); }
});

$('#btn-retry').onclick = () => start();
$('#camera-select').onchange = (e) => start(e.target.value);
window.addEventListener('pagehide', stop);
if (location.hash === '#upload') setMode('file'); else start();
