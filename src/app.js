import {
  addItem,
  deleteItem,
  filterItems,
  getStats,
  importFeedItems,
  mergeStates,
  parseFeed,
  normalizeState,
  toggleRead,
  todayYMD,
} from './logic.js';
import {
  SESSION_KEYS,
  pairSyncDevice,
  pullStateFromSync,
  pushStateToSync,
  readSessionValue,
  writeSessionValue,
} from './sync.js';

const STORAGE_KEY = 'noticias_app_v1';
const SYNC_APP = 'noticias';

let state = loadState();
const ui = { query: '', tag: 'ALL', sort: 'date_desc', unreadOnly: false };

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return normalizeState(null);
    return normalizeState(JSON.parse(raw));
  } catch {
    return normalizeState(null);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota
  }
}

function setStatus(message, kind = 'ok') {
  const el = document.getElementById('syncStatus');
  if (!el) return;
  el.textContent = message;
  el.className = kind === 'err' ? 'error' : 'ok';
}

function renderStats() {
  const stats = getStats(state.items);
  const el = document.getElementById('stats');
  el.replaceChildren();
  const parts = [
    ['Noticias', stats.total],
    ['Sin leer', stats.unread],
    ['Leídas', stats.read],
  ];
  for (const [label, value] of parts) {
    const pill = document.createElement('span');
    pill.className = 'pill';
    pill.append(`${label}: `);
    const strong = document.createElement('strong');
    strong.textContent = String(value);
    pill.append(strong);
    el.append(pill);
  }
  const tagSelect = document.getElementById('tagFilter');
  const current = ui.tag;
  tagSelect.replaceChildren();
  const all = document.createElement('option');
  all.value = 'ALL';
  all.textContent = 'Todas';
  tagSelect.append(all);
  for (const tag of stats.tags) {
    const opt = document.createElement('option');
    opt.value = tag;
    opt.textContent = `#${tag}`;
    tagSelect.append(opt);
  }
  tagSelect.value = stats.tags.includes(current.toLowerCase()) ? current : 'ALL';
  ui.tag = tagSelect.value;
}

function renderList() {
  const list = document.getElementById('newsList');
  const empty = document.getElementById('emptyMsg');
  list.replaceChildren();
  const items = filterItems(state.items, ui);
  empty.classList.toggle('hidden', items.length > 0);
  for (const item of items) {
    const li = document.createElement('li');
    li.className = `item${item.read ? ' read' : ''}`;

    const main = document.createElement('div');
    main.className = 'item-main';
    const title = document.createElement('p');
    title.className = 'item-title';
    if (item.url) {
      const a = document.createElement('a');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = item.title;
      title.append(a);
    } else {
      title.textContent = item.title;
    }
    main.append(title);

    const meta = document.createElement('div');
    meta.className = 'item-meta';
    const metaParts = [item.source, item.date].filter(Boolean);
    if (metaParts.length) {
      const span = document.createElement('span');
      span.textContent = metaParts.join(' · ');
      meta.append(span);
    }
    if (item.sightRef) {
      const sightEl = document.createElement('span');
      sightEl.className = 'tag';
      sightEl.title = 'Referencia para relacionar con Sight';
      sightEl.textContent = `Sight: ${item.sightRef}`;
      meta.append(sightEl);
    }
    for (const tag of item.tags) {
      const tagEl = document.createElement('span');
      tagEl.className = 'tag';
      tagEl.textContent = `#${tag}`;
      meta.append(tagEl);
    }
    if (meta.childNodes.length) main.append(meta);

    if (item.summary) {
      const summary = document.createElement('p');
      summary.className = 'muted';
      summary.style.margin = '6px 0 0';
      summary.textContent = item.summary;
      main.append(summary);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';
    const readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.textContent = item.read ? 'No leída' : 'Leída';
    readBtn.addEventListener('click', () => {
      state = toggleRead(state, item.id);
      saveState();
      render();
    });
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'danger';
    delBtn.textContent = 'Borrar';
    delBtn.addEventListener('click', () => {
      if (!window.confirm('¿Borrar esta noticia?')) return;
      state = deleteItem(state, item.id);
      saveState();
      render();
    });
    actions.append(readBtn, delBtn);

    li.append(main, actions);
    list.append(li);
  }
}

function render() {
  renderStats();
  renderList();
}

function setupForm() {
  const form = document.getElementById('newsForm');
  const dateInput = document.getElementById('date');
  dateInput.value = todayYMD();
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const errorEl = document.getElementById('formError');
    errorEl.textContent = '';
    try {
      state = addItem(state, {
        title: document.getElementById('title').value,
        source: document.getElementById('source').value,
        url: document.getElementById('url').value,
        date: document.getElementById('date').value,
        tags: document.getElementById('tags').value,
        sightRef: document.getElementById('sightRef').value,
        summary: document.getElementById('summary').value,
      });
      saveState();
      form.reset();
      dateInput.value = todayYMD();
      render();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : 'No se pudo añadir la noticia.';
    }
  });
}

