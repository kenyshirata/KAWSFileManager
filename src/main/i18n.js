// Traduções no processo principal (diálogos nativos e mensagens de erro).
const { app } = require('electron');
const core = require('../i18n/i18n');

const dicts = {};
for (const id of core.IDS) {
  if (id !== core.SOURCE) dicts[id] = require(`../i18n/locales/${id}.js`);
}

// settings é carregado sob demanda (settings também usa t()).
const lang = () => core.resolve(require('./settings').get().language, app.getLocale());
const t = (key, params) => core.translate(dicts, lang(), key, params);

module.exports = { t, lang, core };
