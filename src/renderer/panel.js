'use strict';

// Painel inferior: abas de Tarefas (transferências e listagens), detalhes do
// arquivo selecionado (permissões, cabeçalhos, tags, propriedades,
// pré-visualização, versões) e Log de eventos.
// Carregado antes de app.js: só define funções; usa os globais de app.js
// (state, el, t, api, toast…) apenas quando chamado.

const PANEL_TABS = [
  ['tasks', 'Tarefas'],
  ['permissions', 'Permissões'],
  ['headers', 'Cabeçalhos'],
  ['tags', 'Tags'],
  ['properties', 'Propriedades'],
  ['preview', 'Pré-visualização'],
  ['versions', 'Versões'],
  ['log', 'Log de eventos'],
];
const DETAIL_TABS = new Set(['permissions', 'headers', 'tags', 'properties', 'preview', 'versions']);

const TASK_FILTERS = [
  ['running', 'Executando', (x) => x.status === 'running'],
  ['queued', 'Na fila', (x) => x.status === 'queued'],
  ['stopped', 'Parados', (x) => x.status === 'stopped'],
  ['failed', 'Com erro', (x) => x.status === 'error'],
  ['all', 'Todos', () => true],
];

const TASK_STATUS = {
  queued: 'Na fila',
  running: 'Executando',
  done: 'Concluído',
  error: 'Erro',
  canceled: 'Cancelado',
  stopped: 'Parado',
};

const TASKS_SHOWN_MAX = 500;
const LOG_MAX = 2000;

const PANEL = {
  tab: 'tasks',
  filter: 'all',
  selectedTask: null,
  log: [],
  detailCache: new Map(), // `${conta}|${bucket}|${chave}|${tipo}` -> { data } | { error }
  detailTimer: 0,
};

// ------------------------------------------------------------ log de eventos

function logEvent(level, message) {
  const text = message instanceof Node ? message.textContent.trim() : String(message);
  PANEL.log.push({ time: new Date(), level, text });
  if (PANEL.log.length > LOG_MAX) PANEL.log.splice(0, PANEL.log.length - LOG_MAX);
  if (PANEL.tab === 'log') schedulePanelRender();
  else renderPanelTabs();
}

// ------------------------------------------------------------ mostrar/ocultar

const panelVisible = () => !$('#app').classList.contains('no-panel');

function togglePanel(force) {
  const show = force ?? !panelVisible();
  $('#app').classList.toggle('no-panel', !show);
  try {
    localStorage.setItem('panelHidden', show ? '' : '1');
  } catch {}
  if (show) renderPanel();
}

function showPanelTab(tab) {
  PANEL.tab = tab;
  togglePanel(true);
}

// usado ao iniciar upload/download
function openTransfers() {
  if (!panelVisible() || PANEL.tab !== 'tasks') showPanelTab('tasks');
}

// ------------------------------------------------------------ tarefas

function onTransfer(x) {
  const prev = state.transfers.get(x.id);
  const now = performance.now();
  // velocidade: média móvel dos bytes por segundo
  if (x.status === 'running' && prev && prev.status === 'running' && x.loaded >= prev.loaded) {
    const dt = (now - prev.at) / 1000;
    if (dt > 0.05) {
      const inst = (x.loaded - prev.loaded) / dt;
      x.speed = prev.speed ? prev.speed * 0.7 + inst * 0.3 : inst;
      x.at = now;
    } else {
      x.speed = prev.speed;
      x.at = prev.at;
    }
  } else {
    x.at = now;
    x.speed = 0;
  }
  state.transfers.set(x.id, x);
  if (prev && prev.status !== x.status) logTransfer(x);
  schedulePanelRender();
}

function logTransfer(x) {
  const name = x.key || x.name;
  const up = x.type === 'upload';
  const error = x.error || '';
  if (x.status === 'done') logEvent('ok', up ? t('Upload concluído: {name}', { name }) : t('Download concluído: {name}', { name }));
  else if (x.status === 'error') logEvent('error', up ? t('Falha no upload de {name}: {error}', { name, error }) : t('Falha no download de {name}: {error}', { name, error }));
  else if (x.status === 'stopped') logEvent('info', t('Tarefa parada: {name}', { name }));
  else if (x.status === 'canceled') logEvent('info', t('Tarefa cancelada: {name}', { name }));
}

// Listagem de uma pasta como tarefa ("Coletando arquivos de … (página N)").
let listTask = null;

