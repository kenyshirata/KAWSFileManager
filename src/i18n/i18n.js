'use strict';

// Núcleo de idiomas, compartilhado entre o processo principal (require) e a
// interface (<script>). Os textos em português são as próprias chaves: cada
// arquivo em locales/ mapeia "texto em português" -> tradução. Chave ausente
// cai no português. Parâmetros usam {nome}.
(function (root) {
  const SOURCE = 'pt-BR';
  const LANGUAGES = [
    { id: 'pt-BR', name: 'Português (Brasil)' },
    { id: 'en', name: 'English' },
    { id: 'es', name: 'Español' },
    { id: 'fr', name: 'Français' },
    { id: 'de', name: 'Deutsch' },
    { id: 'it', name: 'Italiano' },
    { id: 'ja', name: '日本語' },
    { id: 'ko', name: '한국어' },
    { id: 'zh-CN', name: '简体中文' },
  ];
  const IDS = LANGUAGES.map((l) => l.id);

  // pref: 'system' ou um id; systemLocale: ex. 'pt-BR', 'en-US', 'zh-TW'.
  function resolve(pref, systemLocale) {
    if (pref && pref !== 'system' && IDS.includes(pref)) return pref;
    const loc = String(systemLocale || '').replace('_', '-').toLowerCase();
    const exact = IDS.find((id) => id.toLowerCase() === loc);
    if (exact) return exact;
    const base = loc.split('-')[0];
    if (base === 'zh') return 'zh-CN';
    return IDS.find((id) => id.split('-')[0].toLowerCase() === base) || 'en';
  }

  function format(s, params) {
    if (!params) return s;
    return s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
  }

  function translate(dicts, lang, key, params) {
    const d = lang === SOURCE ? null : dicts[lang];
    return format((d && d[key]) || key, params);
  }

  const api = { SOURCE, LANGUAGES, IDS, resolve, format, translate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.I18nCore = api;
})(this);
