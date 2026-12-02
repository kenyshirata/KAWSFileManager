'use strict';

// Carregado no <head>, depois de ../i18n/i18n.js e dos dicionários.
// Expõe window.I18n e window.t. Elementos estáticos do HTML usam:
//   data-i18n             -> textContent (a chave é o texto original)
//   data-i18n-title       -> atributo title
//   data-i18n-placeholder -> atributo placeholder
(() => {
  const core = window.I18nCore;
  const dicts = () => window.KAWS_LOCALES || {};
  const settings = (window.api && window.api.settings) || {};
  const listeners = new Set();
  const systemLocale = settings.systemLocale || navigator.language;
  let pref = settings.language || 'system';
  let lang = core.resolve(pref, systemLocale);

  const t = (key, params) => core.translate(dicts(), lang, key, params);

  function applyDom(root = document) {
    root.querySelectorAll('[data-i18n]').forEach((n) => {
      if (!n.dataset.i18nKey) n.dataset.i18nKey = n.textContent.trim();
      n.textContent = t(n.dataset.i18nKey);
    });
    for (const attr of ['title', 'placeholder']) {
      root.querySelectorAll(`[data-i18n-${attr}]`).forEach((n) => {
        const key = n.getAttribute(`data-i18n-${attr}`) || n.getAttribute(attr);
        n.setAttribute(`data-i18n-${attr}`, key);
        n.setAttribute(attr, t(key));
      });
    }
  }

  function applyLang() {
    document.documentElement.lang = lang;
    if (document.body) applyDom();
  }

  window.I18n = {
    languages: core.LANGUAGES,
    pref: () => pref,
    lang: () => lang,
    // locale para Intl (datas, números, ordenação)
    locale: () => lang,
    systemLang: () => core.resolve('system', systemLocale),
    t,
    applyDom,
    async set(id) {
      if (id === pref) return;
      await window.api.setLanguage(id);
      pref = id;
      lang = core.resolve(pref, systemLocale);
      applyLang();
      listeners.forEach((fn) => fn(lang));
    },
    onChange: (fn) => listeners.add(fn),
  };
  window.t = t;

  document.documentElement.lang = lang;
})();
