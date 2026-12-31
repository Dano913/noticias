// Lógica pura de Noticias (sin DOM, testable en Node).

export const SCHEMA_VERSION = 1;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function emptyState() {
  return { schemaVersion: SCHEMA_VERSION, updatedAt: 0, items: [] };
}

export function todayYMD(nowMs = Date.now()) {
  const d = new Date(nowMs);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isValidYMD(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function normalizeTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,\n]/);
  const out = [];
  for (const item of list) {
    const tag = String(item || '').trim().toLowerCase().replace(/^#/, '');
    if (!tag) continue;
    if (tag.length > 30) continue;
    if (!out.includes(tag)) out.push(tag);
    if (out.length >= 12) break;
  }
  return out;
}

export function normalizeUrl(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const withProto = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withProto);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.toString().slice(0, 2000);
  } catch {
    return '';
  }
}

export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title ?? '').trim().slice(0, 220);
  const id = String(raw.id ?? '').trim();
  if (!id || !title) return null;
  return {
    id: id.slice(0, 120),
    title,
    source: String(raw.source ?? '').trim().slice(0, 120),
    url: normalizeUrl(raw.url),
    date: isValidYMD(raw.date) ? raw.date : '',
    summary: String(raw.summary ?? '').trim().slice(0, 2000),
    sightRef: String(raw.sightRef ?? '').trim().slice(0, 80),
    tags: normalizeTags(raw.tags),
    read: Boolean(raw.read),
    createdAt: Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : 0,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
  };
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return emptyState();
  const items = Array.isArray(raw.items)
    ? raw.items.map(normalizeItem).filter(Boolean)
    : [];
  const seen = new Set();
  const unique = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0,
    items: unique,
  };
}

function makeId(prefix, nowMs, random) {
  return `${prefix}_${nowMs.toString(36)}_${Math.floor(random * 1e6).toString(36)}`;
}

export function addItem(state, input, opts = {}) {
  const nowMs = opts.nowMs ?? Date.now();
  const title = String(input?.title ?? '').trim();
  if (!title) throw new Error('El título es obligatorio.');
  if (title.length > 220) throw new Error('El título es demasiado largo (máx. 220).');
  const id = opts.id || makeId('news', nowMs, opts.random ?? Math.random());
  const item = normalizeItem({
    id,
    title,
    source: input.source,
    url: input.url,
    date: isValidYMD(input.date) ? input.date : todayYMD(nowMs),
    summary: input.summary,
    sightRef: input.sightRef,
    tags: input.tags,
    read: Boolean(input.read),
    createdAt: nowMs,
    updatedAt: nowMs,
  });
  if (!item) throw new Error('No se pudo crear la noticia.');
  const base = normalizeState(state);
  return { ...base, updatedAt: nowMs, items: [item, ...base.items.filter((x) => x.id !== id)] };
}

export function updateItem(state, id, patch, nowMs = Date.now()) {
  const base = normalizeState(state);
  const current = base.items.find((x) => x.id === id);
  if (!current) throw new Error('Noticia no encontrada.');
  const nextTitle = patch.title !== undefined ? String(patch.title).trim() : current.title;
  if (!nextTitle) throw new Error('El título es obligatorio.');
  const merged = normalizeItem({
    ...current,
    ...patch,
    id,
    title: nextTitle,
    date: patch.date !== undefined ? (isValidYMD(patch.date) ? patch.date : current.date) : current.date,
    tags: patch.tags !== undefined ? normalizeTags(patch.tags) : current.tags,
    sightRef: patch.sightRef !== undefined ? String(patch.sightRef ?? '').trim().slice(0, 80) : current.sightRef,
    createdAt: current.createdAt,
    updatedAt: nowMs,
  });
  return {
    ...base,
    updatedAt: nowMs,
    items: base.items.map((x) => (x.id === id ? merged : x)),
  };
}

export function deleteItem(state, id, nowMs = Date.now()) {
  const base = normalizeState(state);
  return {
    ...base,
    updatedAt: nowMs,
    items: base.items.filter((x) => x.id !== id),
  };
}

export function toggleRead(state, id, nowMs = Date.now()) {
  const base = normalizeState(state);
  return {
    ...base,
    updatedAt: nowMs,
    items: base.items.map((x) => (x.id === id ? { ...x, read: !x.read, updatedAt: nowMs } : x)),
  };
}

