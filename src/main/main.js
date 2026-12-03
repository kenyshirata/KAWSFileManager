const { app, BrowserWindow, Menu, ipcMain, dialog, clipboard, shell, nativeTheme, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const store = require('./store');
const s3 = require('./s3');
const settings = require('./settings');
const updater = require('./updater');
const { t } = require('./i18n');
const pkg = require('../../package.json');

// O app se chamava "KFileManager AWS": na primeira execução com o nome novo,
// os dados do app (contas, tema, preferências) são copiados da pasta antiga.
// O Electron já cria a pasta nova antes deste código, por isso não dá para
// simplesmente renomear. Ao final, a antiga vira "(migrado)" para não repetir.
// Só roda quando o userData é o padrão do app — nunca um caminho definido por fora.
(function migrateLegacyData() {
  const dataDir = app.getPath('userData');
  if (path.basename(dataDir) !== pkg.productName) return;
  const legacy = path.join(app.getPath('appData'), 'KFileManager AWS');
  if (!fs.existsSync(legacy)) return;
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    for (const file of ['accounts.json', 'settings.json']) {
      const from = path.join(legacy, file);
      const to = path.join(dataDir, file);
      if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to);
    }
    // localStorage (última conta, barra lateral): a cópia antiga prevalece.
    const ls = path.join(legacy, 'Local Storage');
    if (fs.existsSync(ls)) {
      const target = path.join(dataDir, 'Local Storage');
      fs.rmSync(target, { recursive: true, force: true });
      fs.cpSync(ls, target, { recursive: true });
    }
    fs.renameSync(legacy, `${legacy} (migrado)`);
  } catch {
    app.setPath('userData', legacy); // algo falhou: continua usando a pasta antiga
  }
})();

let win = null;
const TITLEBAR_HEIGHT = 36;
const INDEX_HTML = path.join(__dirname, '..', 'renderer', 'index.html');
const INDEX_URL = pathToFileURL(INDEX_HTML).href;

// Só a página do app (o index.html local, no quadro principal) pode chamar o IPC.
function trustedSender(e) {
  const frame = e.senderFrame;
  return !!frame && frame === e.sender.mainFrame && frame.url.split('#')[0] === INDEX_URL;
}

// Nenhuma página pode abrir janelas, navegar, embutir <webview> ou pedir
// permissões (câmera, microfone, notificações, localização...).
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.on('will-navigate', (e) => e.preventDefault());
  contents.on('will-attach-webview', (e) => e.preventDefault());
});

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 600,
    title: 'KAWS File Manager',
    backgroundColor: settings.backgroundColor(),
    icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    autoHideMenuBar: true,
    // Barra de título própria (menus + marca no renderer); os botões nativos
    // de janela ficam no overlay, recolorido a cada troca de tema.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: settings.backgroundColor(), symbolColor: '#e4eaf5', height: TITLEBAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(INDEX_HTML);
  win.on('closed', () => {
    win = null;
  });
}

const send = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};
s3.setEmitter(send);
updater.init(send);

// Todas as respostas seguem { ok, data } | { ok: false, error } para que a
// mensagem de erro chegue limpa ao renderer.
function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!trustedSender(e)) return { ok: false, error: 'Origem não autorizada.' };
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: s3.friendlyError(err) };
    }
  });
}

handle('accounts:list', () => store.listPublic());
handle('accounts:save', async (data) => {
  const acc = await store.save(data);
  s3.invalidate(acc.id);
  return store.toPublic(acc);
});
handle('accounts:delete', (id) => {
  store.remove(id);
  s3.invalidate(id);
});
handle('accounts:test', async (data) => s3.testConnection(await store.resolveDraft(data)));

handle('external:add', (id, bucket) => {
  const acc = store.addExternal(id, bucket);
  s3.invalidate(id);
  return store.toPublic(acc);
});
handle('external:remove', (id, name) => store.toPublic(store.removeExternal(id, name)));

handle('s3:listBuckets', (id) => s3.listBuckets(id));
handle('s3:createBucket', (id, name, region) => s3.createBucket(id, name, region));
handle('s3:deleteBucket', (id, name) => s3.deleteBucket(id, name));
handle('s3:listObjects', (id, bucket, prefix, token) => s3.listObjects(id, bucket, prefix, token));
handle('s3:createFolder', (id, bucket, prefix, name) => s3.createFolder(id, bucket, prefix, name));
handle('s3:delete', (id, bucket, items) => s3.deleteItems(id, bucket, items));
handle('s3:rename', (id, bucket, key, newKey) => s3.renameObject(id, bucket, key, newKey));
handle('s3:head', (id, bucket, key) => s3.headObject(id, bucket, key));
handle('s3:acl', (id, bucket, key) => s3.getAcl(id, bucket, key));
handle('s3:tags', (id, bucket, key) => s3.getTags(id, bucket, key));
handle('s3:versions', (id, bucket, key) => s3.listVersions(id, bucket, key));
handle('s3:preview', (id, bucket, key) => s3.preview(id, bucket, key));
handle('s3:presign', (id, bucket, key, expires) => s3.presign(id, bucket, key, expires));
handle('s3:upload', (id, bucket, prefix, paths) => s3.upload(id, bucket, prefix, paths));

