// node --test test/indexeddb.test.js — окремий Chrome, тимчасовий профіль, локальні модулі.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

// Вкажіть шлях до Chrome через CHROME_PATH. Для ізольованого CI можна задати параметр запуску.
const chrome = process.env.CHROME_PATH;

test('Chrome IndexedDB: обмін, відкат після перезапуску, історія, карта м’язів, захист від застарілого перегляду', {
  skip: chrome ? false : 'Задайте CHROME_PATH для тесту IndexedDB', timeout: 30000,
}, async t => {
  const server = createServer((request, response) => {
    if (request.url === '/') return response.end('<!doctype html><title>IndexedDB</title>');
    if (/^\/src\/(?:[a-z-]+\/)*[a-z0-9-]+\.js$/.test(request.url)) {
      const file = new URL('..' + request.url, import.meta.url);
      if (existsSync(file)) {
        response.setHeader('Content-Type', 'text/javascript');
        return response.end(readFileSync(file));
      }
    }
    response.writeHead(404).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const dir = mkdtempSync(join(tmpdir(), 'log-idb-'));
  const child = spawn(chrome, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    ...(process.env.CHROME_TEST_FLAG ? [process.env.CHROME_TEST_FLAG] : []),
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-background-networking', '--remote-debugging-port=0', '--user-data-dir=' + dir, origin + '/'],
  { windowsHide: true, stdio: 'ignore' });
  let ws;
  t.after(async () => {
    ws?.close();
    server.close();
    server.closeAllConnections();
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  });
  const portFile = join(dir, 'DevToolsActivePort');
  let page;
  for (let i = 0; i < 120 && !page; i++) {
    await delay(100);
    if (!existsSync(portFile)) continue;
    const port = parseInt(readFileSync(portFile, 'utf8'));
    const tabs = await fetch('http://127.0.0.1:' + port + '/json/list').then(r => r.json());
    page = tabs.find(tab => tab.url === origin + '/');
  }
  assert.ok(page, 'Chrome не відкрив локальну сторінку');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await once(ws, 'open');
  for (let i = 0; i < 100; i++) {
    const ready = once(ws, 'message');
    ws.send(JSON.stringify({ id: 3, method: 'Runtime.evaluate', params: { expression: 'document.title' } }));
    if (JSON.parse((await ready)[0].data).result?.result?.value === 'IndexedDB') break;
    await delay(30);
  }
  const reply = once(ws, 'message');
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
    expression: '(' + exerciseStore.toString() + ')()', awaitPromise: true, returnByValue: true,
  } }));
  const { result, error } = JSON.parse((await reply)[0].data);
  assert.ifError(error);
  assert.equal(result.exceptionDetails?.exception?.description, undefined);
  assert.equal(result.result.value, 'ok');
  ws.send(JSON.stringify({ id: 2, method: 'Browser.close' }));
  await delay(300);
});

