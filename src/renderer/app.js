'use strict';

// `api` é exposto pelo preload (window.api).
const $ = (s) => document.querySelector(s);

// ------------------------------------------------------------ helpers

function el(tag, props, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || (v === false && !(k in n))) continue;
    if (k === 'class') n.className = v;
    else if (k === 'style') n.style.cssText = v; // CSSOM: permitido pela CSP
    else if (k === 'html') n.innerHTML = v; // somente para ícones estáticos
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
    else if (typeof v !== 'string' && k in n) n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return n;
}

const ICONS = {
  folder: '<svg viewBox="0 0 24 24"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h3.6c.6 0 1.2.24 1.6.66L12.1 6H18.5A2.5 2.5 0 0 1 21 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M6.5 2h7.3c.5 0 1 .2 1.4.6l4.2 4.2c.4.4.6.9.6 1.4V20a2 2 0 0 1-2 2h-11.5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm7 1.8V8h4.2z"/></svg>',
  bucket: '<svg viewBox="0 0 24 24"><path d="M12 2c5 0 9 1.6 9 3.5 0 .1 0 .2-.1.4l-2.2 14.3C18.4 21.3 15.5 22 12 22s-6.4-.7-6.7-1.8L3.1 5.9C3 5.7 3 5.6 3 5.5 3 3.6 7 2 12 2zm0 2C8 4 5.2 5 5.2 5.5S8 7 12 7s6.8-1 6.8-1.5S16 4 12 4z"/></svg>',
  external: '<svg viewBox="0 0 24 24"><path d="M12 2c5 0 9 1.6 9 3.5v4.2a6.5 6.5 0 0 0-9.8 8.9 6.5 6.5 0 0 0 .9 3.4H12c-3.5 0-6.4-.7-6.7-1.8L3.1 5.9C3 5.7 3 5.6 3 5.5 3 3.6 7 2 12 2zm5.5 10a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm-.6 2v1.9H15v1.2h1.9V19h1.2v-1.9H20v-1.2h-1.9V14z"/></svg>',
  account: '<svg viewBox="0 0 24 24"><path d="M14 2a6 6 0 0 1 1.3 11.9L14 15.2V17h-2v2h-2v2l-1 1H4a1 1 0 0 1-1-1v-3.6l6.6-6.6A6 6 0 0 1 14 2zm2 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg>',
  up: '<svg viewBox="0 0 24 24"><path d="M12 4l6 6h-4v9h-4v-9H6z"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 20l-6-6h4V5h4v9h4z"/></svg>',
};
const icon = (name, cls = name) => el('span', { class: `icon ${cls}`, html: ICONS[name] });

const REGIONS = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'ca-west-1', 'mx-central-1',
  'sa-east-1', 'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-central-1', 'eu-central-2', 'eu-north-1',
  'eu-south-1', 'eu-south-2', 'af-south-1', 'me-south-1', 'me-central-1', 'il-central-1',
  'ap-south-1', 'ap-south-2', 'ap-east-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-southeast-3',
  'ap-southeast-4', 'ap-southeast-5', 'ap-northeast-1', 'ap-northeast-2', 'ap-northeast-3',
];