function listTaskLabel(task) {
  return t('Coletando arquivos de {path} (página {page})', { path: task.path, page: task.page });
}

function listTaskStart(append) {
  const path = `${state.bucket.name}/${state.prefix}`;
  if (listTask && listTask.status === 'running' && !(append && listTask.path === path)) listTaskEnd('canceled');
  if (append && listTask && listTask.path === path && listTask.status !== 'canceled') {
    listTask.status = 'running';
  } else {
    listTask = { id: `list-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type: 'list', local: true, path, page: 0, status: 'running', loaded: 0, total: 0 };
    state.transfers.set(listTask.id, listTask);
  }
  listTask.error = null;
  listTask.name = listTaskLabel(listTask);
  schedulePanelRender();
}

function listTaskPage() {
  if (!listTask) return;
  listTask.page++;
  listTask.name = listTaskLabel(listTask);
  listTask.items = state.files.length + state.folders.length;
  schedulePanelRender();
}

function listTaskEnd(status, error) {
  if (!listTask || listTask.status !== 'running') return;
  listTask.status = status;
  listTask.error = error || null;
  if (status === 'done') logEvent('ok', t('Listagem concluída: {n} itens em s3://{path}', { n: formatNum(listTask.items || 0), path: listTask.path }));
  else if (status === 'error') logEvent('error', t('Falha ao listar s3://{path}: {error}', { path: listTask.path, error: error || '' }));
  else if (status === 'stopped') logEvent('info', t('Listagem parada em {n} itens: s3://{path}', { n: formatNum(listTask.items || 0), path: listTask.path }));
  schedulePanelRender();
}

const isCurrentListTask = (x) => x === listTask && state.bucket && x.path === `${state.bucket.name}/${state.prefix}`;

const canStart = (x) => (x.local ? x.status === 'stopped' && isCurrentListTask(x) && !!state.nextToken : ['stopped', 'error', 'canceled'].includes(x.status));
const canStop = (x) => ['queued', 'running'].includes(x.status);
const canCancel = (x) => ['queued', 'running', 'stopped'].includes(x.status);

function taskStart(x) {
  if (!canStart(x)) return;
  if (x.local) resumeLoading();
  else api.startTransfer(x.id).catch((err) => toast(err.message, 'error'));
}

function taskStop(x) {
  if (!canStop(x)) return;
  if (x.local) {
    if (x === listTask && state.loading) stopLoading();
  } else api.stopTransfer(x.id).catch((err) => toast(err.message, 'error'));
}

function taskCancel(x) {
  if (!canCancel(x)) return;
  if (x.local) {
    if (x === listTask && state.loading) stopLoading(true);
    x.status = 'canceled';
    schedulePanelRender();
  } else api.cancelTransfer(x.id).catch((err) => toast(err.message, 'error'));
}

function taskRemove(x) {
  if (canStop(x)) return;
  state.transfers.delete(x.id);
  if (!x.local) api.removeTransfer(x.id).catch(() => {});
  if (PANEL.selectedTask === x.id) PANEL.selectedTask = null;
  schedulePanelRender();
}

const allTasks = () => [...state.transfers.values()];

function tasksStartAll() {
  allTasks().forEach(taskStart);
}

function tasksStopAll() {
  allTasks().forEach(taskStop);
}

function tasksCancelAll() {
  allTasks().forEach(taskCancel);
}

function tasksClearFinished() {
  for (const x of allTasks()) if (['done', 'canceled'].includes(x.status)) taskRemove(x);
}

function taskMenu(e, x) {
  e.preventDefault();
  PANEL.selectedTask = x.id;
  renderPanel();
  showMenu(e, [
    { label: t('Iniciar'), disabled: !canStart(x), onClick: () => taskStart(x) },
    { label: t('Parar'), disabled: !canStop(x), onClick: () => taskStop(x) },
    { label: t('Cancelar'), disabled: !canCancel(x), onClick: () => taskCancel(x) },
    '-',
    x.type === 'download' && x.status === 'done' && x.file ? { label: t('Mostrar na pasta'), onClick: () => api.showItem(x.file) } : null,
    x.error ? { label: t('Copiar mensagem de erro'), onClick: () => copyText(x.error) } : null,
    { label: t('Remover da lista'), disabled: canStop(x), onClick: () => taskRemove(x) },
  ].filter(Boolean));
}

const TASK_ICON = { upload: 'up', download: 'down', list: 'search' };

function taskRow(x) {
  const pct = x.local
    ? (x.status === 'done' ? 100 : null)
    : x.total ? Math.min(100, Math.round((x.loaded / x.total) * 100)) : x.status === 'done' ? 100 : 0;
  const status = t(TASK_STATUS[x.status] || x.status);
  return el('tr', {
    class: `task ${x.status}${PANEL.selectedTask === x.id ? ' selected' : ''}`,
    title: x.error || (x.local ? `s3://${x.path}` : `s3://${x.bucket}/${x.key}`),
    onclick: () => {
      PANEL.selectedTask = x.id;
      renderPanel();
    },
    oncontextmenu: (e) => taskMenu(e, x),
  },
  el('td', {}, el('span', { class: 'name-cell' }, icon(TASK_ICON[x.type] || 'file', `file task-icon ${x.type}`), el('span', { class: 'label' }, x.name))),
  el('td', { class: 'num' }, x.local ? (x.items != null ? formatNum(x.items) : '') : x.total ? formatSize(x.total) : ''),
  el('td', { class: 'num' }, pct == null ? '' : `${pct}%`),
  el('td', {}, el('div', { class: `bar${x.local && x.status === 'running' ? ' indeterminate' : ''}` }, el('span', { style: `width:${pct == null ? 100 : pct}%` }))),
  el('td', { class: 'task-status' }, status),
  el('td', { class: 'num muted' }, x.status === 'running' && x.speed ? `${formatSize(x.speed)}/s` : ''));
}

