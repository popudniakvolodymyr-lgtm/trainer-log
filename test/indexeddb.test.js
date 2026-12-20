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
  const { openRelay } = await import('../server/relay.mjs');
  const relay = openRelay(':memory:', origin);
  relay.server.listen(0, '127.0.0.1');
  await once(relay.server, 'listening');
  const code = 'http://127.0.0.1:' + relay.server.address().port + '#' + relay.create();
  t.after(() => { relay.server.close(); relay.close(); });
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
  // За бажанням передаємо локальні PDF прямо в ізольовану вкладку, без вебсервера.
  const reports = (process.env.ACCUNIQ_FILES || '').split('|').filter(Boolean)
    .map(path => readFileSync(path).toString('base64'));
  const reply = once(ws, 'message');
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: {
    expression: '(' + exerciseStore.toString() + ')(' + JSON.stringify(reports) + ',' + JSON.stringify(code) + ')', awaitPromise: true, returnByValue: true,
  } }));
  const { result, error } = JSON.parse((await reply)[0].data);
  assert.ifError(error);
  assert.equal(result.exceptionDetails?.exception?.description, undefined);
  assert.equal(result.result.value, 'ok');
  ws.send(JSON.stringify({ id: 2, method: 'Browser.close' }));
  await delay(300);
});

