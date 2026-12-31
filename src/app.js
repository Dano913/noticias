import {
  addItem,
  deleteItem,
  filterItems,
  getStats,
  importFeedItems,
  mergeStates,
  parseFeed,
  normalizeState,
  updateItem,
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

let storageReadBlocked = false;
let state = loadState();
const ui = { query: '', tag: 'ALL', sort: 'date_desc', unreadOnly: false, editingId: null, editDraft: null };

function setStorageStatus(message, kind = 'ok') {
  const el = document.getElementById('storageStatus');
  if (!el) return;
  el.textContent = message;
  el.className = kind === 'err' ? 'error' : 'ok';
}

function loadState() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    storageReadBlocked = true;
    setStorageStatus('No se pudieron leer las noticias locales. Se bloquean los guardados para proteger los datos existentes.', 'err');
    return normalizeState(null);
  }
  if (!raw) return normalizeState(null);
  try {
    return normalizeState(JSON.parse(raw));
  } catch {
    storageReadBlocked = true;
    setStorageStatus('Los datos locales no se pudieron leer. Se bloquean los guardados para no sobrescribirlos.', 'err');
    return normalizeState(null);
  }
}

function saveState(nextState) {
  if (storageReadBlocked) {
    setStorageStatus('No se guardaron los cambios porque no se pudieron leer los datos locales. Recarga la app después de revisar el almacenamiento.', 'err');
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    setStorageStatus('');
    return true;
  } catch {
    setStorageStatus('No se pudieron guardar los cambios en este dispositivo. Libera espacio o revisa los permisos del navegador e inténtalo de nuevo.', 'err');
    return false;
  }
}

function commitState(nextState) {
  if (!saveState(nextState)) return false;
  state = nextState;
  return true;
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
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.textContent = 'Editar';
    editBtn.setAttribute('aria-label', `Editar: ${item.title}`);
    editBtn.addEventListener('click', () => {
      if (ui.editingId && ui.editingId !== item.id) return;
      ui.editingId = item.id;
      ui.editDraft = null;
      renderList();
      document.querySelector('.item-edit-form input')?.focus();
    });
    const readBtn = document.createElement('button');
    readBtn.type = 'button';
    readBtn.textContent = item.read ? 'No leída' : 'Leída';
    readBtn.setAttribute('aria-label', `${item.read ? 'Marcar como no leída' : 'Marcar como leída'}: ${item.title}`);
    readBtn.addEventListener('click', () => {
      if (commitState(toggleRead(state, item.id))) render();
    });
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'danger';
    delBtn.textContent = 'Borrar';
    delBtn.setAttribute('aria-label', `Borrar: ${item.title}`);
    delBtn.addEventListener('click', () => {
      if (!window.confirm('¿Borrar esta noticia?')) return;
      if (commitState(deleteItem(state, item.id))) render();
    });
    if (ui.editingId && ui.editingId !== item.id) {
      editBtn.disabled = true;
      readBtn.disabled = true;
      delBtn.disabled = true;
    }
    actions.append(editBtn, readBtn, delBtn);

    if (ui.editingId === item.id) {
      li.append(createEditForm(item));
      list.append(li);
      continue;
    }

    li.append(main, actions);
    list.append(li);
  }
}