function formatSize(n) {
  if (n == null) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i === 0 ? v : v.toFixed(v < 10 ? 2 : 1)} ${units[i]}`;
}

const formatDate = (iso) => (iso ? new Date(iso).toLocaleString(I18n.locale()) : '');
const formatNum = (n) => Number(n || 0).toLocaleString(I18n.locale());

function toast(message, type = 'info', timeout = 4500) {
  const n = el('div', { class: `toast ${type}` }, message);
  $('#toast-root').append(n);
  setTimeout(() => n.remove(), timeout);
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

// ------------------------------------------------------------ modal

let modalOpen = 0;

function modal({ title, body, actions, width, bind }) {
  return new Promise((resolve) => {
    const msg = el('div', { class: 'message error', hidden: true });
    const ctx = {
      error(text) {
        msg.className = 'message error';
        msg.textContent = text;
        msg.hidden = !text;
      },
      info(text, kind = 'info') {
        msg.className = `message ${kind}`;
        msg.textContent = text;
        msg.hidden = !text;
      },
      close: (v) => close(v),
    };
    if (bind) bind(ctx);
    const buttons = actions.map((a) => {
      const b = el('button', {
        type: 'button',
        class: ['btn', a.primary && 'primary', a.danger && 'danger solid', a.left && 'left'].filter(Boolean).join(' '),
      }, a.label);
      b.addEventListener('click', async () => {
        if (!a.onClick) return close(a.value ?? null);
        ctx.error('');
        buttons.forEach((x) => (x.disabled = true));
        try {
          const r = await a.onClick(ctx);
          if (r !== false && r !== undefined) close(r);
        } catch (err) {
          ctx.error(err.message);
        } finally {
          buttons.forEach((x) => (x.disabled = false));
        }
      });
      b._primary = !!a.primary;
      return b;
    });

    const dlg = el('div', { class: 'modal', style: width ? `width:${width}px` : null },
      el('h2', {}, title),
      el('div', { class: 'modal-body' }, body, msg),
      el('div', { class: 'modal-actions' }, buttons));
    const overlay = el('div', { class: 'overlay' }, dlg);
    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) close(null);
    });
    const onKey = (e) => {
      if (e.key === 'Escape') close(null);
      if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
        e.preventDefault();
        const p = buttons.find((b) => b._primary);
        if (p && !p.disabled) p.click();
      }
    };
    dlg.addEventListener('keydown', onKey);
    document.addEventListener('keydown', escOnly);
    function escOnly(e) {
      if (e.key === 'Escape') close(null);
    }
    let closed = false;
    function close(v) {
      if (closed) return;
      closed = true;
      modalOpen--;
      document.removeEventListener('keydown', escOnly);
      overlay.remove();
      resolve(v);
    }
    modalOpen++;
    $('#modal-root').append(overlay);
    const first = dlg.querySelector('input:not([type=checkbox]), select, textarea');
    if (first) setTimeout(() => first.focus(), 0);
  });
}

function field(label, input, hint) {
  return el('div', { class: 'field' }, el('label', {}, label), input, hint ? el('div', { class: 'hint' }, hint) : null);
}

function confirmDialog(title, message, { danger = false, okLabel = t('Confirmar') } = {}) {
  return modal({
    title,
    body: el('div', {}, message),
    actions: [
      { label: t('Cancelar'), value: false },
      { label: okLabel, primary: !danger, danger, value: true, onClick: () => true },
    ],
  }).then(Boolean);
}

function promptDialog(title, label, value = '', { hint, okLabel = 'OK', select } = {}) {
  const input = el('input', { class: 'input', value });
  setTimeout(() => {
    if (select) input.setSelectionRange(select[0], select[1]);
  }, 10);
  return modal({
    title,
    body: field(label, input, hint),
    actions: [
      { label: t('Cancelar') },
      {
        label: okLabel,
        primary: true,
        onClick: () => {
          const v = input.value.trim();
          if (!v) throw new Error(t('Campo obrigatório.'));
          return v;
        },
      },
    ],
  });
}

// ------------------------------------------------------------ state

const state = {
  accounts: [],
  accountId: null,
  owned: [],
  external: [],
  ownedError: null,
  bucketsLoading: false,
  bucket: null, // { name, external, rootPrefix }
  prefix: '',
  folders: [],
  files: [],
  nextToken: null,
  autoLoading: false, // buscando todas as páginas (pode ser interrompido)
  loading: false,
  error: null,
  selected: new Set(),
  anchor: null,
  filter: '',
  bucketFilter: '',
  sort: { key: 'name', dir: 1 },
  transfers: new Map(),
};
let loadSeq = 0;

const currentAccount = () => state.accounts.find((a) => a.id === state.accountId) || null;

// Resultado filtrado/ordenado em cache: pastas grandes têm dezenas de milhares
// de objetos e rows() é chamado a cada clique. As listas nunca são alteradas
// no lugar (sempre substituídas), então comparar referências basta.
let rowsCache = null;

function rows() {
  const key = [state.folders, state.files, state.filter, state.sort.key, state.sort.dir];
  if (rowsCache && rowsCache.key.every((v, i) => v === key[i])) return rowsCache.value;
  rowsCache = { key, value: computeRows() };
  return rowsCache.value;
}

const collators = new Map();
function collator(baseOnly) {
  const id = `${I18n.locale()}|${baseOnly}`;
  if (!collators.has(id)) {
    collators.set(id, new Intl.Collator(I18n.locale(), baseOnly ? { numeric: true, sensitivity: 'base' } : { numeric: true }));
  }
  return collators.get(id);
}

function computeRows() {
  const f = state.filter.toLowerCase();
  const folders = state.folders
    .filter((x) => !f || x.name.toLowerCase().includes(f))
    .map((x) => ({ type: 'folder', key: x.prefix, name: x.name }));
  const files = state.files
    .filter((x) => !f || x.name.toLowerCase().includes(f))
    .map((x) => ({ type: 'file', ...x }));
  const { key, dir } = state.sort;
  // Collator reaproveitado: localeCompare com locale cria um a cada chamada.
  const coll = collator(true);
  const cmp = (a, b) => {
    const va = a[key] ?? '';
    const vb = b[key] ?? '';
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return coll.compare(String(va), String(vb)) * dir;
  };
  if (key === 'name') folders.sort(cmp);
  else {
    const byName = collator(false);
    folders.sort((a, b) => byName.compare(a.name, b.name));
  }
  files.sort(cmp);
  return [...folders, ...files];
}

const selectedRows = () => rows().filter((r) => state.selected.has(r.key));

// ------------------------------------------------------------ accounts

async function loadAccounts(selectId) {
  try {
    state.accounts = await api.accounts.list();
  } catch (err) {
    toast(err.message, 'error');
    state.accounts = [];
  }
  const wanted = selectId || state.accountId || localStorage.getItem('lastAccount');
  const exists = state.accounts.some((a) => a.id === wanted);
  const next = exists ? wanted : state.accounts[0]?.id || null;
  if (next !== state.accountId) selectAccount(next);
  else {
    renderAccounts();
    renderBuckets();
  }
}

function selectAccount(id) {
  state.accountId = id;
  if (id) localStorage.setItem('lastAccount', id);
  state.bucket = null;
  state.prefix = '';
  state.folders = [];
  state.files = [];
  state.selected.clear();
  state.owned = [];
  state.external = [];
  state.ownedError = null;
  renderAccounts();
  renderBuckets();
  renderObjects();
  if (id) loadBuckets();
}

function renderAccounts() {
  const list = $('#account-list');
  list.replaceChildren();
  if (!state.accounts.length) {
    list.append(el('li', { class: 'side-note' }, t('Nenhuma conta cadastrada. Clique em + para adicionar.')));
    return;
  }
  for (const a of state.accounts) {
    const sub = a.endpoint ? hostOf(a.endpoint) : a.region;
    list.append(
      el('li', {
        class: `side-item ${a.id === state.accountId ? 'active' : ''}`,
        title: `${a.name}\n${a.accessKeyId}`,
        onclick: () => a.id !== state.accountId && selectAccount(a.id),
        oncontextmenu: (e) => {
          e.preventDefault();
          showMenu(e, [
            { label: t('Editar conta…'), onClick: () => editAccount(a) },
            { label: t('Copiar Access Key ID'), onClick: () => copyText(a.accessKeyId) },
            '-',
            { label: t('Remover conta'), danger: true, onClick: () => deleteAccount(a) },
          ]);
        },
      },
      icon('account'),
      el('div', { class: 'side-text' },
        el('div', { class: 'side-title' }, a.name),
        el('div', { class: 'side-sub' }, `${maskKey(a.accessKeyId)} · ${sub}`)),
      el('span', { class: 'side-tools' },
        el('button', { class: 'icon-btn', title: t('Editar'), onclick: (e) => { e.stopPropagation(); editAccount(a); } }, '✎'),
        el('button', { class: 'icon-btn', title: t('Remover'), onclick: (e) => { e.stopPropagation(); deleteAccount(a); } }, '×')))
    );
  }
}

const maskKey = (k) => (k && k.length > 8 ? `${k.slice(0, 4)}…${k.slice(-4)}` : k);

function editAccount(existing) {
  const a = existing || {};
  const isEdit = !!existing;
  const name = el('input', { class: 'input', value: a.name || '', placeholder: t('Ex.: Produção, Cliente X') });
  const akid = el('input', { class: 'input', value: a.accessKeyId || '', placeholder: 'AKIA…', spellcheck: false });
  const secret = el('input', {
    class: 'input',
    type: 'password',
    spellcheck: false,
    placeholder: isEdit ? t('•••••••• (deixe em branco para manter)') : 'Secret Access Key',
  });
  const reveal = el('button', {
    type: 'button',
    class: 'btn ghost small reveal',
    onclick: () => {
      secret.type = secret.type === 'password' ? 'text' : 'password';
      reveal.textContent = secret.type === 'password' ? t('Mostrar') : t('Ocultar');
    },
  }, t('Mostrar'));
  const token = el('textarea', {
    rows: 3,
    spellcheck: false,
    placeholder: a.hasSessionToken ? t('(token salvo — deixe em branco para manter)') : t('Opcional — para credenciais temporárias (STS)'),
  });
  const clearToken = el('input', { type: 'checkbox' });
  const region = el('input', { class: 'input', value: a.region || 'us-east-1', list: 'regions', spellcheck: false });
  const endpoint = el('input', {
    class: 'input',
    value: a.endpoint || '',
    placeholder: t('https://s3.exemplo.com (opcional)'),
    spellcheck: false,
  });
  const pathStyle = el('input', { type: 'checkbox', checked: !!a.forcePathStyle });

  const collect = () => ({
    id: a.id,
    name: name.value,
    accessKeyId: akid.value,
    secretAccessKey: secret.value,
    sessionToken: token.value,
    clearSessionToken: clearToken.checked,
    region: region.value,
    endpoint: endpoint.value,
    forcePathStyle: pathStyle.checked,
  });

  const advanced = el('details', { open: !!(a.endpoint || a.hasSessionToken || a.forcePathStyle) },
    el('summary', {}, t('Opções avançadas (Session Token, endpoint compatível com S3)')),
    el('div', { class: 'modal-body', style: 'padding:12px 0 0' },
      field('Session Token', token),
      a.hasSessionToken ? el('label', { class: 'check' }, clearToken, t('Remover session token salvo')) : null,
      field(t('Endpoint customizado'), endpoint, t('Para MinIO, Cloudflare R2, Wasabi, DigitalOcean Spaces, Backblaze B2 etc. Deixe vazio para AWS.')),
      el('label', { class: 'check' }, pathStyle, t('Forçar path-style (endpoint/bucket/chave)'))));

  const body = el('div', { class: 'modal-body', style: 'padding:0' },
    field(t('Nome da conta'), name),
    field('Access Key ID', akid),
    field('Secret Access Key', el('div', { class: 'input-wrap' }, secret, reveal),
      t('Armazenada criptografada no seu computador (Windows DPAPI via Electron safeStorage).')),
    field(t('Região padrão'), region),
    advanced);

  return modal({
    title: isEdit ? t('Editar conta') : t('Nova conta AWS'),
    width: 540,
    body,
    actions: [
      {
        label: t('Testar conexão'),
        left: true,
        onClick: async (ctx) => {
          ctx.info(t('Testando…'));
          const r = await api.accounts.test(collect());
          ctx.info(r.message, 'ok');
          return false;
        },
      },
      { label: t('Cancelar') },
      {
        label: t('Salvar'),
        primary: true,
        onClick: async () => {
          const saved = await api.accounts.save(collect());
          toast(t('Conta "{name}" salva.', { name: saved.name }), 'ok');
          if (isEdit && saved.id === state.accountId) {
            await loadAccounts(saved.id);
            loadBuckets();
          } else {
            await loadAccounts(saved.id);
          }
          return true;
        },
      },
    ],
  });
}

async function deleteAccount(a) {
  const ok = await confirmDialog(t('Remover conta'), t('Remover a conta "{name}" deste aplicativo? Nada será apagado na AWS.', { name: a.name }), {
    danger: true,
    okLabel: t('Remover'),
  });
  if (!ok) return;
  try {
    await api.accounts.remove(a.id);
    if (state.accountId === a.id) state.accountId = null;
    await loadAccounts();
    toast(t('Conta removida.'), 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ------------------------------------------------------------ buckets

async function loadBuckets() {
  const id = state.accountId;
  if (!id) return;
  state.bucketsLoading = true;
  renderBuckets();
  try {
    const r = await api.s3.listBuckets(id);
    if (id !== state.accountId) return;
    state.owned = r.owned;
    state.external = r.external;
    state.ownedError = r.ownedError;
  } catch (err) {
    if (id !== state.accountId) return;
    state.ownedError = err.message;
  } finally {
    if (id === state.accountId) {
      state.bucketsLoading = false;
      renderBuckets();
    }
  }
}

function renderBuckets() {
  const list = $('#bucket-list');
  const ext = $('#external-list');
  list.replaceChildren();
  ext.replaceChildren();
  const hasAcc = !!state.accountId;
  $('#btn-create-bucket').disabled = !hasAcc;
  $('#btn-refresh-buckets').disabled = !hasAcc;
  $('#btn-add-external').disabled = !hasAcc;
  if (!hasAcc) {
    list.append(el('div', { class: 'side-note' }, t('Selecione ou cadastre uma conta.')));
    return;
  }
  const f = state.bucketFilter.toLowerCase();
  if (state.bucketsLoading) {
    list.append(el('div', { class: 'side-note' }, el('span', { class: 'spinner' }), ' ', t('Carregando…')));
  } else if (state.ownedError) {
    list.append(el('div', { class: 'side-note error', title: state.ownedError }, t('Não foi possível listar buckets: {error}', { error: state.ownedError })));
  } else {
    const owned = state.owned.filter((b) => !f || b.name.toLowerCase().includes(f));
    if (!owned.length) list.append(el('div', { class: 'side-note' }, state.owned.length ? t('Nenhum resultado.') : t('Nenhum bucket.')));
    for (const b of owned) {
      list.append(
        el('div', {
          class: `side-item ${isActiveBucket(b.name, false) ? 'active' : ''}`,
          title: `${b.name}${b.region ? `\n${t('Região: {region}', { region: b.region })}` : ''}${b.creationDate ? `\n${t('Criado em {date}', { date: formatDate(b.creationDate) })}` : ''}`,
          onclick: () => selectBucket(b.name, null),
          oncontextmenu: (e) => {
            e.preventDefault();
            showMenu(e, [
              { label: t('Abrir'), onClick: () => selectBucket(b.name, null) },
              { label: t('Copiar nome'), onClick: () => copyText(b.name) },
              { label: t('Copiar ARN'), onClick: () => copyText(`arn:aws:s3:::${b.name}`) },
              '-',
              { label: t('Excluir bucket…'), danger: true, onClick: () => deleteBucket(b.name) },
            ]);
          },
        },
        icon('bucket'),
        el('div', { class: 'side-text' }, el('div', { class: 'side-title' }, b.name)))
      );
    }
  }

  const externals = state.external.filter((b) => !f || b.name.toLowerCase().includes(f) || (b.label || '').toLowerCase().includes(f));
  if (!externals.length) {
    ext.append(el('div', { class: 'side-note' },
      state.external.length ? t('Nenhum resultado.') : t('Buckets de outras contas ou sem permissão de listagem. Clique em + para adicionar.')));
  }
  for (const b of externals) {
    ext.append(
      el('div', {
        class: `side-item ${isActiveBucket(b.name, true) ? 'active' : ''}`,
        title: `${b.name}${b.prefix ? `/${b.prefix}` : ''}${b.region ? `\n${t('Região: {region}', { region: b.region })}` : ''}`,
        onclick: () => selectBucket(b.name, b),
        oncontextmenu: (e) => {
          e.preventDefault();
          showMenu(e, [
            { label: t('Abrir'), onClick: () => selectBucket(b.name, b) },
            { label: t('Editar…'), onClick: () => editExternal(b) },
            { label: t('Copiar S3 URI'), onClick: () => copyText(`s3://${b.name}/${b.prefix || ''}`) },
            '-',
            { label: t('Remover da lista'), danger: true, onClick: () => removeExternal(b) },
          ]);
        },
      },
      icon('external'),
      el('div', { class: 'side-text' },
        el('div', { class: 'side-title' }, b.label || b.name),
        el('div', { class: 'side-sub' }, [b.label ? b.name : null, b.prefix ? `/${b.prefix}` : null, b.region || null].filter(Boolean).join(' · ') || 'external')),
      el('span', { class: 'side-tools' },
        el('button', { class: 'icon-btn', title: t('Editar'), onclick: (e) => { e.stopPropagation(); editExternal(b); } }, '✎'),
        el('button', { class: 'icon-btn', title: t('Remover da lista'), onclick: (e) => { e.stopPropagation(); removeExternal(b); } }, '×')))
    );
  }
}

