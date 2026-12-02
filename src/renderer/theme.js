'use strict';

// Carregado no <head> para aplicar o tema antes do primeiro paint.
// O atributo data-theme sempre recebe o tema efetivo (nunca "system").
(() => {
  const THEMES = [
    { id: 'system', label: 'Sistema' },
    { id: 'dark', label: 'Escuro (padrão)' },
    { id: 'light', label: 'Claro' },
    { id: 'midnight', label: 'Meia-noite' },
    { id: 'graphite', label: 'Grafite' },
    { id: 'paper', label: 'Papel' },
    { id: 'contrast', label: 'Alto contraste' },
  ];

  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const listeners = new Set();
  let current = (window.api && window.api.settings && window.api.settings.theme) || 'dark';
  if (!THEMES.some((t) => t.id === current)) current = 'dark';

  const effective = () => (current === 'system' ? (media.matches ? 'dark' : 'light') : current);

  function apply() {
    document.documentElement.dataset.theme = effective();
    listeners.forEach((fn) => fn(current));
  }

  media.addEventListener('change', () => {
    if (current === 'system') apply();
  });

  window.Theme = {
    list: THEMES,
    get: () => current,
    effective,
    async set(id) {
      if (id === current) return;
      const prev = current;
      current = id;
      apply();
      try {
        await window.api.setTheme(id);
      } catch (err) {
        current = prev;
        apply();
        throw err;
      }
    },
    onChange: (fn) => listeners.add(fn),
  };

  apply();
})();