export function filterItems(items, filters = {}) {
  const list = Array.isArray(items) ? items : [];
  const query = String(filters.query ?? '').trim().toLowerCase();
  const tag = String(filters.tag ?? 'ALL').trim().toLowerCase();
  const unreadOnly = Boolean(filters.unreadOnly);
  const sort = filters.sort || 'date_desc';
  const out = list.filter((item) => {
    if (unreadOnly && item.read) return false;
    if (tag !== 'all' && !item.tags.includes(tag)) return false;
    if (query) {
      const hay = `${item.title} ${item.source} ${item.summary} ${item.tags.join(' ')}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });
  const sorted = [...out];
  if (sort === 'date_asc') sorted.sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.title.localeCompare(b.title));
  else if (sort === 'title_asc') sorted.sort((a, b) => a.title.localeCompare(b.title));
  else sorted.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
  return sorted;
}

export function getStats(items) {
  const list = Array.isArray(items) ? items : [];
  const tags = new Set();
  let unread = 0;
  for (const item of list) {
    if (!item.read) unread++;
    for (const t of item.tags || []) tags.add(t);
  }
  return { total: list.length, unread, read: list.length - unread, tags: Array.from(tags).sort() };
}

export function mergeStates(local, remote) {
  const a = normalizeState(local);
  const b = normalizeState(remote);
  const map = new Map();
  for (const item of a.items) map.set(item.id, item);
  for (const item of b.items) {
    const existing = map.get(item.id);
    if (!existing || (item.updatedAt || 0) >= (existing.updatedAt || 0)) map.set(item.id, item);
  }
  const items = Array.from(map.values()).sort((x, y) =>
    (y.date || '').localeCompare(x.date || '') || (y.updatedAt || 0) - (x.updatedAt || 0)
  );
  return {
    schemaVersion: SCHEMA_VERSION,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
    items,
  };
}

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstTag(block, names) {
  for (const name of names) {
    const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
    const m = block.match(re);
    if (m && m[1] && m[1].trim()) return m[1];
  }
  return '';
}

function extractLink(block) {
  const rss = block.match(/<link(?:\s[^>]*)?>([\s\S]*?)<\/link>/i);
  if (rss && rss[1] && stripHtml(rss[1])) return normalizeUrl(stripHtml(rss[1]));
  const atom = block.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/i);
  if (atom && atom[1]) return normalizeUrl(atom[1]);
  const guid = block.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i);
  if (guid && /^https?:\/\//i.test(stripHtml(guid[1]))) return normalizeUrl(stripHtml(guid[1]));
  return '';
}

function toIsoDate(rawDate) {
  const text = stripHtml(rawDate);
  if (!text) return '';
  const ts = Date.parse(text);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function parseFeed(xmlText) {
  const xml = String(xmlText ?? '');
  if (!xml.trim()) throw new Error('El feed está vacío.');
  const isAtom = /<feed\b/i.test(xml);
  const blockRe = isAtom ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  const blocks = [];
  let match;
  while ((match = blockRe.exec(xml)) !== null) blocks.push(match[1]);
  if (blocks.length === 0) throw new Error('No se encontraron entradas RSS/Atom en el XML.');
  const channelBlock = xml.split(/<item\b|<entry\b/i)[0] || '';
  const source = stripHtml(firstTag(channelBlock, ['title'])).slice(0, 120);
  const items = [];
  for (const block of blocks) {
    const title = stripHtml(firstTag(block, ['title']));
    if (!title) continue;
    const rawSummary = firstTag(block, ['description', 'summary', 'content:encoded', 'content']);
    const rawDate = firstTag(block, ['pubDate', 'published', 'updated', 'dc:date', 'date']);
    items.push({
      title: title.slice(0, 220),
      url: extractLink(block),
      date: toIsoDate(rawDate),
      summary: stripHtml(rawSummary).slice(0, 1000),
    });
  }
  if (items.length === 0) throw new Error('El feed no contiene entradas válidas.');
  return { source, items };
}

export function importFeedItems(state, feed, opts = {}) {
  const base = normalizeState(state);
  const existingUrls = new Set(base.items.map((x) => x.url).filter(Boolean));
  const existingKeys = new Set(base.items.map((x) => `${x.title}|${x.date}`));
  const nowMs = opts.nowMs ?? Date.now();
  const maxItems = Math.max(1, Math.min(50, Number(opts.maxItems) || 20));
  let next = base;
  let added = 0;
  let skipped = 0;
  for (const entry of feed.items.slice(0, maxItems)) {
    const date = isValidYMD(entry.date) ? entry.date : todayYMD(nowMs);
    const key = `${entry.title}|${date}`;
    if ((entry.url && existingUrls.has(normalizeUrl(entry.url))) || existingKeys.has(key)) {
      skipped++;
      continue;
    }
    const itemId = `${opts.idPrefix || 'rss'}_${nowMs.toString(36)}_${added}`;
    next = addItem(next, {
      title: entry.title,
      source: feed.source || 'RSS',
      url: entry.url,
      date,
      summary: entry.summary,
      tags: ['rss', ...(Array.isArray(opts.tags) ? opts.tags : [])],
    }, { nowMs, id: itemId });
    if (entry.url) existingUrls.add(normalizeUrl(entry.url));
    existingKeys.add(key);
    added++;
  }
  return { state: next, added, skipped };
}