const isActiveBucket = (name, external) =>
  state.bucket && state.bucket.name === name && state.bucket.external === external;

function selectBucket(name, ext) {
  state.bucket = { name, external: !!ext, rootPrefix: ext?.prefix || '' };
  renderBuckets();
  navigate(state.bucket.rootPrefix);
}

function editExternal(existing) {
  const b = existing || {};
  const name = el('input', {
    class: 'input',
    value: b.name || '',
    placeholder: t('meu-bucket ou s3://meu-bucket/pasta/'),
    spellcheck: false,
    disabled: !!existing,
  });
  const label = el('input', { class: 'input', value: b.label || '', placeholder: t('Opcional') });
  const region = el('input', { class: 'input', value: b.region || '', list: 'regions', placeholder: t('Detectar automaticamente'), spellcheck: false });
  const prefix = el('input', { class: 'input', value: b.prefix || '', placeholder: t('Opcional — ex.: equipe/dados/'), spellcheck: false });
  return modal({
    title: existing ? t('Editar bucket externo') : t('Adicionar bucket externo'),
    width: 500,
    body: el('div', { class: 'modal-body', style: 'padding:0' },
      el('div', { class: 'message info' },
        t('Use para buckets de outras contas AWS (compartilhados via bucket policy) ou quando suas credenciais não têm permissão s3:ListAllMyBuckets.')),
      field('Bucket', name, t('Aceita nome, s3://bucket/prefixo ou ARN.')),
      field(t('Apelido'), label),
      el('div', { class: 'row' }, field(t('Região'), region), field(t('Prefixo inicial'), prefix, t('Útil quando o acesso é restrito a uma pasta.')))),
    actions: [
      { label: t('Cancelar') },
      {
        label: existing ? t('Salvar') : t('Adicionar'),
        primary: true,
        onClick: async () => {
          const acc = await api.external.add(state.accountId, {
            name: name.value,
            label: label.value,
            region: region.value,
            prefix: prefix.value,
          });
          state.external = acc.externalBuckets;
          renderBuckets();
          toast(t('Bucket externo salvo.'), 'ok');
          return true;
        },
      },
    ],
  });
}