function renderTasksTab() {
  const tasks = allTasks(); // ordem da fila (mais antigas primeiro)
  const counts = Object.fromEntries(TASK_FILTERS.map(([id, , fn]) => [id, tasks.filter(fn).length]));
  const fn = TASK_FILTERS.find(([id]) => id === PANEL.filter)[2];
  const list = tasks.filter(fn);
  const shown = list.slice(0, TASKS_SHOWN_MAX);

  const table = el('table', { class: 'grid tasks-grid' },
    el('colgroup', {}, el('col'), el('col', { style: 'width:90px' }), el('col', { style: 'width:52px' }), el('col', { style: 'width:120px' }), el('col', { style: 'width:100px' }), el('col', { style: 'width:100px' })),
    el('thead', {}, el('tr', {},
      el('th', {}, t('Tarefa')), el('th', { class: 'num' }, t('Tamanho')), el('th', { class: 'num' }, '%'),
      el('th', {}, t('Progresso')), el('th', {}, t('Status')), el('th', { class: 'num' }, t('Velocidade')))),
    el('tbody', {}, shown.map(taskRow)));

  const body = el('div', { class: 'panel-scroll' }, table,
    !list.length ? el('div', { class: 'panel-empty' }, tasks.length ? t('Nenhuma tarefa neste filtro.') : t('Nenhuma tarefa. Uploads, downloads e listagens de pastas aparecem aqui.')) : null,
    list.length > shown.length ? el('div', { class: 'panel-empty' }, t('Mostrando {shown} de {total} tarefas.', { shown: shown.length, total: list.length })) : null);

  const filterBtn = ([id, label]) => el('button', {
    type: 'button',
    class: `pf-btn ${id}${PANEL.filter === id ? ' active' : ''}${id === 'failed' && counts.failed ? ' alert' : ''}`,
    onclick: () => {
      PANEL.filter = id;
      renderPanel();
    },
  }, el('span', { class: `pf-dot ${id}` }), `${t(label)}${counts[id] || id === 'all' ? ` (${counts[id]})` : ''}`);

  const any = (f) => tasks.some(f);
  const footer = el('div', { class: 'panel-footer' },
    el('div', { class: 'pf-group' }, TASK_FILTERS.map(filterBtn)),
    el('div', { class: 'pf-group' },
      el('button', { type: 'button', class: 'pf-btn', disabled: !any(canStart), onclick: tasksStartAll }, '▶ ', t('Iniciar todas')),
      el('button', { type: 'button', class: 'pf-btn', disabled: !any(canStop), onclick: tasksStopAll }, '■ ', t('Parar todas')),
      el('button', { type: 'button', class: 'pf-btn danger', disabled: !any(canCancel), onclick: tasksCancelAll }, '✕ ', t('Cancelar todas')),
      el('button', { type: 'button', class: 'pf-btn', disabled: !any((x) => ['done', 'canceled'].includes(x.status)), onclick: tasksClearFinished }, t('Limpar concluídas'))));
  return [body, footer];
}

// ------------------------------------------------------------ detalhes do arquivo