async function exerciseStore() {
  const { openStore } = await import('/src/store.js');
  const { addSet, listSessions, saveSetting, clearSetting } = await import('/src/ui/log-data.js');
  const { buildPackage, selectBackup, applyImport, parsePackage } = await import('/src/core/sync.js');
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };
  const opts = { name: 'test', persist: false };
  let db = await openStore(opts);
  await db.setMeta({ role: 'trainer' });
  await db.put('clients', { id: 'c', name: 'Тест' });
  const ref = { clientId: 'c', equipmentId: 'eq-03', exerciseId: 'eq-03-a' };
  const seat = { ...ref, adjustmentId: 'seat', by: 'trainer' };
  await saveSetting(db, { ...seat, value: 2 });
  await saveSetting(db, { ...seat, value: 4 });
  await clearSetting(db, 'c', ref.exerciseId, 'seat');
  const events = (await db.byClient('settings', 'c', { withDeleted: true }))[0].history;
  check(JSON.stringify(events.map(e => e.value)) === '[2,4,null]', 'історія');
  const before = await db.snapshot();
  await addSet(db, { ...ref, set: { reps: 7, weight: 50 } });
  const after = await db.snapshot();
  const pkg = buildPackage('backup', selectBackup(after), after.meta);
  check(parsePackage(JSON.stringify(pkg)).ok, 'копія');
  const changes = applyImport(pkg, before).state;
  let failed = false;
  try { await db.importChanges(changes, before); } catch { failed = true; }
  check(failed && !await db.lastImport(), 'перевірка змін між переглядом та записом');
  await db.replaceAll(before);
  const { openFile } = await import('/src/ui/exchange.js');
  const { renderExercise } = await import('/src/ui/exercise.js');
  const { renderSettings } = await import('/src/ui/settings.js');
  const ctx = { store: db, meta: before.meta, params: ref, navigate() {}, rerender() {} };
  const waitFor = async selector => {
    for (let i = 0; i < 100; i++) {
      const el = document.querySelector(selector);
      if (el) return el;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Не знайдено ' + selector);
  };
  for (const confirm of [false, true]) {
    const pending = openFile(ctx, { expect: ['backup'] });
    const picker = await waitFor('[data-pick-file]');
    const data = new DataTransfer();
    data.items.add(new File([JSON.stringify(pkg)], 'backup.json', { type: 'application/json' }));
    picker.files = data.files;
    picker.dispatchEvent(new Event('change'));
    check((await waitFor('.dialog-text')).textContent.includes('Підходи — додати 1'), 'попередній перегляд');
    document.querySelector(confirm ? '.dialog-actions .btn-primary' : '.dialog-actions button').click();
    await pending;
    if (!confirm) check(!await db.lastImport() && !(await db.all('sessions')).length, 'скасування');
  }
  const repeat = applyImport(pkg, await db.snapshot()).state;
  check(Object.keys(repeat.meta).length === 0 && Object.values(repeat).slice(1).every(rows => !rows.length),
    'повторний імпорт не замінить попередню точку відновлення');
  const root = document.createElement('main');
  document.body.append(root);
  const { renderClient } = await import('/src/ui/client.js');
  const { today, formatDate } = await import('/src/core/model.js');
  history.replaceState({ view: { clientId: 'c', tab: 'muscles' } }, '');
  let target;
  await renderClient(root, { ...ctx, navigate: href => { target = href; } });
  check(document.querySelectorAll('.mm-list button').length === 11, 'повний список груп');
  document.querySelector('.mm-period button').click();
  check(history.state.view.loadDays === 1, 'вибір періоду');
  const day = document.querySelector('.mm-date input');
  day.value = '2020-01-01';
  day.dispatchEvent(new Event('change'));
  check(document.querySelector('.mm-total strong').textContent === '0 підходів', 'порожній день');
  day.value = today();
  day.dispatchEvent(new Event('change'));
  check(document.querySelector('.mm-total strong').textContent === '1 підхід', 'підсумок');
  document.querySelector('[data-muscle="chest"] path').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  check((await waitFor('.mm-details')).textContent.includes(formatDate(today())), 'дата останньої вправи');
  document.querySelector('.mm-details a').click();
  check(target === '#/client/c/eq/eq-03/eq-03-a', 'перехід з карти у вправу');
  const { sheetHistorySettled } = await import('/src/ui/dom.js');
  await sheetHistorySettled();
  check(history.state.view.tab === 'muscles' && history.state.view.loadDays === 1, 'стан карти');
  await renderExercise(root, ctx);
  document.querySelector('#settings-history').click();
  check((await waitFor('.sheet-body')).textContent.includes('скинуто'), 'очищення в історії');
  document.querySelector('.sheet-head button').click();
  db.close();
  db = await openStore(opts);
  check((await listSessions(db, 'c'))[0].sets[0].reps === 7, 'читання після відкриття');
  const at = await db.lastImport();
  check(at && !JSON.stringify(await db.snapshot()).includes('beforeImport'), 'приватний знімок');
  await renderSettings(root, { ...ctx, store: db });
  document.querySelector('#undo-import').click();
  (await waitFor('.dialog-actions .btn-danger')).click();
  for (let i = 0; i < 50 && await db.lastImport(); i++) await new Promise(r => setTimeout(r, 10));
  check(JSON.stringify(await db.snapshot()) === JSON.stringify(before), 'точне відновлення');
  check(!await db.lastImport(), 'одноразове відновлення');
  failed = false;
  try { await db.importChanges({ clients: [{ id: 'new' }], sessions: [{}] }, before); } catch { failed = true; }
  check(failed && !await db.lastImport() && !await db.get('clients', 'new'), 'атомарність');
  const legacy = { ...pkg, version: 1, sessions: pkg.sessions.map(({ setMeta, removedSets, ...s }) => s) };
  const parsed = parsePackage(JSON.stringify(legacy));
  await db.importChanges(applyImport(parsed.pkg, before).state, before);
  check((await db.all('sessions')).length === 1, 'копія v1');
  await db.clearAll();
  check(!await db.lastImport() && !(await db.all('sessions')).length, 'зміна ролі');
  db.close();
  return 'ok';
}
