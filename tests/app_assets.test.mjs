import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('index.html referencia hojas, manifest y módulos existentes', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="\.\/([^"?#]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 4);
  for (const rel of refs) assert.ok(existsSync(path.join(ROOT, rel)), `falta ${rel}`);
  assert.match(html, /src="\.\/src\/app\.js"/);
});

test('manifest.webmanifest es válido y sus iconos existen', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.ok(manifest.name && manifest.short_name && manifest.start_url);
  assert.equal(manifest.display, 'standalone');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);
  for (const icon of manifest.icons) {
    assert.ok(icon.sizes && icon.type === 'image/png');
    assert.ok(existsSync(path.join(ROOT, icon.src)), `falta icono ${icon.src}`);
  }
});

test('sw.js precachea todos los recursos declarados y existen', () => {
  const sw = read('sw.js');
  const match = sw.match(/const SHELL = (\[[\s\S]*?\]);/);
  assert.ok(match, 'SHELL no encontrado');
  const shell = JSON.parse(match[1]);
  assert.ok(shell.includes('./index.html'));
  assert.ok(shell.includes('./src/app.js'));
  assert.ok(shell.includes('./src/logic.js'));
  assert.ok(shell.includes('./src/sync.js'));
  for (const rel of shell) {
    if (rel === './') continue;
    assert.ok(existsSync(path.join(ROOT, rel.replace(/^\.\//, ''))), `falta ${rel}`);
  }
});

test('package.json define scripts sin dependencias externas', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.scripts.test && pkg.scripts.lint && pkg.scripts.build);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});