function createEditForm(item) {
  const form = document.createElement('form');
  form.className = 'item-edit-form';
  form.autocomplete = 'off';
  const grid = document.createElement('div');
  grid.className = 'edit-grid';
  const fields = {};
  const values = ui.editDraft?.id === item.id ? ui.editDraft.values : {
    title: item.title,
    source: item.source,
    date: item.date,
    url: item.url,
    tags: item.tags.join(', '),
    sightRef: item.sightRef,
    summary: item.summary,
  };

  function addField(name, labelText, value, options = {}) {
    const label = document.createElement('label');
    label.className = `field${options.full ? ' field-full' : ''}`;
    label.append(document.createTextNode(labelText));
    const control = document.createElement(options.multiline ? 'textarea' : 'input');
    control.name = name;
    if (!options.multiline) control.type = options.type || 'text';
    if (options.maxLength) control.maxLength = options.maxLength;
    if (options.required) control.required = true;
    control.value = value || '';
    label.append(control);
    grid.append(label);
    fields[name] = control;
  }

  addField('title', 'Título *', values.title, { required: true, maxLength: 220 });
  addField('source', 'Fuente', values.source, { maxLength: 120 });
  addField('date', 'Fecha', values.date, { type: 'date' });
  addField('url', 'Enlace', values.url, { maxLength: 2000 });
  addField('tags', 'Etiquetas', values.tags, { maxLength: 200 });
  addField('sightRef', 'Referencia Sight', values.sightRef, { maxLength: 80 });
  addField('summary', 'Resumen / nota', values.summary, { multiline: true, maxLength: 2000, full: true });

  form.addEventListener('input', () => {
    ui.editDraft = {
      id: item.id,
      values: Object.fromEntries(Object.entries(fields).map(([name, control]) => [name, control.value])),
    };
  });

  const actions = document.createElement('div');
  actions.className = 'actions edit-actions';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'primary';
  saveBtn.textContent = 'Guardar cambios';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancelar';
  cancelBtn.addEventListener('click', () => {
    ui.editingId = null;
    ui.editDraft = null;
    renderList();
  });
  const errorEl = document.createElement('span');
  errorEl.className = 'error';
  errorEl.setAttribute('role', 'alert');
  actions.append(saveBtn, cancelBtn, errorEl);
  form.append(grid, actions);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    errorEl.textContent = '';
    try {
      const nextState = updateItem(state, item.id, {
        title: fields.title.value,
        source: fields.source.value,
        date: fields.date.value,
        url: fields.url.value,
        tags: fields.tags.value,
        sightRef: fields.sightRef.value,
        summary: fields.summary.value,
      });
      if (!commitState(nextState)) return;
      ui.editingId = null;
      ui.editDraft = null;
      render();
    } catch (err) {
      errorEl.textContent = err instanceof Error ? err.message : 'No se pudieron guardar los cambios.';
    }
  });
  return form;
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
      const nextState = addItem(state, {
        title: document.getElementById('title').value,
        source: document.getElementById('source').value,
        url: document.getElementById('url').value,
        date: document.getElementById('date').value,
        tags: document.getElementById('tags').value,
        sightRef: document.getElementById('sightRef').value,
        summary: document.getElementById('summary').value,
      });
      if (!commitState(nextState)) return;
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

function importXml(xmlText, tags = []) {
  const statusEl = document.getElementById('feedStatus');
  try {
    const feed = parseFeed(xmlText);
    const result = importFeedItems(state, feed, { tags });
    if (!commitState(result.state)) {
      statusEl.className = 'error';
      statusEl.textContent = 'No se importaron noticias porque falló el guardado local. Puedes volver a intentarlo.';
      return;
    }
    render();
    statusEl.className = 'ok';
    statusEl.textContent = `Feed "${feed.source || 'RSS'}": ${result.added} nuevas, ${result.skipped} omitidas.`;
  } catch (err) {
    statusEl.className = 'error';
    statusEl.textContent = err instanceof Error ? err.message : 'No se pudo importar el feed.';
  }
}

function setupFeedImport() {
  const preset = document.getElementById('feedPreset');
  let feedCatalog = [];
  fetch('./config/news-sources.json')
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then((catalog) => {
      feedCatalog = Array.isArray(catalog.feeds) ? catalog.feeds : [];
      const categories = new Map();
      for (const feed of feedCatalog) {
        if (!categories.has(feed.categoryLabel)) {
          const group = document.createElement('optgroup');
          group.label = feed.categoryLabel;
          categories.set(feed.categoryLabel, group);
          preset.append(group);
        }
        const option = document.createElement('option');
        option.value = feed.id;
        option.textContent = feed.source;
        categories.get(feed.categoryLabel).append(option);
      }
    })
    .catch(() => {
      document.getElementById('feedStatus').textContent = 'No se pudo cargar el catálogo de feeds.';
    });
  preset.addEventListener('change', () => {
    const selected = feedCatalog.find((feed) => feed.id === preset.value);
    if (selected) document.getElementById('feedUrl').value = selected.url;
  });
  document.getElementById('feedImportBtn').addEventListener('click', () => {
    const selected = feedCatalog.find((feed) => feed.id === preset.value);
    importXml(document.getElementById('feedXml').value, selected ? [selected.category] : []);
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
      const selected = feedCatalog.find((feed) => feed.id === preset.value);
      importXml(await res.text(), selected ? [selected.category] : []);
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
    if (!commitState(merged)) {
      state = merged;
      render();
      setStatus('Sincronizado con Personal OS, pero no se pudo guardar una copia local. Revisa el aviso de almacenamiento.', 'err');
      return;
    }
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