async function exerciseStore(reports, code) {
  const { openStore } = await import('/src/store.js');
  const { addSet, listSessions, saveSetting, clearSetting } = await import('/src/ui/log-data.js');
  const { buildPackage, selectBackup, applyImport, parsePackage } = await import('/src/core/sync.js');
  const check = (ok, msg) => { if (!ok) throw new Error(msg); };
  const opts = { name: 'test', persist: false };
  let db = await openStore(opts);
  await db.setMeta({ role: 'trainer' });
  await db.put('clients', { id: 'c', name: 'Тест' });
  const ref = { clientId: 'c', equipmentId: 'eq-03', exerciseId: 'eq-03-a' };
  // Похідний підсумок має переживати перезапуск, але не входити в обмін.
  {
    const conf = { name: 'test-overview', persist: false };
    let index = await openStore(conf);
    const empty = await index.overview();
    check(!empty.clients.size && !empty.range.last, 'стартовий каталог не вмикає нагадування');
    await index.put('clients', { id: 'c', name: 'Тест', updatedAt: 1 }, { keepUpdatedAt: true });
    const original = await index.snapshot();
    const date = '2025-10-13';
    const session = await addSet(index, { ...ref, date, set: { reps: 6, weight: 40 } });
    const checkDay = async () => {
      const summary = await index.overview();
      check(summary.range.first === 1 && summary.range.last >= session.updatedAt, 'межі незбережених змін');
      const item = summary.clients.get('c');
      check(item?.dates.has(date) && item.latest.exerciseId === ref.exerciseId, 'день і остання вправа');
    };
    await checkDay();
    index.close();
    index = await openStore(conf);
    await checkDay();
    check(!JSON.stringify(await index.snapshot()).includes('journal-overview'), 'підсумок залишається на телефоні');
    await index.undoSet(session);
    check(!(await index.overview()).clients.size, 'скасування єдиного підходу');
    const saved = await index.snapshot();
    await index.importChanges({ sessions: [session] }, saved);
    await checkDay();
    const point = await index.lastImport();
    const seen = await index.snapshot();
    await index.setMeta({ trainerName: 'Нове ім’я' });
    let blocked = false;
    try { await index.undoImport(point, seen); } catch (err) { blocked = err.message.includes('Дані змінилися'); }
    check(blocked && (await index.getMeta()).trainerName === 'Нове ім’я' && await index.lastImport() === point,
      'відкат не стирає правки після відкриття діалогу');
    await index.undoImport(point, await index.snapshot());
    check(!(await index.overview()).clients.size, 'скасування імпорту скидає підсумок');
    const many = Array.from({ length: 10 }, (_, i) => ({ ...session, id: 'row' + i, clientId: 'c-' + i }));
    await index.putMany('sessions', [session, ...many]);
    check((await index.overview()).clients.size === 11, 'групове оновлення');
    await index.applyChanges({ sessions: [{ ...session, deleted: true }], measurements: [{ id: 'm', updatedAt: session.updatedAt + 120000 }] });
    const removed = await index.overview();
    check(!removed.clients.has('c') && removed.clients.size === 10, 'видалення не залишає дня у списку');
    check(removed.range.last === session.updatedAt + 120000, 'зміна замірів оновлює нагадування');
    await index.replaceAll(original);
    check(!(await index.overview()).clients.size && (await index.overview()).range.last === 1, 'заміна журналу');
    const snapshot = await index.snapshot();
    const connections = { links: await index.links(), reminder: await index.reminder() };
    await index.setReminder({ enabled: true });
    blocked = false;
    try { await index.clearAll(snapshot, connections); } catch (err) { blocked = err.message.includes('Дані змінилися'); }
    check(blocked && (await index.reminder()).enabled && await index.get('clients', 'c'), 'не знищує нове нагадування');
    await index.clearAll();
    check(!(await index.overview()).range.last, 'очищення журналу скидає діапазон');
    index.close();
  }
  const seat = { ...ref, adjustmentId: 'seat', by: 'trainer' };
  await saveSetting(db, { ...seat, value: 2 });
  await saveSetting(db, { ...seat, value: 4 });
  const { setPositionCount } = await import('/src/schemes/equipment-edit.js');
  const machine = await db.get('equipment', ref.equipmentId);
  let unsafeShortening = false;
  try { await db.put('equipment', setPositionCount(machine, 'seat', 3), { expected: machine }); }
  catch (err) { unsafeShortening = err.message.includes('позицію 4'); }
  check(unsafeShortening && (await db.get('equipment', machine.id)).updatedAt === machine.updatedAt,
    'не приховує позицію клієнта через скорочення шкали');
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
  const verify = root.querySelector('[data-verify=seat]');
  check(verify, 'тренер бачить звірку шкали поруч із вправою');
  verify.click();
  const countInput = await waitFor('.verify-scale input');
  check(countInput.value === '', 'приблизне число не підставлено як перевірене');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  await renderExercise(root, { ...ctx, meta: { ...ctx.meta, role: 'client', clientId: 'c' } });
  check(!root.querySelector('.adj-verify') && root.querySelector('.adj-warn'), 'клієнт бачить лише попередження');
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
  await sheetHistorySettled();
  const reload = async render => {
    const current = { ...ctx, store: db, meta: await db.getMeta(), rerender: () => reload(render) };
    await render(root, current);
  };
  history.replaceState({ view: { clientId: 'c', tab: 'menu' } }, '');
  await reload(renderClient);
  root.querySelector('.goals-open').click();
  document.querySelector('.goals .btn-primary').click();
  const goalForm = document.querySelector('.goals form');
  goalForm.elements.exercise.value = ref.exerciseId;
  goalForm.elements.exercise.dispatchEvent(new Event('change'));
  goalForm.elements.target.value = '62,5';
  goalForm.elements.reps.value = '7';
  goalForm.requestSubmit();
  check((await waitFor('.goal-card progress')).value === 80, 'прогрес ваги');
  document.querySelector('.goal-edit').click();
  const edit = document.querySelector('.goals form');
  edit.elements.target.value = '50';
  edit.requestSubmit();
  check((await waitFor('.goal-card progress')).value === 100, 'зміна цілі');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  await renderClient(root, { ...ctx, store: db, meta: { ...await db.getMeta(), role: 'client' } });
  root.querySelector('.goals-open').click();
  check(document.querySelector('.goal-card') && !document.querySelector('.goal-edit'), 'перегляд клієнта');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  await reload(renderClient);
  root.querySelector('.goals-open').click();
  document.querySelector('.goal-edit').click();
  document.querySelector('.goals .btn-danger').click();
  document.querySelector('.dialog-actions .btn-danger').click();
  await waitFor('.goals > p');
  check((await db.getMeta()).goals.c.items.length === 0, 'видалення цілі');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  root.querySelector('.program-open').click();
  document.querySelector('.plan-week .btn-primary').click();
  const programForm = document.querySelector('.plan-week form');
  programForm.elements.exercise.value = ref.exerciseId;
  programForm.elements.exercise.dispatchEvent(new Event('change'));
  programForm.requestSubmit();
  check((await waitFor('.plan-item')).textContent.includes('3 × 8'), 'запис програми');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  await reload(renderClient);
  root.querySelector('[data-tab="stats"]').click();
  await waitFor('.stats .stat-row');
  document.querySelector('.stats .mm-period button').click();
  check(history.state.view.statDays === 7, 'перемикання статистики');
  root.querySelector('[data-tab="menu"]').click();
  await waitFor('.gym-star');
  document.querySelector('.gym-star[data-id="eq-03"]').click();
  await waitFor('.eq-favorites .eq-btn[data-eq="eq-03"]');
  check(root.querySelectorAll('.home-dock [data-tab]').length === 6, 'нижня навігація');
  const exchangeToggle = root.querySelector('[aria-controls="home-exchange"]');
  exchangeToggle.click();
  check(!root.querySelector('#home-exchange').hidden, 'відкриття обміну');
  check(root.querySelector('#open-card-file').textContent.includes('клієнта'), 'отримання через картку');
  root.querySelector('#send-file').click();
  const sharing = await waitFor('.outgoing-summary');
  check(sharing.textContent.includes('Тест') && sharing.textContent.includes('замірів'), 'що і кому надсилається');
  document.querySelector('.dialog-actions button').click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check(!await db.lastExport('c'), 'скасування передачі не позначає файл як створений');
  exchangeToggle.click();
  check(root.querySelector('#home-exchange').hidden, 'закриття обміну');
  const chooseGroup = id => root.querySelector('.group-strip [data-group="' + id + '"]').click();
  chooseGroup('favorite');
  check(!root.querySelector('.eq-favorites').hidden && root.querySelector('.eq-group[data-group]').hidden, 'лише обрані');
  chooseGroup('dumbbells');
  await reload(renderClient);
  check(root.querySelector('.group-strip [aria-pressed=true]').dataset.group === 'dumbbells'
    && !root.querySelector('.eq-group[data-group=dumbbells]').hidden, 'відновлення групи');
  const search = root.querySelector('input[type=search]');
  search.value = 'кросовер канат';
  search.dispatchEvent(new Event('input'));
  const rope = await waitFor('a[href$="/eq-crossover-c"]');
  rope.closest('.gym-card').querySelector('.gym-star').click();
  await waitFor('.eq-favorites a[href$="/eq-crossover-c"]');
  const pinned = (await db.getMeta()).gym.c;
  check(pinned.favoriteExercises.includes('eq-crossover-c') && pinned.favorites.includes('eq-03'),
    'ярлик вправи не змінює обраний тренажер');
  search.value = '';
  search.dispatchEvent(new Event('input'));
  check(root.querySelector('.group-strip [aria-pressed=true]').dataset.group === 'dumbbells', 'група після пошуку');
  chooseGroup('all');
  root.querySelector('[data-tab="today"]').click();
  (await waitFor('.gym-workout button')).click();
  check((await waitFor('.plan-next')).textContent.includes('1 / 3'), 'залишок програми');
  const waitMeta = async predicate => {
    for (let i = 0; i < 100; i++) {
      if (predicate(await db.getMeta())) return;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Не збережено ' + predicate);
  };
  await waitMeta(m => m.gym.c.started);
  (await waitFor('.gym-workout button:not(.btn-primary)')).click();
  await waitMeta(m => m.gym.c.durations);
  await waitFor('.gym-workout .btn-primary');
  await reload(renderExercise);
  root.querySelector('.gym-tools button').click();
  (await waitFor('.sheet .gym-tools button')).click();
  await waitMeta(m => m.gym.c.rest?.[ref.exerciseId] === 30);
  const closed = async () => {
    for (let i = 0; i < 100 && document.querySelector('.sheet'); i++) await new Promise(r => setTimeout(r, 10));
    await sheetHistorySettled();
    check(!document.querySelector('.sheet'), 'панель закрилася');
  };
  await closed();
  root.querySelector('.gym-tools button:nth-child(2)').click();
  (await waitFor('.gym-options button')).click();
  await closed();
  await waitFor('.gym-partner');
  root.querySelector('.gym-tools button:last-child').click();
  (await waitFor('.sheet .btn-primary')).click();
  (await waitFor('.gym-options input')).click();
  document.querySelector('.sheet .btn-primary').click();
  await closed();
  await waitMeta(m => m.alternatives?.c.rules[ref.exerciseId].length === 1);
  root.querySelector('.log-bar button').click();
  await waitFor('.log-form .gym-check input');
  check(root.ownerDocument.querySelector('.set-compare').textContent.includes('50 кг'), 'порівняння у формі');
  const saveSet = document.querySelector('.log-form button[type=submit]');
  check(saveSet.textContent.includes('7 × 50 кг'), 'підказка робочого підходу');
  document.querySelector('.log-form .gym-check input').click();
  check(document.querySelector('#f-weight').value === '', 'не підставляти робочу вагу в першу розминку');
  const typeSet = (field, value) => {
    const input = document.querySelector('#f-' + field);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  typeSet('reps', '8');
  typeSet('weight', '20');
  const pickDay = (selector, date) => {
    const picker = document.querySelector(selector);
    picker.value = date;
    picker.dispatchEvent(new Event('change'));
  };
  pickDay('#f-date', '2020-01-02');
  check(saveSet.textContent.includes('8 × 20 кг'), 'зміна дати зберігає ручні числа');
  pickDay('#f-date', '2099-01-02');
  check(document.querySelector('#f-date').value === '2020-01-02', 'майбутня дата не переносить запис на сьогодні');
  pickDay('#f-date', today());
  check(saveSet.textContent.includes('8 × 20 кг'), 'кнопка відображає введені числа');
  saveSet.click();
  await closed();
  check((await listSessions(db, 'c'))[0].sets[1].warmup, 'розминка з форми');
  const left = JSON.parse(localStorage.getItem('trainer-log:clock')).clients.find(t => t.id === 'c').timer.endsAt - Date.now();
  check(left > 25000 && left <= 30000, 'таймер вправи');
  (await waitFor('.gym-undo')).click();
  (await waitFor('.dialog-actions .btn-primary')).click();
  for (let i = 0; i < 50 && await db.lastSetChange('c', ref.exerciseId); i++) await new Promise(r => setTimeout(r, 10));
  check((await listSessions(db, 'c'))[0].sets.length === 1, 'скасування підходу');
  await sheetHistorySettled();
  const bench = { ...ref, equipmentId: 'eq-bb-bench', exerciseId: 'eq-bb-bench-a' };
  await renderExercise(root, { ...ctx, params: bench, store: db, meta: await db.getMeta() });
  root.querySelector('#bench-demo').click();
  const slider = await waitFor('.sheet input[type=range]');
  const canvas = document.querySelector('.sheet canvas');
  const firstFrame = canvas.toDataURL();
  slider.value = '580';
  slider.dispatchEvent(new Event('input'));
  check(canvas.toDataURL() !== firstFrame, 'кадри жиму');
  document.querySelector('.sheet-head button').click();
  await sheetHistorySettled();
  if (reports.length) {
    const { measuresView } = await import('/src/ui/measures.js');
    const { readAccuniq } = await import('/src/core/accuniq.js');
    for (const base64 of reports) {
      const file = new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'report.pdf', { type: 'application/pdf' });
      const report = await readAccuniq(file, today());
      let saved;
      root.replaceChildren(measuresView({ todayStr: today(), measurements: [{ date: report.date, values: { waist: 81 } }],
        onSave: (date, values) => { saved = { date, values }; } }));
      const picker = root.querySelector('.measures input[type=file]');
      const transfer = new DataTransfer();
      transfer.items.add(file);
      picker.files = transfer.files;
      picker.dispatchEvent(new Event('change'));
      const save = await waitFor('#measure-save');
      check(!saved && !document.querySelector('#measure-delete'), 'спочатку перегляд');
      save.click();
      await closed();
      check(saved.date === report.date && saved.values.waist === 81 &&
        Object.keys(report.values).length === 8 && Object.entries(report.values).every(([k,v]) => saved.values[k] === v),
        'PDF і збереження обхватів');
    }
  }
  const { onlineButton } = await import('/src/ui/online.js');
  const { exchange, pairing } = await import('/src/core/online.js');
  const demo = await db.get('clients', 'c');
  const connect = onlineButton({ store: db, meta: await db.getMeta(), rerender() {} }, demo);
  root.replaceChildren(connect);
  connect.click();
  (await waitFor('.sheet input[type=password]')).value = code;
  document.querySelector('.sheet-body button').click();
  (await waitFor('.dialog-actions .btn-primary')).click();
  await waitFor('.sheet-body strong');
  document.querySelectorAll('.sheet-body button')[1].click();
  const invitation = (await waitFor('.sheet-body textarea')).value;
  document.querySelector('.sheet-head button').click();
  await closed();
  {
    const { openMeasureForm } = await import('/src/ui/measures.js');
    const old = { date: '2020-01-01', values: { weight: 72, waist: 79 } };
    const active = { date: today(), values: { weight: 70, arm: 29 } };
    let saved;
    openMeasureForm({ todayStr: today(), measurements: [old, active],
      onSave: async (date, values, expected) => { saved = { date, values, expected }; } });
    const weight = document.querySelector('#m-weight');
    weight.value = '71,5';
    weight.dispatchEvent(new Event('input'));
    pickDay('#m-date', old.date);
    (await waitFor('.dialog-actions button')).click();
    await Promise.resolve();
    check(document.querySelector('#m-date').value === today() && weight.value === '71,5',
      'відмова зберігає замір у формі');
    pickDay('#m-date', old.date);
    (await waitFor('.dialog-actions .btn-primary')).click();
    await Promise.resolve();
    check(weight.value === '71,5' && document.querySelector('#m-waist').value === '79' &&
      !document.querySelector('#m-arm').value, 'перенесено лише вручну введені значення');
    document.querySelector('#measure-save').click();
    await closed();
    check(saved.date === old.date && saved.expected === old && saved.values.weight === 71.5 && saved.values.waist === 79,
      'перевірка версії для обраного дня');
  }
  const other = await openStore({ name: 'test-client', persist: false });
  await other.setMeta({ role: 'client', clientId: 'c' });
  await other.put('clients', demo);
  const clientLink = await exchange(other, pairing(invitation, 'c', 'client'));
  const { saveMeasurement } = await import('/src/ui/log-data.js');
  const measureDay = { clientId: 'c', date: today() };
  const localMeasure = await saveMeasurement(db, { ...measureDay, values: { waist: 73, arm: 29 } });
  await saveMeasurement(other, { ...measureDay, values: { weight: 67.1 } });
  const beforeSync = await db.snapshot();
  check((await other.getMeta()).programs.c.days.some(day => day.length), 'програма через сервер');
  await addSet(other, { ...bench, set: { reps: 10, weight: 40 } });
  const sent = await exchange(other, clientLink.link);
  await exchange(db, (await db.links())[0]);
  await exchange(other, sent.link);
  for (const device of [db, other]) {
    const { values } = await device.get('measurements', localMeasure.id);
    check(values.waist === 73 && values.arm === 29 && values.weight === 67.1, 'обхвати та вага на двох телефонах');
  }
  let refused = false;
  try { await saveMeasurement(db, { ...measureDay, values: { waist: 74 }, expected: localMeasure }); }
  catch (err) { refused = err.message.includes('змінився'); }
  check(refused, 'форма зі старими даними не перезаписує імпорт');
  refused = false;
  try { await db.clearAll(beforeSync); } catch (err) { refused = err.message.includes('змінилися'); }
  check(refused && (await db.get('measurements', localMeasure.id)).values.weight === 67.1, 'зміна ролі не очищує нових даних');
  check((await listSessions(db, 'c', { exerciseId: bench.exerciseId }))[0].sets[0].weight === 40, 'підхід через сервер');
  other.close();
  const { clockButton, restAfterSet } = await import('/src/ui/clock.js');
  const calls = [];
  Object.defineProperty(navigator, 'vibrate', { value: sequence => calls.push(sequence) });
  window.AudioContext = class {
    state = 'running';
    currentTime = 0;
    createOscillator() {
      const osc = { frequency: {}, connect: g => g, start: () => calls.push(osc.frequency.value), stop() {} };
      return osc;
    }
    createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  };
  const ada = { id: 'a', name: 'Ада' }, max = { id: 'm', name: 'Макс' };
  const clock = clockButton(ada.id, [ada, max]);
  restAfterSet(60, ada);
  const savedTimers = () => JSON.parse(localStorage.getItem('trainer-log:clock')).clients;
  const adaEnd = savedTimers()[0].timer.endsAt;
  clockButton(max.id);
  check(clock.textContent.includes('Ада'), 'чужа пауза підписана');
  restAfterSet(90, max);
  check(clock.textContent.includes('Макс') && savedTimers().find(t => t.id === 'a').timer.endsAt === adaEnd,
    'незалежний відлік другого клієнта');
  clockButton('', []);
  root.replaceChildren(clock);
  clock.click();
  document.querySelector('#clock-test').click();
  await Promise.resolve();
  check(JSON.stringify(calls) === '[880,880,1175,[250,120,250,120,450]]', 'перевірка сигналу');
  document.querySelector('#clock-sound').click();
  calls.length = 0;
  restAfterSet(5);
  const realNow = Date.now;
  Date.now = () => realNow() + 5010;
  document.dispatchEvent(new Event('visibilitychange'));
  document.dispatchEvent(new Event('visibilitychange'));
  Date.now = realNow;
  check(calls.length === 1 && Array.isArray(calls[0]) && document.querySelector('.cat-toast img'), 'один сигнал без звуку');
  document.querySelector('#clock-reset').click();
  document.querySelector('#clock-vibration').click();
  document.querySelector('#clock-test').click();
  await Promise.resolve();
  check(calls.length === 1, 'вимкнено обидва сигнали');
  document.querySelector('.sheet-head button').click();
  await closed();
  const { reminderCard } = await import('/src/ui/reminders.js');
  root.replaceChildren(await reminderCard({ store: db, meta: await db.getMeta() }));
  root.querySelector('#cat-settings select').value = 'c';
  root.querySelector('#cat-settings input[type=checkbox]').click();
  root.querySelector('#cat-save').click();
  await waitFor('#cat-save:not([disabled])');
  const prefs = await db.reminder();
  check(prefs?.enabled && prefs.id === 'c' && prefs.days === 3, 'налаштування нагадувань');
  check(await db.setReminder({ ...prefs, shown: today() }, prefs), 'перше нагадування');
  check(!await db.setReminder({ ...prefs, shown: today() }, prefs), 'друга вкладка не дублює нагадування');
  check((await db.links()).length === 1 && !JSON.stringify(await db.snapshot()).includes(code.split('#')[1]), 'ключі поза копією');
  await db.clearAll();
  check(!await db.reminder(), 'нагадування після зміни ролі');
  check(!(await db.links()).length, 'канали очищено');
  check(!await db.lastImport() && !(await db.all('sessions')).length, 'зміна ролі');
  db.close();
  return 'ok';
}