async function removeExternal(b) {
  const ok = await confirmDialog(t('Remover bucket externo'), t('Remover "{name}" da lista? O bucket não será alterado.', { name: b.name }), {
    okLabel: t('Remover'),
    danger: true,
  });
  if (!ok) return;
  try {
    const acc = await api.external.remove(state.accountId, b.name);
    state.external = acc.externalBuckets;
    if (isActiveBucket(b.name, true)) {
      state.bucket = null;
      renderObjects();
    }
    renderBuckets();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function createBucket() {
  const acc = currentAccount();
  if (!acc) return;
  const name = el('input', { class: 'input', placeholder: t('nome-do-bucket'), spellcheck: false });
  const region = el('input', { class: 'input', value: acc.region, list: 'regions', spellcheck: false });
  return modal({
    title: t('Criar bucket'),
    body: el('div', { class: 'modal-body', style: 'padding:0' },
      field(t('Nome'), name, t('3–63 caracteres: letras minúsculas, números, hífens e pontos. Nomes são globais.')),
      field(t('Região'), region)),
    actions: [
      { label: t('Cancelar') },
      {
        label: t('Criar'),
        primary: true,
        onClick: async () => {
          const n = name.value.trim();
          if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(n)) throw new Error(t('Nome de bucket inválido.'));
          await api.s3.createBucket(state.accountId, n, region.value.trim());
          toast(t('Bucket "{name}" criado.', { name: n }), 'ok');
          await loadBuckets();
          selectBucket(n, null);
          return true;
        },
      },
    ],
  });
}

async function deleteBucket(name) {
  const input = el('input', { class: 'input', placeholder: name, spellcheck: false });
  const ok = await modal({
    title: t('Excluir bucket'),
    body: el('div', { class: 'modal-body', style: 'padding:0' },
      el('div', {}, t('O bucket precisa estar vazio. Esta ação não pode ser desfeita.')),
      field(t('Digite "{name}" para confirmar', { name }), input)),
    actions: [
      { label: t('Cancelar') },
      {
        label: t('Excluir bucket'),
        danger: true,
        onClick: async () => {
          if (input.value.trim() !== name) throw new Error(t('O nome digitado não confere.'));
          await api.s3.deleteBucket(state.accountId, name);
          return true;
        },
      },
    ],
  });
  if (!ok) return;
  toast(t('Bucket "{name}" excluído.', { name }), 'ok');
  if (isActiveBucket(name, false)) {
    state.bucket = null;
    renderObjects();
  }
  loadBuckets();
}

// ------------------------------------------------------------ objects

function navigate(prefix) {
  state.prefix = prefix;
  state.selected.clear();
  state.anchor = null;
  state.filter = '';
  $('#object-filter').value = '';
  $('#drop-zone').scrollTop = 0;
  loadObjects();
}

// Ao abrir uma pasta (ou atualizar) busca todas as páginas automaticamente;
// o usuário pode parar a qualquer momento (botão "Parar" ou Esc). Depois de
// parar, chegar ao fim da rolagem carrega a próxima página (append = true).
const RENDER_THROTTLE_MS = 700;
let lastAutoRender = 0;

async function loadObjects(append = false) {
  if (!state.bucket) return renderObjects();
  if (append && (state.loading || !state.nextToken)) return;
  const seq = ++loadSeq;
  const { name } = state.bucket;
  state.loading = true;
  state.autoLoading = !append;
  state.error = null;
  if (!append) {
    state.folders = [];
    state.files = [];
    state.nextToken = null;
  }
  renderObjects();
  let token = append ? state.nextToken : null;
  try {
    for (;;) {
      const r = await api.s3.listObjects(state.accountId, name, state.prefix, token);
      if (seq !== loadSeq) return; // navegou, atualizou ou parou
      state.folders = state.folders.concat(r.folders);
      state.files = state.files.concat(r.files);
      state.nextToken = token = r.nextToken;
      if (!token || !state.autoLoading) break;
      const now = performance.now();
      if (now - lastAutoRender > RENDER_THROTTLE_MS) {
        lastAutoRender = now;
        renderObjects();
      } else {
        renderLoadProgress();
      }
    }
  } catch (err) {
    if (seq !== loadSeq) return;
    // erro depois de já ter itens: mantém o que veio e avisa
    if (state.files.length || state.folders.length) toast(t('Carregamento interrompido: {error}', { error: err.message }), 'error');
    else state.error = err.message;
  } finally {
    if (seq === loadSeq) {
      state.loading = false;
      state.autoLoading = false;
      renderObjects();
      maybeLoadMore();
    }
  }
}

function stopLoading() {
  if (!state.autoLoading) return;
  loadSeq++; // descarta a página em andamento; nextToken continua válido
  state.loading = false;
  state.autoLoading = false;
  renderObjects();
  const n = state.files.length + state.folders.length;
  toast(t('Carregamento parado em {n} itens. Role até o fim para carregar mais.', { n: formatNum(n) }), 'info', 4000);
}

function renderLoadProgress() {
  const banner = $('#load-banner');
  banner.hidden = !(state.bucket && state.autoLoading);
  if (banner.hidden) return;
  const n = state.files.length + state.folders.length;
  $('#load-banner-text').textContent = n
    ? t('Carregando todos os objetos… {n} itens até agora', { n: formatNum(n) })
    : t('Carregando objetos…');
}

// Rolagem infinita: perto do fim da lista (ou se a lista nem enche a tela),
// busca a próxima página.
function maybeLoadMore() {
  if (!state.bucket || state.loading || !state.nextToken || state.error) return;
  const zone = $('#drop-zone');
  if (zone.scrollTop + zone.clientHeight >= zone.scrollHeight - 300) loadObjects(true);
}

function renderBreadcrumb() {
  const bc = $('#breadcrumb');
  bc.replaceChildren();
  if (!state.bucket) {
    bc.append(el('span', { class: 'crumb-sep' }, state.accountId ? t('Selecione um bucket') : t('Cadastre uma conta para começar')));
    return;
  }
  bc.append(el('button', { class: 'crumb root', onclick: () => navigate('') }, state.bucket.name));
  const parts = state.prefix.split('/').filter(Boolean);
  let acc = '';
  for (const p of parts) {
    acc += `${p}/`;
    const target = acc;
    bc.append(el('span', { class: 'crumb-sep' }, '/'), el('button', { class: 'crumb', onclick: () => navigate(target) }, p));
  }
}

function renderObjects() {
  let list = [];
  renderBreadcrumb();
  const body = $('#object-body');
  const empty = $('#empty-state');
  // Com lista, renderVisibleRows troca o conteúdo de uma vez; esvaziar antes
  // faria o navegador zerar a rolagem (perdendo a posição na rolagem infinita).
  const clearRows = () => {
    body.replaceChildren();
    rowEls.clear();
    VIRTUAL.list = [];
  };
  empty.className = 'empty';
  empty.replaceChildren();
  empty.hidden = true;

  // indicador de ordenação
  document.querySelectorAll('th.sortable').forEach((th) => {
    th.querySelector('.arrow')?.remove();
    if (th.dataset.sort === state.sort.key) th.append(el('span', { class: 'arrow' }, state.sort.dir > 0 ? '▲' : '▼'));
  });

  if (!state.bucket) {
    clearRows();
    empty.hidden = false;
    empty.append(
      el('h3', {}, state.accountId ? t('Nenhum bucket selecionado') : t('Bem-vindo ao KAWS File Manager')),
      el('div', {}, state.accountId
        ? t('Escolha um bucket na barra lateral ou adicione um bucket externo.')
        : t('Adicione uma conta com Access Key ID e Secret Access Key para começar.')),
      state.accountId ? null : el('p', {}, el('button', { class: 'btn primary', onclick: () => editAccount() }, t('Adicionar conta')))
    );
  } else if (state.error) {
    clearRows();
    empty.hidden = false;
    empty.className = 'empty error';
    empty.append(el('h3', {}, t('Erro ao listar objetos')), el('div', {}, state.error));
  } else {
    list = rows();
    if (VIRTUAL.list !== list) VIRTUAL.list = list;
    renderVisibleRows(true);
    if (!list.length && !state.loading) {
      empty.hidden = false;
      empty.append(
        el('h3', {}, state.filter ? t('Nenhum item corresponde ao filtro') : t('Pasta vazia')),
        el('div', {}, state.filter ? '' : t('Arraste arquivos ou pastas aqui para enviar.'))
      );
    }
    if (state.loading && !list.length) {
      empty.hidden = false;
      empty.append(el('span', { class: 'spinner' }), ' ', t('Carregando…'));
    }
  }
  // indicador no fim da lista ao carregar a próxima página pela rolagem
  $('#load-more').hidden = !(state.bucket && state.loading && !state.autoLoading && list.length);
  renderLoadProgress();
  updateChrome();
}

const rowEls = new Map(); // key -> { tr, cb } — só as linhas desenhadas

// Lista virtualizada: só as linhas visíveis (mais uma margem) existem no DOM;
// espaçadores acima e abaixo mantêm a altura total para a barra de rolagem.
const VIRTUAL = { list: [], rowH: 0, start: -1, end: -1 };
const OVERSCAN = 30;

function spacerRow(h) {
  return el('tr', { class: 'spacer', 'aria-hidden': 'true' }, el('td', { colspan: 5, style: `height:${h}px` }));
}

function parentRow() {
  return el('tr', { ondblclick: goUp },
    el('td'),
    el('td', { colspan: 4 }, el('span', { class: 'name-cell' }, icon('folder'), el('span', { class: 'label' }, '..'))));
}

function renderVisibleRows(force = false) {
  const list = VIRTUAL.list;
  const zone = $('#drop-zone');
  const rowH = VIRTUAL.rowH || 32;
  const n = list.length;
  const first = Math.min(n, Math.max(0, Math.floor(zone.scrollTop / rowH) - OVERSCAN));
  const last = Math.min(n, Math.ceil((zone.scrollTop + zone.clientHeight) / rowH) + OVERSCAN);
  if (!force && first === VIRTUAL.start && last === VIRTUAL.end) return;
  VIRTUAL.start = first;
  VIRTUAL.end = last;
  rowEls.clear();
  const parts = [];
  if (state.bucket && state.prefix) parts.push(parentRow());
  if (first > 0) parts.push(spacerRow(first * rowH));
  for (let i = first; i < last; i++) parts.push(renderRow(list[i]));
  if (last < n) parts.push(spacerRow((n - last) * rowH));
  $('#object-body').replaceChildren(...parts);
  // mede a altura real da linha uma vez (depende de fonte e zoom)
  if (!VIRTUAL.rowH && rowEls.size) {
    const h = rowEls.values().next().value.tr.getBoundingClientRect().height;
    if (h > 0) {
      VIRTUAL.rowH = h;
      renderVisibleRows(true);
    }
  }
}

// Agrupa eventos de rolagem por quadro. O timer de reserva cobre o caso de o
// requestAnimationFrame não disparar (janela encoberta ou em segundo plano).
let scrollPending = false;
function onTableScroll() {
  if (scrollPending) return;
  scrollPending = true;
  const run = () => {
    if (!scrollPending) return;
    scrollPending = false;
    renderVisibleRows();
    maybeLoadMore();
  };
  requestAnimationFrame(run);
  setTimeout(run, 50);
}

function renderRow(r) {
  const isFolder = r.type === 'folder';
  const cb = el('input', {
    type: 'checkbox',
    checked: state.selected.has(r.key),
    onclick: (e) => {
      e.stopPropagation();
      toggleSelect(r.key, e.target.checked);
    },
  });
  const tr = el('tr', {
    class: state.selected.has(r.key) ? 'selected' : '',
    onclick: (e) => rowClick(e, r),
    ondblclick: () => openRow(r),
    oncontextmenu: (e) => rowMenu(e, r),
  },
  el('td', {}, cb),
  el('td', { title: r.key }, el('span', { class: 'name-cell' }, icon(isFolder ? 'folder' : 'file'), el('span', { class: 'label' }, isFolder ? `${r.name}/` : r.name))),
  el('td', { class: 'num' }, isFolder ? '—' : formatSize(r.size)),
  el('td', { class: 'muted' }, isFolder ? '' : formatDate(r.lastModified)),
  el('td', { class: 'muted' }, isFolder ? t('Pasta') : r.storageClass));
  rowEls.set(r.key, { tr, cb });
  return tr;
}

// Atualiza a seleção sem recriar as linhas (preserva o duplo clique).
function refreshSelection() {
  for (const [key, { tr, cb }] of rowEls) {
    const on = state.selected.has(key);
    tr.classList.toggle('selected', on);
    cb.checked = on;
  }
  updateChrome();
}

function rowClick(e, r) {
  const list = rows();
  if (e.shiftKey && state.anchor) {
    const a = list.findIndex((x) => x.key === state.anchor);
    const b = list.findIndex((x) => x.key === r.key);
    if (a >= 0 && b >= 0) {
      if (!e.ctrlKey) state.selected.clear();
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) state.selected.add(list[i].key);
    }
  } else if (e.ctrlKey || e.metaKey) {
    toggleSelect(r.key, !state.selected.has(r.key), false);
    state.anchor = r.key;
  } else {
    state.selected.clear();
    state.selected.add(r.key);
    state.anchor = r.key;
  }
  refreshSelection();
}

function toggleSelect(key, on, render = true) {
  if (on) state.selected.add(key);
  else state.selected.delete(key);
  state.anchor = key;
  if (render) refreshSelection();
}

function openRow(r) {
  if (r.type === 'folder') navigate(r.key);
  else doDownload([r]);
}

function goUp() {
  if (!state.bucket || !state.prefix) return;
  const parts = state.prefix.split('/').filter(Boolean);
  parts.pop();
  navigate(parts.length ? `${parts.join('/')}/` : '');
}

function updateChrome() {
  const sel = selectedRows();
  const hasBucket = !!state.bucket;
  const single = sel.length === 1 ? sel[0] : null;
  const singleFile = single && single.type === 'file';
  const enable = {
    upload: hasBucket,
    'upload-folder': hasBucket,
    'new-folder': hasBucket,
    download: sel.length > 0,
    rename: !!singleFile,
    presign: !!singleFile,
    'copy-uri': sel.length > 0,
    props: !!singleFile,
    delete: sel.length > 0,
  };
  document.querySelectorAll('#actions [data-action]').forEach((b) => {
    b.disabled = !enable[b.dataset.action];
  });
  $('#btn-up').disabled = !hasBucket || !state.prefix;
  $('#btn-refresh').disabled = !hasBucket;
  $('#btn-refresh').classList.toggle('busy', !!state.loading);
  $('#object-filter').disabled = !hasBucket;

  const list = rows();
  const all = $('#check-all');
  all.disabled = !list.length;
  all.checked = list.length > 0 && sel.length === list.length;
  all.indeterminate = sel.length > 0 && sel.length < list.length;

  const sb = $('#statusbar');
  sb.replaceChildren();
  if (hasBucket) {
    const total = state.files.reduce((s, f) => s + f.size, 0);
    sb.append(el('span', {}, `${t('{folders} pasta(s), {files} arquivo(s)', { folders: formatNum(state.folders.length), files: formatNum(state.files.length) })} · ${formatSize(total)}${state.nextToken ? ` ${t('(parcial — role até o fim para carregar mais)')}` : ''}`));
    if (sel.length) {
      const selSize = sel.reduce((s, r) => s + (r.size || 0), 0);
      sb.append(el('span', {}, `${t('{n} selecionado(s)', { n: formatNum(sel.length) })}${selSize ? ` · ${formatSize(selSize)}` : ''}`));
    }
    sb.append(el('span', { style: 'margin-left:auto' }, `s3://${state.bucket.name}/${state.prefix}`));
  }
}

// ------------------------------------------------------------ actions

