import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'index.html', 'styles.css', 'manifest.webmanifest', 'sw.js',
  'src/app.js', 'src/logic.js', 'src/sync.js',
  'config/news-sources.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];
const missing = required.filter((rel) => !existsSync(path.join(root, rel)));
if (missing.length) {
  console.error('Faltan archivos:', missing.join(', '));
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
if (!manifest.name || !Array.isArray(manifest.icons) || manifest.icons.length === 0) {
  console.error('manifest.webmanifest inválido');
  process.exit(1);
}
const sw = readFileSync(path.join(root, 'sw.js'), 'utf8');
for (const rel of ['./index.html', './styles.css', './manifest.webmanifest', './sw.js', './src/app.js', './src/logic.js', './src/sync.js', './config/news-sources.json', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png']) {
  if (!sw.includes(rel)) { console.error(`sw.js no precachea ${rel}`); process.exit(1); }
}
const dist = path.join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const rel of ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js', 'src', 'config', 'icons']) {
  cpSync(path.join(root, rel), path.join(dist, rel), { recursive: true });
}
let bytes = 0;
for (const rel of required) bytes += statSync(path.join(dist, rel)).size;
console.log(`Build estático OK: dist/ (${required.length} archivos, ${bytes} bytes)`);
