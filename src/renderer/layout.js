'use strict';

// Tamanhos ajustáveis pelo usuário: largura da barra lateral, largura das
// colunas da lista de arquivos e altura do painel inferior. Salvos no
// localStorage (preferência local da janela). Duplo clique numa alça volta ao
// tamanho padrão.

const SIDEBAR_DEFAULT = 280;
const SIDEBAR_MIN = 180;
const SIDEBAR_MAX = 640;
const PANEL_DEFAULT = 240;
const PANEL_MIN = 110;
const COL_DEFAULT = { name: 0, size: 110, date: 180, class: 150 }; // name 0 = ocupa o resto
const COL_MIN = { name: 140, size: 60, date: 90, class: 70 };

const layoutStore = {
  get(k) {
    try {
      return JSON.parse(localStorage.getItem(k));
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      if (v == null) localStorage.removeItem(k);
      else localStorage.setItem(k, JSON.stringify(v));
    } catch {}
  },
};

let lastResizeEnd = 0; // instante do fim do último arrasto (evita ordenar a coluna)

// arrasto genérico com o mouse; move(dx, dy) recebe o deslocamento total
function dragHandle(handle, { start, move, end, reset }) {
  handle.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const ctx = start ? start() : null;
    document.body.classList.add('resizing', handle.dataset.cursor || 'col');
    handle.classList.add('active');
    const onMove = (ev) => move(ev.clientX - x0, ev.clientY - y0, ctx);
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.classList.remove('resizing', 'row', 'col');
      handle.classList.remove('active');
      lastResizeEnd = performance.now();
      if (end) end(ctx);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
  if (reset) {
    handle.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      reset();
    });
  }
  // o clique que termina um arrasto não deve ordenar a coluna
  handle.addEventListener('click', (e) => e.stopPropagation());
}

// ------------------------------------------------------------ barra lateral

function setSidebarWidth(w) {
  const max = Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, window.innerWidth - 420));
  const v = Math.round(Math.min(max, Math.max(SIDEBAR_MIN, w)));
  $('#app').style.setProperty('--side-w', `${v}px`);
  return v;
}

function initSidebarResize() {
  const saved = layoutStore.get('sidebarWidth');
  if (saved) setSidebarWidth(saved);
  dragHandle($('#side-resizer'), {
    start: () => $('.sidebar').getBoundingClientRect().width,
    move: (dx, _dy, w0) => setSidebarWidth(w0 + dx),
    end: () => layoutStore.set('sidebarWidth', Math.round($('.sidebar').getBoundingClientRect().width)),
    reset: () => {
      setSidebarWidth(SIDEBAR_DEFAULT);
      layoutStore.set('sidebarWidth', null);
    },
  });
}

// ------------------------------------------------------------ colunas

let colWidths = null; // null = padrão (nome ocupa o espaço livre)

function applyColumns() {
  const cols = document.querySelectorAll('#object-cols col[data-col]');
  const custom = !!colWidths;
  cols.forEach((c) => {
    const id = c.dataset.col;
    const w = custom ? colWidths[id] : COL_DEFAULT[id];
    c.style.width = w ? `${w}px` : '';
  });
  // com larguras próprias, a coluna final absorve a sobra; sem, o nome absorve
  $('#object-cols .c-fill').style.width = custom ? '' : '8px'; // folga para a alça da última coluna
  $('table.objects').classList.toggle('custom-cols', custom);
}

function snapshotColumns() {
  const w = {};
  document.querySelectorAll('table.objects thead th[data-col]').forEach((th) => {
    w[th.dataset.col] = Math.round(th.getBoundingClientRect().width);
  });
  return w;
}

function initColumnResize() {
  const saved = layoutStore.get('columnWidths');
  if (saved && typeof saved === 'object') colWidths = { ...COL_DEFAULT, ...saved };
  applyColumns();
  document.querySelectorAll('table.objects thead th[data-col]').forEach((th) => {
    const id = th.dataset.col;
    const handle = el('span', { class: 'col-resizer', 'aria-hidden': 'true', title: t('Arraste para ajustar a largura (duplo clique restaura)') });
    th.append(handle);
    dragHandle(handle, {
      start: () => {
        if (!colWidths) colWidths = snapshotColumns();
        applyColumns();
        return colWidths[id];
      },
      move: (dx, _dy, w0) => {
        colWidths[id] = Math.max(COL_MIN[id], Math.round(w0 + dx));
        applyColumns();
      },
      end: () => layoutStore.set('columnWidths', colWidths),
      reset: resetColumns,
    });
  });
}

function resetColumns() {
  colWidths = null;
  layoutStore.set('columnWidths', null);
  applyColumns();
}

// títulos das alças são traduzidos
function relabelResizers() {
  document.querySelectorAll('.col-resizer').forEach((h) => {
    h.title = t('Arraste para ajustar a largura (duplo clique restaura)');
  });
  $('#side-resizer').title = t('Arraste para ajustar a largura (duplo clique restaura)');
  $('#panel-splitter').title = t('Arraste para ajustar a altura (duplo clique restaura)');
}

// ------------------------------------------------------------ painel inferior

function setPanelHeight(h) {
  const max = Math.max(PANEL_MIN, Math.round(window.innerHeight * 0.75));
  const v = Math.round(Math.min(max, Math.max(PANEL_MIN, h)));
  $('#app').style.setProperty('--panel-h', `${v}px`);
  return v;
}

function initPanelResize() {
  const saved = layoutStore.get('panelHeight');
  if (saved) setPanelHeight(saved);
  const sp = $('#panel-splitter');
  sp.dataset.cursor = 'row';
  dragHandle(sp, {
    start: () => $('#bottom-panel').getBoundingClientRect().height,
    move: (_dx, dy, h0) => setPanelHeight(h0 - dy),
    end: () => {
      layoutStore.set('panelHeight', Math.round($('#bottom-panel').getBoundingClientRect().height));
      VIRTUAL.rowH = 0;
      renderVisibleRows(true);
    },
    reset: () => {
      setPanelHeight(PANEL_DEFAULT);
      layoutStore.set('panelHeight', null);
    },
  });
}

function initLayout() {
  initSidebarResize();
  initColumnResize();
  initPanelResize();
  relabelResizers();
}