function setupFilters() {
  document.getElementById('search').addEventListener('input', (e) => {
    ui.query = e.target.value;
    renderList();
  });
  document.getElementById('tagFilter').addEventListener('change', (e) => {
    ui.tag = e.target.value;
    renderList();
  });
  document.getElementById('sort').addEventListener('change', (e) => {
    ui.sort = e.target.value;
    renderList();
  });
  document.getElementById('unreadOnly').addEventListener('change', (e) => {
    ui.unreadOnly = e.target.checked;
    renderList();
  });
}

function importXml(xmlText) {
  const statusEl = document.getElementById('feedStatus');
  try {
    const feed = parseFeed(xmlText);
    const result = importFeedItems(state, feed);
    state = result.state;
    saveState();
    render();
    statusEl.className = 'ok';
    statusEl.textContent = `Feed "${feed.source || 'RSS'}": ${result.added} nuevas, ${result.skipped} omitidas.`;
  } catch (err) {
    statusEl.className = 'error';
    statusEl.textContent = err instanceof Error ? err.message : 'No se pudo importar el feed.';
  }
}

function setupFeedImport() {
  document.getElementById('feedImportBtn').addEventListener('click', () => {
    importXml(document.getElementById('feedXml').value);
  });
  document.getElementById('feedFetchBtn').addEventListener('click', async () => {
    const url = document.getElementById('feedUrl').value.trim();
    const statusEl = document.getElementById('feedStatus');
    if (!url) {
      statusEl.className = 'error';
      statusEl.textContent = 'Introduce la URL del feed.';
      return;
    }
    statusEl.className = 'ok';
    statusEl.textContent = 'Descargando feed…';
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      importXml(await res.text());
    } catch {
      statusEl.className = 'error';
      statusEl.textContent = 'No se pudo descargar (bloqueo CORS o red). Pega el XML abajo y pulsa "Importar XML pegado".';
    }
  });
}

function setupSync() {
  const passInput = document.getElementById('syncPassphrase');
  passInput.value = readSessionValue(SESSION_KEYS.syncPassphrase);
  passInput.addEventListener('input', (e) => {
    writeSessionValue(SESSION_KEYS.syncPassphrase, e.target.value.trim());
  });

  document.getElementById('pairBtn').addEventListener('click', async () => {
    const code = document.getElementById('pairCode').value.trim();
    if (!code) {
      setStatus('Introduce el código de emparejamiento.', 'err');
      return;
    }
    setStatus('Emparejando…');
    const result = await pairSyncDevice(code);
    if (!result.ok || !result.token) {
      setStatus(result.error || 'No se pudo emparejar.', 'err');
      return;
    }
    writeSessionValue(SESSION_KEYS.syncToken, result.token);
    document.getElementById('pairCode').value = '';
    const scopes = result.scopes?.length ? result.scopes.join(', ') : 'sin alcances';
    setStatus(`Dispositivo emparejado (${scopes}). Configura la frase y pulsa Sincronizar ahora.`);
  });

  document.getElementById('syncBtn').addEventListener('click', async () => {
    const token = readSessionValue(SESSION_KEYS.syncToken).trim();
    const passphrase = readSessionValue(SESSION_KEYS.syncPassphrase).trim();
    if (!token) {
      setStatus('Empareja este dispositivo con un código de un solo uso.', 'err');
      return;
    }
    if (!passphrase) {
      setStatus('Escribe la frase de cifrado compartida.', 'err');
      return;
    }
    setStatus('Sincronizando…');
    const pulled = await pullStateFromSync({ app: SYNC_APP, token, passphrase });
    if (!pulled.ok) {
      setStatus(pulled.error || 'No se pudieron leer los datos remotos.', 'err');
      return;
    }
    let merged;
    let baseVersion;
    if (pulled.notFound) {
      merged = state;
      baseVersion = 0;
    } else {
      const remote = normalizeState(pulled.state);
      merged = mergeStates(state, remote);
      baseVersion = pulled.version ?? 0;
    }
    const pushed = await pushStateToSync({ app: SYNC_APP, token, state: merged, passphrase, baseVersion });
    if (!pushed.ok) {
      setStatus(pushed.error || 'No se pudo guardar en Personal OS.', 'err');
      return;
    }
    state = merged;
    saveState();
    render();
    setStatus(`Sincronizado con Personal OS (v${pushed.version ?? '?'}).`);
  });
}

setupForm();
setupFilters();
setupFeedImport();
setupSync();
render();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
