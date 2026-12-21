// Встановлюваність і офлайн: manifest і список кешу service worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(root, p), 'utf8');

function walk(dir) {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs).flatMap((name) => {
    const p = join(abs, name);
    return statSync(p).isDirectory()
      ? walk(relative(root, p))
      : [relative(root, p).split(sep).join('/')];
  });
}

function precache() {
  const src = read('sw.js');
  const m = /const\s+PRECACHE\s*=\s*\[([\s\S]*?)\]/.exec(src);
  assert.ok(m, 'у sw.js немає масиву PRECACHE');
  return [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1].replace(/^\.\//, ''));
}

test('manifest: українська назва, standalone, відносні start_url/scope, іконки 192 і 512', () => {
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.lang, 'uk');
  assert.match(m.name, /[А-Яа-яІіЇїЄєҐґ]/);
  assert.ok(m.short_name);
  assert.equal(m.display, 'standalone');
  for (const key of ['start_url', 'scope']) {
    assert.ok(m[key], key);
    assert.ok(!m[key].startsWith('/') && !/^https?:/.test(m[key]), `${key} має бути відносним`);
  }
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192'));
  assert.ok(sizes.includes('512x512'));
  for (const icon of m.icons) {
    assert.ok(!icon.src.startsWith('/'), `відносний шлях іконки ${icon.src}`);
    assert.ok(existsSync(join(root, icon.src)), `немає файлу ${icon.src}`);
    const png = readFileSync(join(root, icon.src));
    assert.equal(png.subarray(1, 4).toString(), 'PNG', `${icon.src} не PNG`);
    const [w, hgt] = icon.sizes.split('x').map(Number);
    assert.equal(png.readUInt32BE(16), w, `${icon.src} ширина`);
    assert.equal(png.readUInt32BE(20), hgt, `${icon.src} висота`);
  }
});

test('оновлення кешу змінює також основний файл service worker', () => {
  const version = read('sw.js').match(/const\s+CACHE_VERSION\s*=\s*(\d+)\s*;/)?.[1];
  assert.ok(version);
  const imported = read('push-worker.js').match(/^import\s+['"]\.\/sw\.js\?v=(\d+)['"]/m)?.[1];
  assert.equal(imported, version, 'Оновіть ?v= в імпорті sw.js у push-worker.js разом із CACHE_VERSION');
});

test('sw.js: у кеші всі файли програми', () => {
  const list = precache();
  const required = [
    './', 'index.html', 'app.css', 'manifest.webmanifest', 'push-worker.js',
    ...walk('src'), ...walk('css'), ...walk('icons'), ...walk('images'),
  ].map((p) => p.replace(/^\.\//, ''));
  for (const f of required) assert.ok(list.includes(f), `не в PRECACHE: ${f || './'}`);
  for (const f of list) {
    if (f === '') continue;
    assert.ok(existsSync(join(root, f)), `у PRECACHE зайвий/неіснуючий файл: ${f}`);
  }
});

test('index.html підключає всі три таблиці стилів, manifest і app.js відносними шляхами', () => {
  const html = read('index.html');
  for (const href of ['app.css', 'css/screens.css', 'css/schemes.css', 'manifest.webmanifest', 'src/app.js']) {
    assert.ok(html.includes(`"${href}"`), href);
  }
  assert.ok(!/(href|src)="\//.test(html), 'абсолютні шляхи в index.html');
  assert.match(html, /<html lang="uk">/);
});

test('Штрих на домашньому екрані й під час завантаження', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const html = read('index.html');
  for (const icon of manifest.icons) assert.match(icon.src, /^icons\/shtrykh-/);
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable' && i.sizes === '512x512'));
  const touch = html.match(/rel="apple-touch-icon"[^>]*href="([^"]+)"/)[1];
  assert.equal(touch, 'icons/shtrykh-apple-touch-icon.png');
  const png = readFileSync(join(root, touch));
  assert.equal(png.readUInt32BE(16), 180);
  assert.equal(png.readUInt32BE(20), 180);
  assert.ok(html.includes('src="icons/shtrykh-icon-512.png"'));
});
