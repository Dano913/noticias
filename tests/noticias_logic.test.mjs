import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItem,
  deleteItem,
  emptyState,
  filterItems,
  getStats,
  isValidYMD,
  importFeedItems,
  mergeStates,
  normalizeState,
  parseFeed,
  normalizeTags,
  normalizeUrl,
  toggleRead,
  updateItem,
} from '../src/logic.js';

const NOW = Date.parse('2026-12-22T10:00:00Z');

test('normalizeTags y normalizeUrl sanean entradas', () => {
  assert.deepEqual(normalizeTags('#Macro, tipos, macro,  , inflación'), ['macro', 'tipos', 'inflación']);
  assert.equal(normalizeUrl('example.com/a'), 'https://example.com/a');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  assert.equal(normalizeUrl(''), '');
});

test('isValidYMD valida fechas reales', () => {
  assert.equal(isValidYMD('2026-12-22'), true);
  assert.equal(isValidYMD('2026-02-29'), false);
  assert.equal(isValidYMD('2024-02-29'), true);
  assert.equal(isValidYMD('22-12-2026'), false);
});

test('normalizeState descarta elementos inválidos y duplicados', () => {
  const state = normalizeState({
    updatedAt: 5,
    items: [
      { id: 'a', title: 'A', tags: 'uno, dos' },
      { id: 'a', title: 'Duplicada' },
      { id: 'b', title: '' },
      null,
    ],
  });
  assert.equal(state.schemaVersion, 1);
  assert.equal(state.items.length, 1);
  assert.equal(state.items[0].title, 'A');
  assert.deepEqual(state.items[0].tags, ['uno', 'dos']);
});

test('addItem valida y crea la noticia', () => {
  const s0 = emptyState();
  assert.throws(() => addItem(s0, { title: '   ' }), /obligatorio/);
  const s1 = addItem(s0, { title: 'Tipos BCE', source: 'Reuters', url: 'reuters.com', tags: 'macro,tipos' }, { nowMs: NOW, id: 'news_1' });
  assert.equal(s1.items.length, 1);
  assert.equal(s1.items[0].id, 'news_1');
  assert.equal(s1.items[0].url, 'https://reuters.com/');
  assert.equal(s1.items[0].date, '2026-12-22');
  assert.equal(s1.updatedAt, NOW);
});

test('updateItem, toggleRead y deleteItem funcionan', () => {
  let s = addItem(emptyState(), { title: 'T1', tags: ['a'] }, { nowMs: NOW, id: 'n1' });
  s = updateItem(s, 'n1', { title: 'T1 bis', tags: 'b, c' }, NOW + 1);
  assert.equal(s.items[0].title, 'T1 bis');
  assert.deepEqual(s.items[0].tags, ['b', 'c']);
  s = toggleRead(s, 'n1', NOW + 2);
  assert.equal(s.items[0].read, true);
  s = deleteItem(s, 'n1', NOW + 3);
  assert.equal(s.items.length, 0);
  assert.throws(() => updateItem(s, 'noexiste', { title: 'X' }), /no encontrada/);
});

test('filterItems filtra por búsqueda, etiqueta, no leídas y ordena', () => {
  let s = addItem(emptyState(), { title: 'Inflación EE.UU.', source: 'BLS', date: '2026-12-20', tags: 'macro,eeuu' }, { nowMs: NOW, id: 'a' });
  s = addItem(s, { title: 'Tipos BCE', source: 'BCE', date: '2026-12-21', tags: 'macro,europa' }, { nowMs: NOW, id: 'b' });
  s = toggleRead(s, 'b', NOW);
  s = addItem(s, { title: 'Precio vivienda', source: 'Eurostat', date: '2026-12-19', tags: 'vivienda' }, { nowMs: NOW, id: 'c' });

  assert.deepEqual(filterItems(s.items).map((x) => x.id), ['b', 'a', 'c']);
  assert.deepEqual(filterItems(s.items, { sort: 'date_asc' }).map((x) => x.id), ['c', 'a', 'b']);
  assert.deepEqual(filterItems(s.items, { tag: 'eeuu' }).map((x) => x.id), ['a']);
  assert.deepEqual(filterItems(s.items, { tag: 'macro' }).map((x) => x.id), ['b', 'a']);
  assert.deepEqual(filterItems(s.items, { unreadOnly: true }).map((x) => x.id), ['a', 'c']);
  assert.deepEqual(filterItems(s.items, { query: 'eurostat' }).map((x) => x.id), ['c']);
  assert.deepEqual(filterItems(s.items, { sort: 'title_asc' }).map((x) => x.id), ['a', 'c', 'b']);
});