handle('s3:download', async (id, bucket, items, basePrefix) => {
  if (!items || !items.length) return { canceled: true };
  let dest;
  if (items.length === 1 && !items[0].isFolder) {
    const name = items[0].key.split('/').pop() || 'download';
    const r = await dialog.showSaveDialog(win, { title: t('Salvar arquivo'), defaultPath: name });
    if (r.canceled || !r.filePath) return { canceled: true };
    dest = { file: r.filePath };
  } else {
    const r = await dialog.showOpenDialog(win, {
      title: t('Escolha a pasta de destino'),
      properties: ['openDirectory', 'createDirectory'],
    });
    if (r.canceled || !r.filePaths.length) return { canceled: true };
    dest = { dir: r.filePaths[0] };
  }
  return s3.download(id, bucket, items, basePrefix || '', dest);
});

handle('dialog:pickUpload', async (folders) => {
  const r = await dialog.showOpenDialog(win, {
    title: folders ? t('Selecionar pastas para upload') : t('Selecionar arquivos para upload'),
    properties: folders ? ['openDirectory', 'multiSelections'] : ['openFile', 'multiSelections'],
  });
  return r.canceled ? [] : r.filePaths;
});

handle('clipboard:write', (text) => clipboard.writeText(String(text)));
// Só abre pastas de arquivos baixados pelo app nesta sessão.
handle('shell:showItem', (p) => {
  if (!s3.canReveal(p)) throw new Error(t('Caminho inválido.'));
  shell.showItemInFolder(path.resolve(p));
});
handle('transfer:cancel', (id) => s3.cancelTransfer(id));
handle('transfer:stop', (id) => s3.stopTransfer(id));
handle('transfer:start', (id) => s3.startTransfer(id));
handle('transfer:remove', (id) => s3.removeTransfer(id));

// Tema/idioma: leitura síncrona para o renderer aplicar antes do primeiro paint.
ipcMain.on('settings:getSync', (e) => {
  e.returnValue = trustedSender(e) ? { ...settings.get(), systemLocale: app.getLocale() } : {};
});
handle('settings:setLanguage', (language) => settings.setLanguage(language));
handle('settings:setTheme', (theme) => {
  const t = settings.setTheme(theme);
  if (win && !win.isDestroyed()) win.setBackgroundColor(settings.backgroundColor());
  return t;
});
// Janela / menus da barra de título
handle('window:titleBarColors', ({ color, symbolColor }) => {
  if (!win || win.isDestroyed() || process.platform === 'darwin') return;
  const hex = /^#[0-9a-f]{6}$/i;
  if (!hex.test(color) || !hex.test(symbolColor)) return;
  win.setTitleBarOverlay({ color, symbolColor, height: TITLEBAR_HEIGHT });
});

const ZOOM_STEP = 0.5;
const WINDOW_COMMANDS = {
  quit: () => app.quit(),
  zoomIn: (wc) => wc.setZoomLevel(Math.min(wc.getZoomLevel() + ZOOM_STEP, 4)),
  zoomOut: (wc) => wc.setZoomLevel(Math.max(wc.getZoomLevel() - ZOOM_STEP, -3)),
  zoomReset: (wc) => wc.setZoomLevel(0),
  fullscreen: () => win.setFullScreen(!win.isFullScreen()),
  devtools: (wc) => wc.toggleDevTools(),
};
handle('window:command', (cmd) => {
  const fn = WINDOW_COMMANDS[cmd];
  if (!fn || !win || win.isDestroyed()) throw new Error(t('Comando desconhecido.'));
  fn(win.webContents);
});

// Metadados do "Sobre" vêm do package.json (author, homepage, bugs, license).
const repoUrl = String(pkg.homepage || '').replace(/\/+$/, '');
const githubUser = (repoUrl.match(/github\.com\/([^/]+)/) || [])[1] || '';

// Atualizações
handle('update:status', () => updater.getStatus());
handle('update:check', () => updater.check());
handle('update:download', () => updater.download());
handle('update:install', () => updater.install());
handle('update:setAuto', (enabled) => updater.setAuto(enabled));

handle('app:info', () => ({
  name: pkg.productName || app.getName(),
  version: pkg.version || app.getVersion(),
  description: pkg.description || '',
  author: typeof pkg.author === 'string' ? pkg.author : pkg.author?.name || '',
  license: pkg.license || '',
  githubUser,
  repo: repoUrl.replace(/^https?:\/\//, ''),
}));
handle('shell:openDataFolder', () => shell.openPath(app.getPath('userData')));

// Somente links fixos — nunca URLs vindas do renderer.
const LINKS = {
  github: githubUser ? `https://github.com/${githubUser}` : '',
  repo: repoUrl,
  issues: pkg.bugs?.url || (repoUrl ? `${repoUrl}/issues` : ''),
  s3Docs: 'https://docs.aws.amazon.com/s3/',
  iamKeys: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/id_credentials_access-keys.html',
};
handle('shell:openLink', (key) => {
  if (!LINKS[key]) throw new Error(t('Link desconhecido.'));
  return shell.openExternal(LINKS[key]);
});

nativeTheme.on('updated', () => {
  if (win && !win.isDestroyed()) win.setBackgroundColor(settings.backgroundColor());
});

// Agrupa a janela na barra de tarefas com o ícone do app (Windows).
if (process.platform === 'win32') app.setAppUserModelId('com.kfilemanager.aws');

app.whenReady().then(() => {
  // O menu nativo é substituído pela barra de menus do renderer.
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  settings.applyNativeTheme();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