async function copyText(text, label = t('Copiado para a área de transferência.')) {
  try {
    await api.copy(text);
    toast(label, 'ok', 2500);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function startUpload(paths) {
  if (!state.bucket || !paths.length) return;
  const target = { accountId: state.accountId, bucket: state.bucket.name, prefix: state.prefix };
  openTransfers();
  try {
    const r = await api.s3.upload(target.accountId, target.bucket, target.prefix, paths);
    if (r.failed) toast(t('Upload concluído com {failed} erro(s) de {total}.', { failed: r.failed, total: r.total }), 'error');
    else if (r.ok) toast(t('{n} arquivo(s) enviado(s).', { n: r.ok }), 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
  if (state.accountId === target.accountId && state.bucket?.name === target.bucket && state.prefix === target.prefix) {
    loadObjects();
  }
}

async function pickAndUpload(folders) {
  try {
    const paths = await api.pickUpload(folders);
    await startUpload(paths);
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function doDownload(items = selectedRows()) {
  if (!items.length) return;
  try {
    const promise = api.s3.download(
      state.accountId,
      state.bucket.name,
      items.map((r) => ({ key: r.key, isFolder: r.type === 'folder' })),
      state.prefix
    );
    const r = await promise;
    if (r.canceled) return;
    if (r.failed) toast(t('Download concluído com {failed} erro(s) de {total}.', { failed: r.failed, total: r.total }), 'error');
    else {
      const msg = el('div', {}, `${t('{n} arquivo(s) baixado(s).', { n: r.ok })} `,
        el('button', { class: 'btn small', onclick: () => api.showItem(r.destination) }, t('Mostrar na pasta')));
      toast(msg, 'ok', 7000);
    }
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function doDelete(items = selectedRows()) {
  if (!items.length) return;
  const folders = items.filter((r) => r.type === 'folder').length;
  const files = items.length - folders;
  const parts = [];
  if (files) parts.push(t('{n} arquivo(s)', { n: files }));
  if (folders) parts.push(t('{n} pasta(s) com todo o conteúdo', { n: folders }));
  const ok = await confirmDialog(t('Excluir'), t('Excluir permanentemente {items}? Esta ação não pode ser desfeita (exceto se o versionamento estiver ativo no bucket).', { items: parts.join(t(' e ')) }), {
    danger: true,
    okLabel: t('Excluir'),
  });
  if (!ok) return;
  try {
    const r = await api.s3.remove(state.accountId, state.bucket.name, items.map((x) => ({ key: x.key, isFolder: x.type === 'folder' })));
    if (r.errors.length) toast(t('{n} objeto(s) excluído(s), {errors} erro(s): {first}', { n: r.deleted, errors: r.errors.length, first: r.errors[0] }), 'error', 8000);
    else toast(t('{n} objeto(s) excluído(s).', { n: r.deleted }), 'ok');
  } catch (err) {
    toast(err.message, 'error');
  }
  loadObjects();
}

async function doNewFolder() {
  const name = await promptDialog(t('Nova pasta'), t('Nome da pasta'), '', { okLabel: t('Criar'), hint: t('Use "/" para criar subpastas de uma vez.') });
  if (!name) return;
  try {
    await api.s3.createFolder(state.accountId, state.bucket.name, state.prefix, name);
    loadObjects();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function doRename(r = selectedRows()[0]) {
  if (!r || r.type !== 'file') return;
  const dot = r.name.lastIndexOf('.');
  const newName = await promptDialog(t('Renomear / mover'), t('Novo nome'), r.name, {
    okLabel: t('Renomear'),
    hint: t('Relativo a "{prefix}". Inclua "/" para mover para outra pasta.', { prefix: state.prefix || '/' }),
    select: [0, dot > 0 ? dot : r.name.length],
  });
  if (!newName || newName === r.name) return;
  try {
    await api.s3.rename(state.accountId, state.bucket.name, r.key, state.prefix + newName.replace(/^\/+/, ''));
    toast(t('Objeto renomeado.'), 'ok');
    loadObjects();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function doPresign(r = selectedRows()[0]) {
  if (!r || r.type !== 'file') return;
  const expiry = el('select', {},
    [['900', '15 minutos'], ['3600', '1 hora'], ['21600', '6 horas'], ['86400', '24 horas'], ['604800', '7 dias (máximo)']]
      .map(([v, l]) => el('option', { value: v, selected: v === '3600' }, t(l))));
  const out = el('textarea', { rows: 5, readonly: true, placeholder: t('Clique em "Gerar e copiar"') });
  return modal({
    title: t('Link temporário (pre-signed URL)'),
    width: 560,
    body: el('div', { class: 'modal-body', style: 'padding:0' },
      el('div', { class: 'side-sub' }, r.key),
      field(t('Validade'), expiry, t('Credenciais temporárias (Session Token) podem expirar antes.')),
      field('URL', out)),
    actions: [
      { label: t('Fechar') },
      {
        label: t('Gerar e copiar'),
        primary: true,
        onClick: async (ctx) => {
          const url = await api.s3.presign(state.accountId, state.bucket.name, r.key, Number(expiry.value));
          out.value = url;
          await api.copy(url);
          ctx.info(t('Link copiado para a área de transferência.'), 'ok');
          return false;
        },
      },
    ],
  });
}

async function doProps(r = selectedRows()[0]) {
  if (!r || r.type !== 'file') return;
  try {
    const h = await api.s3.head(state.accountId, state.bucket.name, r.key);
    const entries = [
      [t('Chave'), h.key],
      ['Bucket', h.bucket],
      [t('Região'), h.region],
      ['S3 URI', `s3://${h.bucket}/${h.key}`],
      [t('Tamanho'), `${formatSize(h.size)} (${formatNum(h.size)} bytes)`],
      ['Content-Type', h.contentType],
      [t('Modificado'), formatDate(h.lastModified)],
      ['ETag', h.etag],
      [t('Classe'), h.storageClass],
      ['Version ID', h.versionId],
      [t('Criptografia'), h.serverSideEncryption],
      ['Cache-Control', h.cacheControl],
      ['Content-Encoding', h.contentEncoding],
      ...Object.entries(h.metadata || {}).map(([k, v]) => [`x-amz-meta-${k}`, v]),
    ].filter(([, v]) => v != null && v !== '');
    await modal({
      title: t('Propriedades'),
      width: 600,
      body: el('dl', { class: 'kv' }, entries.map(([k, v]) => [el('dt', {}, k), el('dd', {}, String(v))])),
      actions: [{ label: t('Fechar'), primary: true, value: true }],
    });
  } catch (err) {
    toast(err.message, 'error');
  }
}

function copyUris(items = selectedRows()) {
  if (!items.length) return;
  copyText(items.map((r) => `s3://${state.bucket.name}/${r.key}`).join('\n'));
}

const ACTIONS = {
  upload: () => pickAndUpload(false),
  'upload-folder': () => pickAndUpload(true),
  'new-folder': doNewFolder,
  download: () => doDownload(),
  rename: () => doRename(),
  presign: () => doPresign(),
  'copy-uri': () => copyUris(),
  props: () => doProps(),
  delete: () => doDelete(),
};

// ------------------------------------------------------------ context menu

function closeMenu() {
  $('#menu-root').replaceChildren();
  if (openMenu !== -1) {
    openMenu = -1;
    syncMenubar();
  }
}

function showMenu(e, items) {
  closeMenu();
  const menu = el('div', { class: 'menu' },
    items.map((it) =>
      it === '-'
        ? el('hr')
        : el('button', {
          class: it.danger ? 'danger' : '',
          disabled: !!it.disabled,
          onclick: () => {
            closeMenu();
            it.onClick();
          },
        }, it.label)));
  $('#menu-root').append(menu);
  const { innerWidth: w, innerHeight: h } = window;
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.min(e.clientX, w - rect.width - 8)}px`;
  menu.style.top = `${Math.min(e.clientY, h - rect.height - 8)}px`;
}

function rowMenu(e, r) {
  e.preventDefault();
  e.stopPropagation();
  if (!state.selected.has(r.key)) {
    state.selected.clear();
    state.selected.add(r.key);
    state.anchor = r.key;
    refreshSelection();
  }
  const sel = selectedRows();
  const single = sel.length === 1;
  const isFile = r.type === 'file';
  showMenu(e, [
    r.type === 'folder' && single ? { label: t('Abrir'), onClick: () => navigate(r.key) } : null,
    { label: sel.length > 1 ? `${t(t('Download'))} (${sel.length})` : t(t('Download')), onClick: () => doDownload(sel) },
    single && isFile ? { label: t('Renomear / mover…'), onClick: () => doRename(r) } : null,
    single && isFile ? { label: t('Link temporário…'), onClick: () => doPresign(r) } : null,
    { label: t('Copiar S3 URI'), onClick: () => copyUris(sel) },
    single ? { label: t('Copiar chave'), onClick: () => copyText(r.key) } : null,
    single && isFile ? { label: t('Propriedades'), onClick: () => doProps(r) } : null,
    '-',
    { label: sel.length > 1 ? `${t(t('Excluir'))} (${sel.length})` : t(t('Excluir')), danger: true, onClick: () => doDelete(sel) },
  ].filter(Boolean));
}

// ------------------------------------------------------------ transfers

let transferRaf = 0;

function openTransfers() {
  $('#transfers').classList.remove('collapsed');
}

function onTransfer(t) {
  state.transfers.set(t.id, t);
  if (!transferRaf) {
    transferRaf = requestAnimationFrame(() => {
      transferRaf = 0;
      renderTransfers();
    });
  }
}

const STATUS_LABEL = { queued: 'Na fila', running: '', done: 'Concluído', error: 'Erro', canceled: 'Cancelado' };
const statusLabel = (s) => (STATUS_LABEL[s] ? t(STATUS_LABEL[s]) : '');

function renderTransfers() {
  const list = $('#transfer-list');
  const items = [...state.transfers.values()].reverse();
  const active = items.filter((t) => t.status === 'queued' || t.status === 'running').length;
  $('#transfers-title').textContent = active
    ? t('Transferências — {n} em andamento', { n: active })
    : `${t('Transferências')}${items.length ? ` (${items.length})` : ''}`;
  list.replaceChildren();
  if (!items.length) {
    list.append(el('div', { class: 'side-note' }, t('Nenhuma transferência.')));
    return;
  }
  for (const tr of items.slice(0, 300)) {
    const pct = tr.total ? Math.min(100, Math.round((tr.loaded / tr.total) * 100)) : tr.status === 'done' ? 100 : 0;
    const status = tr.status === 'running' ? `${pct}% · ${formatSize(tr.loaded)}/${formatSize(tr.total)}` : statusLabel(tr.status);
    const cancellable = tr.status === 'queued' || tr.status === 'running';
    list.append(
      el('div', { class: `transfer ${tr.status}`, title: tr.error || `s3://${tr.bucket}/${tr.key}` },
        icon(tr.type === 'upload' ? 'up' : 'down', 'file'),
        el('div', { class: 't-name' }, tr.name),
        el('div', { class: 'bar' }, el('span', { style: `width:${pct}%` })),
        el('div', { class: 't-status' }, tr.status === 'error' ? t('Erro') : status),
        cancellable
          ? el('button', { class: 'icon-btn', title: t('Cancelar'), onclick: () => api.cancelTransfer(tr.id) }, '×')
          : el('span'))
    );
  }
}

// ------------------------------------------------------------ temas

function themePreview(id) {
  // Cada prévia usa os tokens do próprio tema via data-theme.
  const pane = (theme) =>
    el('div', { 'data-theme': theme, class: 'tp-pane', style: 'display:contents' },
      el('div', { class: 'tp-side', style: 'background:var(--bg-side)' },
        el('div', { class: 'tp-line', style: 'background:var(--accent);opacity:1;width:70%' }),
        el('div', { class: 'tp-line', style: 'background:var(--muted)' }),
        el('div', { class: 'tp-line', style: 'background:var(--muted);width:80%' })),
      el('div', { class: 'tp-main', style: 'background:var(--bg)' },
        el('div', { class: 'tp-btn', style: 'background:var(--accent)' }),
        el('div', { class: 'tp-line', style: 'background:var(--text)' }),
        el('div', { class: 'tp-line', style: 'background:var(--muted);width:60%' })));
  if (id !== 'system') return el('div', { class: 'theme-preview', 'data-theme': id }, pane(id));
  // Sistema: metade clara, metade escura.
  const half = (theme) => el('div', { class: 'theme-preview', 'data-theme': theme, style: 'border:none;border-radius:0' }, pane(theme));
  return el('div', { class: 'theme-preview split' }, half('light'), half('dark'));
}

function renderThemeLabel() {
  const th = Theme.list.find((x) => x.id === Theme.get());
  $('#theme-label').textContent = t('Tema: {name}', { name: th ? t(th.label) : '' });
}

function chooseTheme() {
  const grid = el('div', { class: 'theme-grid' });
  const render = () => {
    grid.replaceChildren(...Theme.list.map((th) => {
      const active = Theme.get() === th.id;
      return el('button', {
        type: 'button',
        class: `theme-card${active ? ' active' : ''}`,
        'aria-pressed': String(active),
        onclick: () => Theme.set(th.id).then(render, (err) => toast(err.message, 'error')),
      },
      themePreview(th.id),
      el('div', { class: 'theme-name' }, t(th.label), active ? el('span', { class: 'check-mark' }, '✓') : null));
    }));
  };
  render();
  return modal({
    title: t('Tema'),
    width: 520,
    body: el('div', {}, grid, el('div', { class: 'hint', style: 'margin-top:10px;color:var(--muted);font-size:11px' },
      t('“Sistema” acompanha o modo claro/escuro do Windows. A escolha é salva automaticamente.'))),
    actions: [{ label: t('Fechar'), primary: true, onClick: () => true }],
  });
}

// ------------------------------------------------------------ idiomas

const languageName = (id) => (id === 'system'
  ? t('Automático ({name})', { name: I18n.languages.find((l) => l.id === I18n.systemLang())?.name || '' })
  : I18n.languages.find((l) => l.id === id)?.name || id);

function renderLanguageLabel() {
  $('#language-label').textContent = I18n.languages.find((l) => l.id === I18n.lang())?.name || '';
}

function setLanguage(id) {
  return I18n.set(id).catch((err) => toast(err.message, 'error'));
}

// Interface inteira redesenhada no novo idioma (sem recarregar a janela).
function onLanguageChange() {
  rowsCache = null; // ordenação depende do idioma
  renderMenubar();
  syncUpdateBadge();
  renderAccounts();
  renderBuckets();
  renderObjects();
  renderTransfers();
  renderThemeLabel();
  renderLanguageLabel();
}

function chooseLanguage() {
  const ids = ['system', ...I18n.languages.map((l) => l.id)];
  const list = el('div', { class: 'lang-list', role: 'listbox' },
    ids.map((id) => {
      const active = I18n.pref() === id;
      return el('button', {
        type: 'button',
        role: 'option',
        class: `lang-option${active ? ' active' : ''}`,
        'aria-selected': String(active),
        onclick: async () => {
          await setLanguage(id);
          ctx.close(true);
        },
      },
      el('span', { class: 'lang-name' }, languageName(id)),
      active ? el('span', { class: 'check-mark' }, '✓') : null);
    }));
  let ctx;
  return modal({
    title: t('Idioma'),
    width: 380,
    body: list,
    bind: (c) => (ctx = c),
    actions: [{ label: t('Fechar'), primary: true, onClick: () => true }],
  });
}

// ------------------------------------------------------------ barra de menus

// Os menus são a fonte única de atalhos: o despacho de teclado e a tela de
// "Atalhos de teclado" leem as mesmas definições.

const winCmd = (cmd) => api.window.command(cmd).catch((err) => toast(err.message, 'error'));
const transfersOpen = () => !$('#transfers').classList.contains('collapsed');
const toggleTransfers = () => $('#transfers').classList.toggle('collapsed');
const sidebarHidden = () => $('#app').classList.contains('no-sidebar');

function toggleSidebar(force) {
  const hide = force ?? !sidebarHidden();
  $('#app').classList.toggle('no-sidebar', hide);
  try {
    localStorage.setItem('sidebarHidden', hide ? '1' : '');
  } catch {}
}

function focusFilter() {
  const f = $('#object-filter');
  if (f.disabled) return;
  f.focus();
  f.select();
}

function selectAll() {
  rows().forEach((r) => state.selected.add(r.key));
  refreshSelection();
}

function clearSelection() {
  state.selected.clear();
  refreshSelection();
}

function buildMenus() {
  const sel = selectedRows();
  const hasBucket = !!state.bucket;
  const single = sel.length === 1 ? sel[0] : null;
  const singleFile = !!single && single.type === 'file';
  const acc = currentAccount();
  const theme = Theme.get();
  return [
    {
      label: t('Arquivo'),
      items: [
        { label: t('Enviar arquivos…'), key: 'Ctrl+U', disabled: !hasBucket, onClick: () => pickAndUpload(false) },
        { label: t('Enviar pasta…'), key: 'Ctrl+Shift+U', disabled: !hasBucket, onClick: () => pickAndUpload(true) },
        { label: t('Nova pasta…'), key: 'Ctrl+Shift+N', disabled: !hasBucket, onClick: doNewFolder },
        '-',
        { label: t('Download'), key: 'Ctrl+D', disabled: !sel.length, onClick: () => doDownload() },
        '-',
        { label: t('Criar bucket…'), disabled: !acc, onClick: createBucket },
        { label: t('Adicionar bucket externo…'), disabled: !acc, onClick: () => editExternal() },
        '-',
        { label: t('Sair'), key: 'Ctrl+Q', onClick: () => winCmd('quit') },
      ],
    },
    {
      label: t('Editar'),
      items: [
        { label: t('Renomear / mover…'), key: 'F2', disabled: !singleFile, onClick: () => doRename() },
        { label: t('Excluir'), key: 'Delete', danger: true, disabled: !sel.length, onClick: () => doDelete() },
        '-',
        { label: t('Copiar S3 URI'), key: 'Ctrl+Shift+C', disabled: !sel.length, onClick: () => copyUris() },
        { label: t('Copiar chave'), disabled: !single, onClick: () => copyText(single.key) },
        { label: t('Link temporário…'), key: 'Ctrl+L', disabled: !singleFile, onClick: () => doPresign() },
        '-',
        { label: t('Selecionar tudo'), key: 'Ctrl+A', disabled: !hasBucket, onClick: selectAll },
        { label: t('Limpar seleção'), key: 'Esc', disabled: !sel.length, onClick: clearSelection },
        '-',
        { label: t('Filtrar nesta pasta'), key: 'Ctrl+F', disabled: !hasBucket, onClick: focusFilter },
        { label: t('Propriedades'), key: 'Alt+Enter', disabled: !singleFile, onClick: () => doProps() },
      ],
    },
    {
      label: t('Exibir'),
      items: [
        { label: t('Atualizar'), key: 'F5', disabled: !hasBucket, onClick: () => loadObjects() },
        { label: t('Subir um nível'), key: 'Backspace', disabled: !hasBucket || !state.prefix, onClick: goUp },
        { label: t('Parar carregamento'), disabled: !state.autoLoading, onClick: stopLoading },
        { label: t('Atualizar lista de buckets'), disabled: !acc, onClick: loadBuckets },
        '-',
        { label: t('Barra lateral'), key: 'Ctrl+B', checked: !sidebarHidden(), onClick: () => toggleSidebar() },
        { label: t('Painel de transferências'), key: 'Ctrl+J', checked: transfersOpen(), onClick: toggleTransfers },
        '-',
        { label: t('Aumentar zoom'), key: 'Ctrl+=', keyLabel: 'Ctrl +', onClick: () => winCmd('zoomIn') },
        { label: t('Diminuir zoom'), key: 'Ctrl+-', keyLabel: 'Ctrl −', onClick: () => winCmd('zoomOut') },
        { label: t('Tamanho original'), key: 'Ctrl+0', onClick: () => winCmd('zoomReset') },
        '-',
        { label: t('Tela cheia'), key: 'F11', onClick: () => winCmd('fullscreen') },
      ],
    },
    {
      label: t('Conta'),
      items: [
        { label: t('Adicionar conta…'), onClick: () => editAccount() },
        { label: t('Editar conta atual…'), disabled: !acc, onClick: () => editAccount(acc) },
        { label: t('Copiar Access Key ID'), disabled: !acc, onClick: () => copyText(acc.accessKeyId) },
        { label: t('Remover conta atual…'), danger: true, disabled: !acc, onClick: () => deleteAccount(acc) },
        ...(state.accounts.length > 1
          ? ['-', { section: t('Trocar de conta') },
            ...state.accounts.map((a) => ({
              label: a.name,
              checked: a.id === state.accountId,
              onClick: () => a.id !== state.accountId && selectAccount(a.id),
            }))]
          : []),
      ],
    },
    {
      label: t('Configurações'),
      items: [
        { label: t('Idioma…'), onClick: chooseLanguage },
        { label: t('Tema…'), key: 'Ctrl+,', onClick: chooseTheme },
        { section: t('Tema') },
        ...Theme.list.map((th) => ({
          label: t(th.label),
          checked: th.id === theme,
          onClick: () => Theme.set(th.id).catch((err) => toast(err.message, 'error')),
        })),
        '-',
        { label: t('Verificar atualizações automaticamente'), checked: updateState.auto, onClick: toggleAutoUpdate },
        '-',
        { label: t('Abrir pasta de dados do app'), onClick: () => api.openDataFolder().catch((err) => toast(err.message, 'error')) },
        { label: t('Ferramentas de desenvolvedor'), key: 'Ctrl+Shift+I', onClick: () => winCmd('devtools') },
      ],
    },
    {
      label: t('Ajuda'),
      items: [
        { label: t('Atalhos de teclado'), key: 'Ctrl+/', onClick: showShortcuts },
        '-',
        { label: t('Documentação do Amazon S3'), onClick: () => api.openLink('s3Docs') },
        { label: t('Como criar chaves de acesso (IAM)'), onClick: () => api.openLink('iamKeys') },
        '-',
        {
          label: hasUpdate() ? t('Atualização disponível ({version})…', { version: updateState.status.version }) : t('Verificar atualizações…'),
          onClick: () => showUpdateDialog(),
        },
        { label: t('Sobre o KAWS File Manager'), onClick: showAbout },
      ],
    },
  ];
}

let openMenu = -1;

function syncMenubar() {
  [...$('#menubar').children].forEach((b, i) => {
    b.classList.toggle('open', i === openMenu);
    b.setAttribute('aria-expanded', String(i === openMenu));
  });
}

function renderMenubar() {
  $('#menubar').replaceChildren(...buildMenus().map((m, i) =>
    el('button', {
      type: 'button',
      class: 'menubar-item',
      role: 'menuitem',
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
      onmousedown: (e) => {
        e.preventDefault();
        if (openMenu === i) closeMenu();
        else openMenuAt(i);
      },
      onmouseenter: () => {
        if (openMenu !== -1 && openMenu !== i) openMenuAt(i);
      },
      onkeydown: (e) => {
        if (['Enter', ' ', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          openMenuAt(i, true);
        }
      },
    }, m.label)));
}

function menuItemEl(it) {
  if (it === '-') return el('hr');
  if (it.section) return el('div', { class: 'mi-section' }, it.section);
  const checkable = it.checked !== undefined;
  return el('button', {
    type: 'button',
    class: `mi${it.danger ? ' danger' : ''}`,
    role: checkable ? 'menuitemcheckbox' : 'menuitem',
    'aria-checked': checkable ? String(!!it.checked) : null,
    disabled: !!it.disabled,
    onclick: () => {
      closeMenu();
      it.onClick();
    },
  },
  el('span', { class: 'mi-check' }, it.checked ? '✓' : ''),
  el('span', { class: 'mi-label' }, it.label),
  it.key ? el('span', { class: 'mi-key' }, it.keyLabel || it.key) : null);
}

function openMenuAt(i, focusFirst = false) {
  const menus = buildMenus();
  const n = menus.length;
  i = ((i % n) + n) % n;
  $('#menu-root').replaceChildren();
  openMenu = i;
  syncMenubar();
  const r = $('#menubar').children[i].getBoundingClientRect();
  const menu = el('div', { class: 'menu dropdown', role: 'menu' }, menus[i].items.map(menuItemEl));
  menu.style.left = `${Math.round(r.left)}px`;
  menu.style.top = `${Math.round(r.bottom + 4)}px`;
  menu.addEventListener('keydown', (e) => {
    const items = [...menu.querySelectorAll('button:not(:disabled)')];
    const at = items.indexOf(document.activeElement);
    const move = (d) => items.length && items[(at + d + items.length) % items.length].focus();
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(at === -1 ? 0 : -1);
    else if (e.key === 'Home') items[0]?.focus();
    else if (e.key === 'End') items[items.length - 1]?.focus();
    else if (e.key === 'ArrowRight') openMenuAt(i + 1, true);
    else if (e.key === 'ArrowLeft') openMenuAt(i - 1, true);
    else if (e.key === 'Escape' || e.key === 'Tab') {
      const btn = $('#menubar').children[i];
      closeMenu();
      btn.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  });
  $('#menu-root').append(menu);
  const w = menu.getBoundingClientRect().width;
  if (r.left + w > window.innerWidth - 8) menu.style.left = `${window.innerWidth - w - 8}px`;
  if (focusFirst) menu.querySelector('button:not(:disabled)')?.focus();
}

// Ctrl/Alt/F-teclas dos menus. Teclas que dependem do contexto (Delete,
// Backspace, F2, F5, Ctrl+A, Esc) continuam no handler principal.
const CONTEXT_KEYS = new Set(['F2', 'F5', 'Delete', 'Backspace', 'Ctrl+A', 'Esc']);

function comboOf(e) {
  let k = e.key;
  if (k === 'Escape') k = 'Esc';
  else if (k === '+') k = '=';
  else if (k.length === 1) k = k.toUpperCase();
  const ctrl = e.ctrlKey || e.metaKey;
  const parts = [];
  if (ctrl) parts.push('Ctrl');
  if (e.shiftKey && (ctrl || k.length > 1) && k !== '=') parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  parts.push(k);
  return parts.join('+');
}

function handleMenuShortcut(e) {
  if (modalOpen) return false;
  const combo = comboOf(e);
  if (CONTEXT_KEYS.has(combo) || !/^(Ctrl|Alt|F\d)/.test(combo)) return false;
  for (const m of buildMenus()) {
    const it = m.items.find((x) => x && x.key === combo);
    if (!it) continue;
    e.preventDefault();
    if (!it.disabled) {
      closeMenu();
      it.onClick();
    }
    return true;
  }
  return false;
}

function showShortcuts() {
  const extra = [[t('Abrir pasta / baixar arquivo'), 'Enter'], [t('Abrir menus'), t('Alt ou F10')]];
  const body = el('div', { class: 'shortcuts' },
    buildMenus().map((m) => {
      const keyed = m.items.filter((it) => it && it.key);
      if (!keyed.length) return null;
      return [el('h4', {}, m.label), keyed.map((it) => [el('span', {}, it.label.replace(/…$/, '')), el('kbd', {}, it.keyLabel || it.key)])];
    }),
    el('h4', {}, t('Geral')),
    extra.map(([l, k]) => [el('span', {}, l), el('kbd', {}, k)]));
  return modal({ title: t('Atalhos de teclado'), width: 480, body, actions: [{ label: t('Fechar'), primary: true, onClick: () => true }] });
}

async function showAbout() {
  let info = {};
  try {
    info = await api.appInfo();
  } catch {}
  const link = (key, text) =>
    el('a', {
      href: '#',
      class: 'about-link',
      onclick: (e) => {
        e.preventDefault();
        api.openLink(key).catch((err) => toast(err.message, 'error'));
      },
    }, text);
  const rows = [
    [t('Desenvolvido por'), info.author],
    ['GitHub', info.githubUser && link('github', `@${info.githubUser}`)],
    [t('Código-fonte'), info.repo && link('repo', info.repo)],
    [t('Feedback'), info.repo && link('issues', t('Relatar um problema ou sugerir uma ideia'))],
    [t('Licença'), info.license],
  ].filter(([, v]) => v);
  return modal({
    title: t('Sobre o KAWS File Manager'),
    width: 620,
    body: el('div', { class: 'about' },
      el('img', { class: 'about-icon', src: '../assets/icon.svg', alt: '' }),
      el('div', { class: 'about-main' },
        el('div', { class: 'about-title' }, 'KAWS File Manager', el('span', { class: 'about-version' }, info.version || '')),
        el('div', { class: 'about-desc' }, t('Um gerenciador de arquivos rápido e fácil para Amazon S3 e compatíveis')),
        el('dl', { class: 'about-kv' }, rows.map(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])))),
    actions: [{ label: t('Fechar'), primary: true, onClick: () => true }],
  });
}

function syncTitleBar() {
  const cs = getComputedStyle(document.documentElement);
  const color = cs.getPropertyValue('--bg-side').trim();
  const symbolColor = cs.getPropertyValue('--text').trim();
  api.window.setTitleBarColors({ color, symbolColor }).catch(() => {});
}

// ------------------------------------------------------------ atualizações

const updateState = {
  status: { state: 'idle' },
  auto: !!(api.settings && api.settings.autoUpdate !== false),
  dialogBody: null, // corpo da janela aberta, re-renderizado a cada status
  notified: '', // versão já anunciada por toast (evita repetir)
};

const hasUpdate = () => ['available', 'downloading', 'downloaded'].includes(updateState.status.state);

function onUpdateStatus(s) {
  updateState.status = s || { state: 'idle' };
  renderUpdateDialog();
  syncUpdateBadge();
  if (updateState.dialogBody) return; // a janela aberta já mostra tudo
  const key = `${s.state}:${s.version || ''}`;
  if (s.state === 'available' && updateState.notified !== key) {
    updateState.notified = key;
    toast(el('div', {}, `${t('Nova versão {version} disponível.', { version: s.version })} `,
      el('button', { class: 'btn small', onclick: () => showUpdateDialog(false) }, t('Ver atualização'))), 'info', 15000);
  } else if (s.state === 'downloaded' && updateState.notified !== key) {
    updateState.notified = key;
    toast(el('div', {}, `${t('Versão {version} pronta para instalar.', { version: s.version })} `,
      el('button', { class: 'btn small', onclick: () => api.update.install() }, t('Reiniciar e instalar'))), 'ok', 20000);
  }
}

function syncUpdateBadge() {
  const help = $('#menubar').lastElementChild; // menu Ajuda
  if (help) help.classList.toggle('has-update', hasUpdate());
}

function renderUpdateDialog() {
  const body = updateState.dialogBody;
  if (!body) return;
  const s = updateState.status;
  const current = s.current || '';
  const msg = (text, cls = '') => el('div', { class: `update-msg ${cls}` }, text);
  const action = (label, fn, primary = true) =>
    el('button', { type: 'button', class: `btn${primary ? ' primary' : ''}`, onclick: fn }, label);
  let content;
  switch (s.state) {
    case 'disabled':
      content = [msg(t('As atualizações automáticas só funcionam na versão instalada do app.')),
        el('div', { class: 'hint' }, current ? t('Você está rodando em modo de desenvolvimento (versão {version}).', { version: current }) : t('Você está rodando em modo de desenvolvimento.'))];
      break;
    case 'checking':
    case 'idle':
      content = [el('div', { class: 'update-msg' }, el('span', { class: 'spinner' }), ' ', t('Verificando atualizações…'))];
      break;
    case 'not-available':
      content = [msg(current ? t('Você já está na versão mais recente ({version}).', { version: current }) : t('Você já está na versão mais recente.'), 'ok'),
        el('div', {}, action(t('Verificar novamente'), () => api.update.check(), false))];
      break;
    case 'available':
      content = [msg(current ? t('Nova versão {version} disponível — você está na {current}.', { version: s.version, current }) : t('Nova versão {version} disponível.', { version: s.version })),
        s.notes ? el('div', { class: 'update-notes' }, s.notes) : null,
        el('div', {}, action(t('Baixar atualização'), () => api.update.download()))];
      break;
    case 'downloading':
      content = [msg(t('Baixando a versão {version}… {percent}%', { version: s.version || '', percent: s.percent || 0 })),
        el('div', { class: 'bar update-bar' }, el('span', { style: `width:${s.percent || 0}%` }))];
      break;
    case 'downloaded':
      content = [msg(t('Versão {version} pronta para instalar.', { version: s.version }), 'ok'),
        el('div', { class: 'hint' }, t('O app será fechado, atualizado e aberto de novo. Se preferir, a atualização também é instalada quando você fechar o app.')),
        el('div', {}, action(t('Reiniciar e instalar'), () => api.update.install()))];
      break;
    case 'error':
      content = [msg(s.message || t('Falha ao verificar atualizações.'), 'error'),
        el('div', {}, action(t('Tentar novamente'), () => api.update.check(), false))];
      break;
    default:
      content = [msg(t('Estado desconhecido.'))];
  }
  body.replaceChildren(...content.filter(Boolean));
}

async function showUpdateDialog(runCheck = true) {
  if (updateState.dialogBody) return;
  const body = el('div', { class: 'update-body' });
  updateState.dialogBody = body;
  try {
    updateState.status = await api.update.status();
  } catch {}
  renderUpdateDialog();
  if (runCheck && !['disabled', 'available', 'downloading', 'downloaded'].includes(updateState.status.state)) {
    api.update.check().catch((err) => toast(err.message, 'error'));
  }
  await modal({ title: t('Atualizações'), width: 480, body, actions: [{ label: t('Fechar'), onClick: () => true }] });
  updateState.dialogBody = null;
}

async function toggleAutoUpdate() {
  try {
    updateState.auto = await api.update.setAuto(!updateState.auto);
    toast(updateState.auto ? t('Verificação automática de atualizações ativada.') : t('Verificação automática de atualizações desativada.'), 'ok', 2500);
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ------------------------------------------------------------ wiring

function init() {
  I18n.applyDom();
  I18n.onChange(onLanguageChange);
  renderLanguageLabel();
  $('#btn-language').addEventListener('click', chooseLanguage);

  $('#regions').append(...REGIONS.map((r) => el('option', { value: r })));

  $('#btn-theme').addEventListener('click', chooseTheme);
  Theme.onChange(renderThemeLabel);
  Theme.onChange(syncTitleBar);
  renderThemeLabel();
  syncTitleBar();

  renderMenubar();
  try {
    toggleSidebar(localStorage.getItem('sidebarHidden') === '1');
  } catch {}

  $('#btn-add-account').addEventListener('click', () => editAccount());
  $('#btn-create-bucket').addEventListener('click', createBucket);
  $('#btn-refresh-buckets').addEventListener('click', loadBuckets);
  $('#btn-add-external').addEventListener('click', () => editExternal());
  $('#bucket-filter').addEventListener('input', (e) => {
    state.bucketFilter = e.target.value;
    renderBuckets();
  });

  $('#btn-up').addEventListener('click', goUp);
  $('#btn-refresh').addEventListener('click', () => loadObjects());
  $('#btn-stop-loading').addEventListener('click', stopLoading);
  $('#drop-zone').addEventListener('scroll', onTableScroll, { passive: true });
  window.addEventListener('resize', () => {
    VIRTUAL.rowH = 0; // o zoom pode mudar a altura da linha
    renderVisibleRows(true);
  });
  $('#object-filter').addEventListener('input', (e) => {
    state.filter = e.target.value;
    renderObjects();
  });

  document.querySelectorAll('#actions [data-action]').forEach((b) =>
    b.addEventListener('click', () => ACTIONS[b.dataset.action]()));

  document.querySelectorAll('th.sortable').forEach((th) =>
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      state.sort = { key, dir: state.sort.key === key ? -state.sort.dir : 1 };
      renderObjects();
    }));

  $('#check-all').addEventListener('change', (e) => {
    state.selected.clear();
    if (e.target.checked) rows().forEach((r) => state.selected.add(r.key));
    refreshSelection();
  });

  $('#transfers-head').addEventListener('click', (e) => {
    if (e.target.closest('#btn-clear-transfers')) return;
    $('#transfers').classList.toggle('collapsed');
  });
  $('#btn-clear-transfers').addEventListener('click', () => {
    for (const [id, t] of state.transfers) if (!['queued', 'running'].includes(t.status)) state.transfers.delete(id);
    renderTransfers();
  });

  // área vazia da tabela: limpar seleção / menu de contexto
  const zone = $('#drop-zone');
  zone.addEventListener('click', (e) => {
    if (e.target === zone || e.target.id === 'empty-state') {
      state.selected.clear();
      refreshSelection();
    }
  });
  zone.addEventListener('contextmenu', (e) => {
    if (!state.bucket) return;
    e.preventDefault();
    showMenu(e, [
      { label: t('Enviar arquivos…'), onClick: () => pickAndUpload(false) },
      { label: t('Enviar pasta…'), onClick: () => pickAndUpload(true) },
      { label: t('Nova pasta…'), onClick: doNewFolder },
      '-',
      { label: t('Copiar S3 URI desta pasta'), onClick: () => copyText(`s3://${state.bucket.name}/${state.prefix}`) },
      { label: t('Atualizar'), onClick: () => loadObjects() },
    ]);
  });

  // drag & drop de arquivos do sistema
  let dragDepth = 0;
  zone.addEventListener('dragenter', (e) => {
    if (!state.bucket || !e.dataTransfer.types.includes('Files')) return;
    dragDepth++;
    zone.classList.add('dragging');
  });
  zone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) zone.classList.remove('dragging');
  });
  zone.addEventListener('dragover', (e) => {
    if (state.bucket) e.preventDefault();
  });
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    zone.classList.remove('dragging');
    if (!state.bucket) return;
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    startUpload(paths);
  });
  // impedir que soltar fora da área navegue para o arquivo
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());

  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.menu, .menubar')) closeMenu();
  });
  window.addEventListener('blur', closeMenu);

  // Alt sozinho (ou F10) abre a barra de menus, como no Windows.
  let altAlone = false;
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Alt' && altAlone && !modalOpen) {
      e.preventDefault();
      if (openMenu === -1) openMenuAt(0, true);
      else closeMenu();
    }
    altAlone = false;
  });

  document.addEventListener('keydown', (e) => {
    altAlone = e.key === 'Alt';
    if (modalOpen) return;
    if (e.key === 'F10' && !e.shiftKey) {
      e.preventDefault();
      return openMenu === -1 ? openMenuAt(0, true) : closeMenu();
    }
    if (handleMenuShortcut(e)) return;
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
    if (e.key === 'Escape') {
      if ($('#menu-root').childElementCount) return closeMenu();
      if (state.autoLoading) return stopLoading();
      if (typing) return document.activeElement.blur();
      if (state.selected.size) clearSelection();
      return;
    }
    if (document.activeElement?.closest('.menu, .menubar')) return;
    if (e.key === 'F5') {
      e.preventDefault();
      if (state.bucket) loadObjects();
      return;
    }
    if (typing || !state.bucket) return;
    const sel = selectedRows();
    if (e.key === 'Delete' && sel.length) doDelete(sel);
    else if (e.key === 'Backspace') goUp();
    else if (e.key === 'Enter' && sel.length === 1) openRow(sel[0]);
    else if (e.key === 'F2' && sel.length === 1) doRename(sel[0]);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      rows().forEach((r) => state.selected.add(r.key));
      refreshSelection();
    } else return;
  });

  api.update.onStatus(onUpdateStatus);
  api.update.status().then(onUpdateStatus).catch(() => {});

  api.onTransfer(onTransfer);
  renderTransfers();
  renderObjects();
  loadAccounts();
}

init();
