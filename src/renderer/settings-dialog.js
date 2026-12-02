'use strict';

// Janela de Configurações com seções: Aparência (tema), Idioma e Atualizações.
// Carregado antes de app.js; usa os globais de app.js só quando chamado.

const SETTINGS_SECTIONS = [
  ['appearance', 'Aparência'],
  ['language', 'Idioma'],
  ['updates', 'Atualizações'],
];

let settingsView = null; // { go(section), render() } enquanto a janela está aberta

function themeGrid(onPick) {
  return el('div', { class: 'theme-grid' }, Theme.list.map((th) => {
    const active = Theme.get() === th.id;
    return el('button', {
      type: 'button',
      class: `theme-card${active ? ' active' : ''}`,
      'aria-pressed': String(active),
      onclick: () => Theme.set(th.id).then(onPick, (err) => toast(err.message, 'error')),
    },
    themePreview(th.id),
    el('div', { class: 'theme-name' }, t(th.label), active ? el('span', { class: 'check-mark' }, '✓') : null));
  }));
}

function languageList() {
  const ids = ['system', ...I18n.languages.map((l) => l.id)];
  return el('div', { class: 'lang-list', role: 'listbox' }, ids.map((id) => {
    const active = I18n.pref() === id;
    return el('button', {
      type: 'button',
      role: 'option',
      class: `lang-option${active ? ' active' : ''}`,
      'aria-selected': String(active),
      onclick: () => setLanguage(id), // a troca redesenha a janela (onLanguageChange)
    },
    el('span', { class: 'lang-name' }, languageName(id)),
    active ? el('span', { class: 'check-mark' }, '✓') : null);
  }));
}

function settingsSection(id, ctx) {
  const head = (title, sub) => [el('h3', { class: 'settings-h' }, title), sub ? el('p', { class: 'settings-sub' }, sub) : null];
  switch (id) {
    case 'appearance':
      return [
        ...head(t('Tema'), t('“Sistema” acompanha o modo claro/escuro do Windows. A escolha é salva automaticamente.')),
        themeGrid(() => ctx.render()),
      ];
    case 'language':
      return [
        ...head(t('Idioma'), t('“Automático” segue o idioma do Windows. A interface muda na hora.')),
        languageList(),
      ];
    case 'updates': {
      const status = el('div', { class: 'update-body' });
      updateState.dialogBody = status;
      renderUpdateDialog();
      const auto = el('input', {
        type: 'checkbox',
        checked: updateState.auto,
        onchange: async (e) => {
          try {
            updateState.auto = await api.update.setAuto(e.target.checked);
          } catch (err) {
            toast(err.message, 'error');
          }
          e.target.checked = updateState.auto;
        },
      });
      const version = el('span', { class: 'settings-version' }, '…');
      api.appInfo().then((info) => {
        version.textContent = info.version || '?';
      }, () => {
        version.textContent = '?';
      });
      return [
        ...head(t('Atualizações')),
        el('dl', { class: 'about-kv settings-kv' },
          el('dt', {}, t('Versão atual')), el('dd', {}, version)),
        el('div', { class: 'settings-box' }, status),
        el('label', { class: 'check settings-check' }, auto, t('Verificar atualizações automaticamente (ao abrir e a cada 6 horas)')),
      ];
    }
    default:
      return [];
  }
}

function openSettings(section = 'appearance', runCheck = true) {
  if (settingsView) {
    settingsView.go(section);
    return Promise.resolve();
  }
  let current = section;
  const title = el('span');
  const nav = el('nav', { class: 'settings-nav', role: 'tablist' });
  const pane = el('div', { class: 'settings-pane' });

  const ctx = {
    render() {
      title.textContent = t('Configurações');
      nav.replaceChildren(...SETTINGS_SECTIONS.map(([id, label]) => el('button', {
        type: 'button',
        role: 'tab',
        class: `settings-tab${id === current ? ' active' : ''}`,
        'aria-selected': String(id === current),
        onclick: () => ctx.go(id),
      }, t(label))));
      if (current !== 'updates') updateState.dialogBody = null;
      pane.replaceChildren(...settingsSection(current, ctx).filter(Boolean));
    },
    go(id, check = true) {
      current = SETTINGS_SECTIONS.some(([s]) => s === id) ? id : 'appearance';
      ctx.render();
      if (current === 'updates' && check) maybeCheckUpdates();
    },
  };
  settingsView = ctx;
  ctx.go(current, runCheck);

  return modal({
    title,
    width: 760,
    body: el('div', { class: 'settings' }, nav, pane),
    actions: [{ label: t('Fechar'), primary: true, onClick: () => true }],
  }).then(() => {
    settingsView = null;
    updateState.dialogBody = null;
  });
}

// verifica agora, a menos que já haja algo em andamento ou disponível
function maybeCheckUpdates() {
  if (['disabled', 'checking', 'available', 'downloading', 'downloaded'].includes(updateState.status.state)) return;
  api.update.check().catch((err) => toast(err.message, 'error'));
}
