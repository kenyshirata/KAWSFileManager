// Verifica as traduções: toda chave usada no código (t('...'), data-i18n no
// HTML, rótulos de tema etc.) precisa existir em cada src/i18n/locales/*.js,
// com os mesmos {parâmetros}. Uso: npm run check:i18n
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const read = (p) => fs.readFileSync(path.join(SRC, p), 'utf8');
const unescape = (s) => s.replace(/\\'/g, "'");
const keys = new Set();
const LIT = "'((?:[^'\\\\]|\\\\.)*)'";

const FILES = [
  'renderer/app.js', 'renderer/layout.js', 'renderer/panel.js', 'renderer/settings-dialog.js',
  'main/main.js', 'main/s3.js', 'main/store.js', 'main/updater.js',
];
// tabelas de rótulos traduzidos com t(TABELA[id]): [['id', 'Rótulo', ...]] ou { id: 'Rótulo' }
const TABLES = ['PANEL_TABS', 'TASK_FILTERS', 'SETTINGS_SECTIONS', 'TASK_STATUS', 'PERMISSION_LABEL', 'LOG_LEVEL'];

for (const f of FILES) {
  const s = read(f);
  for (const m of s.matchAll(new RegExp(`\\bt\\(${LIT}`, 'g'))) keys.add(unescape(m[1]));
  if (f === 'main/s3.js') {
    const i = s.indexOf('const ERROR_MESSAGES');
    for (const m of s.slice(i, s.indexOf('};', i)).matchAll(new RegExp(`:\\s*${LIT}`, 'g'))) keys.add(unescape(m[1]));
  }
  for (const name of TABLES) {
    const m = s.match(new RegExp(`const ${name} = ([\\[{][\\s\\S]*?)[\\]}];`));
    if (m) for (const mm of m[1].matchAll(/(?:\['\w+', |\w+: )'([^']+)'/g)) keys.add(mm[1]);
  }
  if (f === 'renderer/app.js') {
    for (const m of s.matchAll(/\['\d+', '([^']+)'\]/g)) keys.add(m[1]);
  }
}
const html = read('renderer/index.html');
for (const m of html.matchAll(/data-i18n-(?:title|placeholder)="([^"]+)"/g)) keys.add(m[1]);
for (const m of html.matchAll(/data-i18n(?=[\s>])[^>]*>([^<]+)</g)) keys.add(m[1].trim());
for (const m of read('renderer/theme.js').matchAll(/label: '([^']+)'/g)) keys.add(m[1]);

const params = (s) => [...s.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort().join();
let problems = 0;
for (const file of fs.readdirSync(path.join(SRC, 'i18n', 'locales'))) {
  const dict = require(path.join(SRC, 'i18n', 'locales', file));
  for (const k of keys) {
    if (!(k in dict)) {
      console.log(`${file}: falta "${k}"`);
      problems++;
    } else if (params(k) !== params(dict[k])) {
      console.log(`${file}: parâmetros diferentes em "${k}"`);
      problems++;
    }
  }
  for (const k of Object.keys(dict)) if (!keys.has(k)) console.log(`${file}: chave sem uso "${k}"`);
}
console.log(problems ? `${problems} problema(s).` : `OK: ${keys.size} textos traduzidos em todos os idiomas.`);
process.exit(problems ? 1 : 0);
