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

const DEFAULTS = { theme: 'dark' };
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

module.exports = { get, setTheme, applyNativeTheme, backgroundColor };
