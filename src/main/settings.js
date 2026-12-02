// Preferências da interface (tema etc.), salvas em settings.json no userData.
const { app, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');

// kind: esquema nativo (barras de rolagem, diálogos, barra de título);
// bg: cor de fundo da janela antes do primeiro paint (evita flash).
const THEMES = {
  system: { kind: 'system' },
  dark: { kind: 'dark', bg: '#0b111c' },
  light: { kind: 'light', bg: '#ffffff' },
  midnight: { kind: 'dark', bg: '#120f1f' },
  graphite: { kind: 'dark', bg: '#1b1b1d' },
  paper: { kind: 'light', bg: '#faf6ee' },
  contrast: { kind: 'dark', bg: '#000000' },
};

const DEFAULTS = { theme: 'dark', autoUpdate: true };
let cache = null;

const filePath = () => path.join(app.getPath('userData'), 'settings.json');

function load() {
  if (cache) return cache;
  try {
    cache = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(filePath(), 'utf8')) };
  } catch {
    cache = { ...DEFAULTS };
  }
  if (!THEMES[cache.theme]) cache.theme = DEFAULTS.theme;
  return cache;
}

function persist() {
  const p = filePath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, p);
}

const get = () => ({ ...load() });

function applyNativeTheme(theme = load().theme) {
  nativeTheme.themeSource = THEMES[theme].kind;
}

function backgroundColor(theme = load().theme) {
  if (theme === 'system') return nativeTheme.shouldUseDarkColors ? THEMES.dark.bg : THEMES.light.bg;
  return THEMES[theme].bg;
}

function setTheme(theme) {
  if (!THEMES[theme]) throw new Error('Tema desconhecido.');
  load().theme = theme;
  persist();
  applyNativeTheme(theme);
  return theme;
}

// Preferências simples (booleans etc.). O tema usa setTheme por validar o id.
function set(patch) {
  const cur = load();
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'theme' || !(k in DEFAULTS) || typeof v !== typeof DEFAULTS[k]) continue;
    cur[k] = v;
  }
  persist();
  return get();
}

module.exports = { get, set, setTheme, applyNativeTheme, backgroundColor };
