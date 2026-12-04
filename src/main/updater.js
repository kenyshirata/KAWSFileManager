// Atualizações automáticas via GitHub Releases (electron-updater).
// O renderer recebe o estado em 'update:status' e só baixa/instala quando o
// usuário pede. Em desenvolvimento (app não empacotado) fica desativado.
const { app } = require('electron');
const settings = require('./settings');
const { t } = require('./i18n');

const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000; // a cada 6 horas
const FIRST_CHECK_DELAY_MS = 8000;

let autoUpdater = null;
let emit = () => {};
let status = { state: 'idle' };
let timer = null;

function setStatus(next) {
  status = { ...next, current: app.getVersion() };
  emit('update:status', status);
}

function notesToText(notes) {
  if (!notes) return '';
  const raw = Array.isArray(notes) ? notes.map((n) => n.note || '').join('\n\n') : String(notes);
  // As notas do GitHub chegam em HTML; o renderer mostra só texto.
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<li>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function init(emitter) {
  emit = emitter;
  if (!app.isPackaged) {
    status = { state: 'disabled', current: app.getVersion() };
    return;
  }
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;

  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }));
  autoUpdater.on('update-available', (info) =>
    setStatus({ state: 'available', version: info.version, notes: notesToText(info.releaseNotes), date: info.releaseDate }));
  autoUpdater.on('update-not-available', () => setStatus({ state: 'not-available' }));
  autoUpdater.on('download-progress', (p) =>
    setStatus({ ...status, state: 'downloading', percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-downloaded', (info) =>
    setStatus({ state: 'downloaded', version: info.version, notes: notesToText(info.releaseNotes) }));
  autoUpdater.on('error', (err) => setStatus({ state: 'error', message: friendly(err) }));

  scheduleAutoCheck();
}

function friendly(err) {
  const msg = String((err && err.message) || err || '');
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|net::ERR/i.test(msg)) return t('Sem conexão com o servidor de atualizações.');
  if (/404|latest\.yml/i.test(msg)) return t('Nenhuma versão publicada encontrada.');
  return msg.split('\n')[0].slice(0, 200) || t('Falha ao verificar atualizações.');
}

function scheduleAutoCheck() {
  clearInterval(timer);
  timer = null;
  if (!autoUpdater || !settings.get().autoUpdate) return;
  setTimeout(() => settings.get().autoUpdate && check().catch(() => {}), FIRST_CHECK_DELAY_MS);
  timer = setInterval(() => check().catch(() => {}), CHECK_INTERVAL_MS);
}

async function check() {
  if (!autoUpdater) return status;
  if (['checking', 'downloading', 'downloaded'].includes(status.state)) return status;
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    setStatus({ state: 'error', message: friendly(err) });
  }
  return status;
}

async function download() {
  if (!autoUpdater || status.state !== 'available') return status;
  setStatus({ ...status, state: 'downloading', percent: 0 });
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    setStatus({ state: 'error', message: friendly(err) });
  }
  return status;
}

function install() {
  if (!autoUpdater || status.state !== 'downloaded') return;
  // isSilent=true instala sem as telas do instalador (mesma pasta da instalação
  // atual, dados preservados); isForceRunAfter=true reabre o app ao terminar.
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
}

function setAuto(enabled) {
  settings.set({ autoUpdate: !!enabled });
  scheduleAutoCheck();
  return !!enabled;
}

module.exports = { init, check, download, install, setAuto, getStatus: () => status };