const PERMISSION_LABEL = {
  FULL_CONTROL: 'Controle total',
  READ: 'Leitura',
  WRITE: 'Gravação',
  READ_ACP: 'Ler permissões',
  WRITE_ACP: 'Alterar permissões',
};

function granteeLabel(g) {
  if (g.uri) {
    if (/AllUsers$/.test(g.uri)) return t('Todos (acesso público)');
    if (/AuthenticatedUsers$/.test(g.uri)) return t('Qualquer usuário autenticado da AWS');
    if (/LogDelivery$/.test(g.uri)) return t('Entrega de logs do S3');
    return g.uri;
  }
  return g.grantee || '—';
}

function propEntries(h) {
  return [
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
}

function headerEntries(h) {
  const httpDate = (iso) => (iso ? new Date(iso).toUTCString() : null);
  return [
    ['Content-Type', h.contentType],
    ['Content-Length', h.size != null ? String(h.size) : null],
    ['Cache-Control', h.cacheControl],
    ['Content-Disposition', h.contentDisposition],
    ['Content-Encoding', h.contentEncoding],
    ['Content-Language', h.contentLanguage],
    ['Expires', h.expires],
    ['ETag', h.etag],
    ['Last-Modified', httpDate(h.lastModified)],
    ['x-amz-storage-class', h.storageClass],
    ['x-amz-server-side-encryption', h.serverSideEncryption],
    ['x-amz-server-side-encryption-aws-kms-key-id', h.sseKmsKeyId],
    ['x-amz-version-id', h.versionId],
    ['x-amz-website-redirect-location', h.websiteRedirectLocation],
    ...Object.entries(h.metadata || {}).map(([k, v]) => [`x-amz-meta-${k}`, v]),
  ].filter(([, v]) => v != null && v !== '');
}

const DETAIL_LOADER = {
  head: (r) => api.s3.head(state.accountId, state.bucket.name, r.key),
  acl: (r) => api.s3.acl(state.accountId, state.bucket.name, r.key),
  tags: (r) => api.s3.tags(state.accountId, state.bucket.name, r.key),
  versions: (r) => api.s3.versions(state.accountId, state.bucket.name, r.key),
  preview: (r) => api.s3.preview(state.accountId, state.bucket.name, r.key),
};
const TAB_SOURCE = { permissions: 'acl', headers: 'head', tags: 'tags', properties: 'head', preview: 'preview', versions: 'versions' };

function clearDetailCache() {
  PANEL.detailCache.clear();
}

// chamado quando a seleção muda: recarrega a aba de detalhes com atraso curto
function panelOnSelection() {
  if (!panelVisible() || !DETAIL_TABS.has(PANEL.tab)) return;
  clearTimeout(PANEL.detailTimer);
  PANEL.detailTimer = setTimeout(renderPanel, 180);
}

function detailTarget() {
  if (!state.bucket) return { msg: t('Selecione um bucket.') };
  const sel = selectedRows();
  if (!sel.length) return { msg: t('Selecione um arquivo na lista para ver os detalhes.') };
  if (sel.length > 1) return { msg: t('Selecione apenas um arquivo.') };
  const r = sel[0];
  if (r.type === 'folder') return { folder: r };
  return { file: r };
}

function kvTable(entries, cls = '') {
  return el('table', { class: `grid kv-grid ${cls}` },
    el('tbody', {}, entries.map(([k, v]) => el('tr', {}, el('th', {}, k), el('td', { class: 'selectable' }, v instanceof Node ? v : String(v))))));
}

function renderDetailData(tab, data, r) {
  switch (tab) {
    case 'properties':
      return kvTable(propEntries(data));
    case 'headers':
      return kvTable(headerEntries(data), 'mono');
    case 'tags':
      return data.length
        ? el('table', { class: 'grid' }, el('thead', {}, el('tr', {}, el('th', {}, t('Chave')), el('th', {}, t('Valor')))),
          el('tbody', {}, data.map((x) => el('tr', {}, el('td', { class: 'selectable' }, x.key), el('td', { class: 'selectable' }, x.value)))))
        : el('div', { class: 'panel-empty' }, t('Este arquivo não tem tags.'));
    case 'permissions':
      return el('div', {},
        el('div', { class: 'panel-note' }, t('Proprietário: {owner}', { owner: data.owner || '—' })),
        data.grants.length
          ? el('table', { class: 'grid' },
            el('thead', {}, el('tr', {}, el('th', {}, t('Beneficiário')), el('th', {}, t('Tipo')), el('th', {}, t('Permissão')))),
            el('tbody', {}, data.grants.map((g) => el('tr', {},
              el('td', { class: 'selectable', title: g.uri || g.grantee }, granteeLabel(g)),
              el('td', { class: 'muted' }, g.type),
              el('td', {}, PERMISSION_LABEL[g.permission] ? `${t(PERMISSION_LABEL[g.permission])} (${g.permission})` : g.permission)))))
          : el('div', { class: 'panel-empty' }, t('Nenhuma permissão concedida (ACL vazia).')));
    case 'versions':
      return data.length
        ? el('table', { class: 'grid' },
          el('thead', {}, el('tr', {}, el('th', {}, t('Version ID')), el('th', {}, t('Modificado')), el('th', { class: 'num' }, t('Tamanho')), el('th', {}, t('Classe')), el('th', {}, ''))),
          el('tbody', {}, data.map((v) => el('tr', { class: v.deleteMarker ? 'muted' : '' },
            el('td', { class: 'selectable mono' }, v.versionId || 'null'),
            el('td', {}, formatDate(v.lastModified)),
            el('td', { class: 'num' }, v.deleteMarker ? '' : formatSize(v.size)),
            el('td', { class: 'muted' }, v.storageClass),
            el('td', {}, [v.isLatest ? el('span', { class: 'pill ok' }, t('Atual')) : null, v.deleteMarker ? el('span', { class: 'pill' }, t('Marcador de exclusão')) : null])))))
        : el('div', { class: 'panel-empty' }, t('Nenhuma versão encontrada.'));
    case 'preview':
      if (data.kind === 'image') return el('div', { class: 'preview-image' }, el('img', { src: data.dataUrl, alt: r.name }));
      if (data.kind === 'text') {
        return el('div', { class: 'preview-text' },
          data.truncated ? el('div', { class: 'panel-note' }, t('Mostrando os primeiros {size} de {total}.', { size: formatSize(data.text.length), total: formatSize(data.size) })) : null,
          el('pre', { class: 'selectable' }, data.text));
      }
      if (data.kind === 'too-big') return el('div', { class: 'panel-empty' }, t('Imagem grande demais para pré-visualizar ({size}).', { size: formatSize(data.size) }));
      return el('div', { class: 'panel-empty' }, t('Pré-visualização indisponível para este tipo de arquivo ({type}).', { type: data.contentType || '?' }));
    default:
      return null;
  }
}

function renderDetailTab(tab) {
  const target = detailTarget();
  if (target.msg) return [el('div', { class: 'panel-scroll' }, el('div', { class: 'panel-empty' }, target.msg))];
  if (target.folder) {
    const f = target.folder;
    if (tab === 'properties') {
      return [el('div', { class: 'panel-scroll pad' }, kvTable([
        [t('Pasta'), f.name],
        [t('Prefixo'), f.key],
        ['S3 URI', `s3://${state.bucket.name}/${f.key}`],
      ]))];
    }
    return [el('div', { class: 'panel-scroll' }, el('div', { class: 'panel-empty' }, t('Disponível apenas para arquivos.')))];
  }
  const r = target.file;
  const src = TAB_SOURCE[tab];
  const ck = `${state.accountId}|${state.bucket.name}|${r.key}|${src}`;
  const hit = PANEL.detailCache.get(ck);
  const wrap = el('div', { class: 'panel-scroll pad' });
  if (!hit) {
    wrap.append(el('div', { class: 'panel-empty' }, el('span', { class: 'spinner' }), ' ', t('Carregando…')));
    PANEL.detailCache.set(ck, { pending: true });
    DETAIL_LOADER[src](r).then(
      (data) => PANEL.detailCache.set(ck, { data }),
      (err) => PANEL.detailCache.set(ck, { error: err.message })
    ).finally(() => {
      if (DETAIL_TABS.has(PANEL.tab) && TAB_SOURCE[PANEL.tab] === src) renderPanel();
    });
  } else if (hit.pending) {
    wrap.append(el('div', { class: 'panel-empty' }, el('span', { class: 'spinner' }), ' ', t('Carregando…')));
  } else if (hit.error) {
    wrap.append(el('div', { class: 'panel-empty error' }, hit.error));
  } else {
    wrap.append(renderDetailData(tab, hit.data, r));
  }
  const footer = el('div', { class: 'panel-footer' },
    el('div', { class: 'pf-group' }, el('span', { class: 'pf-path', title: r.key }, r.key)),
    el('div', { class: 'pf-group' }, el('button', {
      type: 'button',
      class: 'pf-btn',
      onclick: () => {
        PANEL.detailCache.delete(ck);
        renderPanel();
      },
    }, '⟳ ', t('Recarregar'))));
  return [wrap, footer];
}

// ------------------------------------------------------------ log

const LOG_LEVEL = { info: 'Info', ok: 'Sucesso', error: 'Erro' };

function renderLogTab() {
  const rows = PANEL.log.slice(-1000).reverse();
  const body = el('div', { class: 'panel-scroll' },
    rows.length
      ? el('table', { class: 'grid log-grid' },
        el('colgroup', {}, el('col', { style: 'width:150px' }), el('col', { style: 'width:90px' }), el('col')),
        el('thead', {}, el('tr', {}, el('th', {}, t('Hora')), el('th', {}, t('Tipo')), el('th', {}, t('Mensagem')))),
        el('tbody', {}, rows.map((x) => el('tr', { class: `log ${x.level}` },
          el('td', { class: 'muted' }, x.time.toLocaleString(I18n.locale())),
          el('td', { class: 'log-level' }, t(LOG_LEVEL[x.level] || x.level)),
          el('td', { class: 'selectable', title: x.text }, x.text)))))
      : el('div', { class: 'panel-empty' }, t('Nenhum evento registrado nesta sessão.')));
  const footer = el('div', { class: 'panel-footer' },
    el('div', { class: 'pf-group' }, el('span', { class: 'pf-path' }, t('{n} evento(s)', { n: formatNum(PANEL.log.length) }))),
    el('div', { class: 'pf-group' },
      el('button', {
        type: 'button',
        class: 'pf-btn',
        disabled: !PANEL.log.length,
        onclick: () => copyText(PANEL.log.map((x) => `${x.time.toISOString()}\t${x.level}\t${x.text}`).join('\n')),
      }, t('Copiar log')),
      el('button', {
        type: 'button',
        class: 'pf-btn',
        disabled: !PANEL.log.length,
        onclick: () => {
          PANEL.log = [];
          renderPanel();
        },
      }, t('Limpar log'))));
  return [body, footer];
}

// ------------------------------------------------------------ render

let panelRenderPending = false;
function schedulePanelRender() {
  if (panelRenderPending) return;
  panelRenderPending = true;
  const run = () => {
    if (!panelRenderPending) return;
    panelRenderPending = false;
    renderPanel();
  };
  requestAnimationFrame(run);
  setTimeout(run, 120);
}

function renderPanelTabs() {
  const n = state.transfers.size;
  const active = allTasks().filter((x) => x.status === 'running' || x.status === 'queued').length;
  $('#panel-tabs').replaceChildren(...PANEL_TABS.map(([id, label]) => el('button', {
    type: 'button',
    role: 'tab',
    class: `panel-tab${PANEL.tab === id ? ' active' : ''}`,
    'aria-selected': String(PANEL.tab === id),
    onclick: () => {
      PANEL.tab = id;
      renderPanel();
    },
  }, t(label), id === 'tasks' && n ? el('span', { class: `tab-count${active ? ' busy' : ''}` }, String(n)) : null,
  id === 'log' && PANEL.log.some((x) => x.level === 'error') ? el('span', { class: 'tab-dot' }) : null)),
  el('span', { class: 'panel-tabs-fill' }),
  el('button', { type: 'button', class: 'icon-btn', title: t('Ocultar painel (Ctrl+J)'), onclick: () => togglePanel(false) }, '▾'));
}

function renderPanel() {
  renderPanelTabs();
  if (!panelVisible()) return;
  const body = $('#panel-body');
  const keepScroll = body.querySelector('.panel-scroll')?.scrollTop || 0;
  let parts;
  if (PANEL.tab === 'tasks') parts = renderTasksTab();
  else if (PANEL.tab === 'log') parts = renderLogTab();
  else parts = renderDetailTab(PANEL.tab);
  body.replaceChildren(...parts.filter(Boolean));
  const sc = body.querySelector('.panel-scroll');
  if (sc && (PANEL.tab === 'tasks' || PANEL.tab === 'log')) sc.scrollTop = keepScroll;
}

function initPanel() {
  try {
    togglePanel(localStorage.getItem('panelHidden') !== '1');
  } catch {
    togglePanel(true);
  }
  renderPanel();
}