test('getStats y mergeStates combinan estados', () => {
  let a = addItem(emptyState(), { title: 'A', date: '2026-12-20', tags: 'macro' }, { nowMs: NOW, id: 'a' });
  a = addItem(a, { title: 'B', date: '2026-12-21', tags: 'tipos' }, { nowMs: NOW, id: 'b' });
  const stats = getStats(a.items);
  assert.equal(stats.total, 2);
  assert.equal(stats.unread, 2);
  assert.deepEqual(stats.tags, ['macro', 'tipos']);

  let remote = addItem(emptyState(), { title: 'A remota', date: '2026-12-20', tags: 'macro' }, { nowMs: NOW + 10, id: 'a' });
  remote = addItem(remote, { title: 'C', date: '2026-12-22' }, { nowMs: NOW, id: 'c' });
  const merged = mergeStates(a, remote);
  assert.equal(merged.items.length, 3);
  const mergedA = merged.items.find((x) => x.id === 'a');
  assert.equal(mergedA.title, 'A remota');
});

test('sightRef se normaliza y conserva al actualizar', () => {
  let s = addItem(emptyState(), { title: 'PIB EE.UU.', sightRef: ' GDP/US ' }, { nowMs: NOW, id: 'n1' });
  assert.equal(s.items[0].sightRef, 'GDP/US');
  s = updateItem(s, 'n1', { sightRef: 'INFLATION/US' }, NOW + 1);
  assert.equal(s.items[0].sightRef, 'INFLATION/US');
});

test('parseFeed lee RSS 2.0 y Atom, limpia HTML y fechas', () => {
  const rss = `<?xml version="1.0"?><rss><channel><title>BCE Noticias</title>
    <item><title><![CDATA[Tipos al 2%]]></title><link>https://ecb.europa.eu/a</link>
    <pubDate>Mon, 21 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Decisión del BCE&lt;/p&gt;</description></item>
    <item><title>Sin enlace</title><description>Solo texto</description></item>
  </channel></rss>`;
  const feed = parseFeed(rss);
  assert.equal(feed.source, 'BCE Noticias');
  assert.equal(feed.items.length, 2);
  assert.equal(feed.items[0].title, 'Tipos al 2%');
  assert.equal(feed.items[0].url, 'https://ecb.europa.eu/a');
  assert.equal(feed.items[0].date, '2026-12-21');
  assert.equal(feed.items[0].summary, 'Decisión del BCE');
  assert.equal(feed.items[1].url, '');

  const atom = `<feed><title>Eurostat</title><entry><title>Inflación UE</title><link href="https://ec.europa.eu/x"/><updated>2026-12-20T09:00:00Z</updated><summary>Baja al 2,1%</summary></entry></feed>`;
  const parsedAtom = parseFeed(atom);
  assert.equal(parsedAtom.source, 'Eurostat');
  assert.equal(parsedAtom.items[0].url, 'https://ec.europa.eu/x');
  assert.equal(parsedAtom.items[0].date, '2026-12-20');
  assert.throws(() => parseFeed(''), /vacío/);
  assert.throws(() => parseFeed('<rss><channel></channel></rss>'), /entradas/);
});

test('importFeedItems deduplica por URL y título/fecha y añade tag rss', () => {
  let s = addItem(emptyState(), { title: 'Existente', url: 'https://example.com/1' }, { nowMs: NOW, id: 'x' });
  const feed = {
    source: 'Feed',
    items: [
      { title: 'Repetida URL', url: 'https://example.com/1', date: '2026-12-22', summary: '' },
      { title: 'Nueva', url: 'https://example.com/2', date: '2026-12-22', summary: 'ok' },
      { title: 'Nueva', url: 'https://example.com/2', date: '2026-12-22', summary: 'dup' },
    ],
  };
  const res = importFeedItems(s, feed, { nowMs: NOW, idPrefix: 'test' });
  assert.equal(res.added, 1);
  assert.equal(res.skipped, 2);
  assert.equal(res.state.items.length, 2);
  const n = res.state.items.find((i) => i.title === 'Nueva');
  assert.equal(n.source, 'Feed');
  assert.deepEqual(n.tags, ['rss']);
});
