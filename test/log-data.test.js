// Операції журналу (src/ui/log-data.js): запис на минулу дату (V1), підстановка до дати, м'яке видалення (V2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addSet, deleteSet, lastSet, listSessions, validLogDate } from '../src/ui/log-data.js';

/** Сховище в пам'яті з тим самим інтерфейсом, що src/store.js (all / put / remove, м'яке видалення). */
function memoryStore(initial = []) {
  const rows = new Map(initial.map((s) => [s.id, { ...s }]));
  let clock = 1000;
  return {
    rows,
    async all(kind, { withDeleted = false } = {}) {
      assert.equal(kind, 'sessions');
      return [...rows.values()].filter((s) => withDeleted || !s.deleted).map((s) => ({ ...s }));
    },
    async put(kind, obj) {
      const saved = { ...obj, updatedAt: ++clock };
      rows.set(saved.id, saved);
      return { ...saved };
    },
    async remove(kind, id) {
      const saved = { ...rows.get(id), deleted: true, updatedAt: ++clock };
      rows.set(id, saved);
      return { ...saved };
    },
  };
}

const base = { clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a' };
const S = (id, date, sets, extra = {}) => ({ id, ...base, date, sets, updatedAt: 1, ...extra });

test('addSet з датою кладе підхід у сесію тієї дати, а не сьогоднішньої', async () => {
  const store = memoryStore([
    S('today', '2026-10-18', [{ reps: 10, weight: 40 }]),
    S('old', '2026-09-17', [{ reps: 8, weight: 30 }]),
  ]);
  await addSet(store, { ...base, set: { reps: 12, weight: 35 }, date: '2026-09-17' });
  assert.deepEqual(store.rows.get('old').sets, [{ reps: 8, weight: 30 }, { reps: 12, weight: 35 }]);
  assert.deepEqual(store.rows.get('today').sets, [{ reps: 10, weight: 40 }], 'сьогоднішня сесія не змінилась');
});

test('addSet на дату без сесії створює нову сесію цієї дати; на графіку й в історії вона стає на своє місце', async () => {
  const store = memoryStore([
    S('a', '2026-10-01', [{ reps: 10, weight: 40 }]),
    S('b', '2026-10-18', [{ reps: 10, weight: 45 }]),
  ]);
  const made = await addSet(store, { ...base, set: { reps: 9, weight: 42.5 }, date: '2026-10-10' });
  assert.equal(made.date, '2026-10-10');
  assert.deepEqual(made.sets, [{ reps: 9, weight: 42.5 }]);
  const list = await listSessions(store, 'c1', { exerciseId: 'eq-03-a' });
  assert.deepEqual(list.map((s) => s.date), ['2026-10-01', '2026-10-10', '2026-10-18']);
});

test('lastSet з upTo — останній підхід не пізніше цієї дати', () => {
  const sessions = [
    S('a', '2026-09-01', [{ reps: 10, weight: 30 }]),
    S('b', '2026-09-17', [{ reps: 10, weight: 35 }, { reps: 8, weight: 37.5 }]),
    S('c', '2026-10-18', [{ reps: 10, weight: 50 }]),
  ];
  assert.deepEqual(lastSet(sessions, { upTo: '2026-10-01' }), { reps: 8, weight: 37.5 });
  assert.deepEqual(lastSet(sessions, { upTo: '2026-09-17' }), { reps: 8, weight: 37.5 }, 'той самий день — враховано');
  assert.deepEqual(lastSet(sessions, { upTo: '2026-09-10' }), { reps: 10, weight: 30 });
  assert.equal(lastSet(sessions, { upTo: '2026-08-01' }), null, 'раніше записів немає');
  assert.deepEqual(lastSet(sessions), { reps: 10, weight: 50 }, 'без дати — як раніше');
});

test('validLogDate: справжня дата не пізніше сьогодні, інакше null', () => {
  assert.equal(validLogDate('2026-09-17', '2026-10-18'), '2026-09-17');
  assert.equal(validLogDate('2026-10-18', '2026-10-18'), '2026-10-18');
  assert.equal(validLogDate('2026-10-19', '2026-10-18'), null, 'майбутнє — ні');
  assert.equal(validLogDate('2026-02-30', '2026-10-18'), null);
  assert.equal(validLogDate('17.09.2026', '2026-10-18'), null);
  assert.equal(validLogDate('', '2026-10-18'), null);
  assert.equal(validLogDate(null, '2026-10-18'), null);
});

// --- вибір ручки / хвату в підході (spec «Правки, п'ята черга» P1) ---------------------------------
import { initialChoices, saveChoices } from '../src/ui/log-data.js';

const LOW_ROW = {
  id: 'eq-26', name: 'Тяга горизонтального блоку',
  adjustments: [
    { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5 },
    { id: 'handle', label: 'Ручка', kind: 'options', options: [{ id: 'v-bar', label: 'V-подібна' }, { id: 'rope', label: 'Канат' }] },
    { id: 'grip', label: 'Хват', kind: 'options', options: [{ id: 'wide', label: 'Широкий' }, { id: 'narrow', label: 'Вузький' }] },
    { id: 'old', label: 'Прибране', kind: 'options', deleted: true, options: [{ id: 'a', label: 'А' }] },
  ],
};

test('initialChoices: спершу поточне налаштування клієнта, інакше — з останнього підходу, інакше нічого', () => {
  assert.deepEqual(initialChoices(LOW_ROW, { handle: 'rope', seat: 3 }, { reps: 1, weight: 5, adj: { handle: 'v-bar', grip: 'narrow' } }),
    { handle: 'rope', grip: 'narrow' }, 'налаштування перемагає підхід; позиції (сидіння) — не вибір');
  assert.deepEqual(initialChoices(LOW_ROW, {}, { reps: 1, weight: 5, adj: { grip: 'wide' } }), { grip: 'wide' });
  assert.deepEqual(initialChoices(LOW_ROW, {}, { reps: 1, weight: 5 }), {});
  assert.deepEqual(initialChoices(LOW_ROW, {}, null), {});
  assert.deepEqual(initialChoices(LOW_ROW, { handle: 'cable', old: 'a' }, { reps: 1, weight: 5, adj: { handle: 'ghost', old: 'a' } }), {},
    'невідомий варіант і прибране регулювання не підставляються');
});

/** Налаштування в пам'яті (store.all / put / remove, як src/store.js). */
function settingsStore(initial = []) {
  const rows = new Map(initial.map((s) => [s.id, { ...s }]));
  let clock = 5000;
  return {
    rows,
    async all(kind) {
      assert.equal(kind, 'settings');
      return [...rows.values()].filter((s) => !s.deleted).map((s) => ({ ...s }));
    },
    async put(kind, obj) {
      assert.equal(kind, 'settings');
      const saved = { ...obj, updatedAt: ++clock };
      rows.set(saved.id, saved);
      return { ...saved };
    },
  };
}

test('saveChoices: вибір у підході стає налаштуванням клієнта; однакове не переписується', async () => {
  const store = settingsStore([
    { id: 'c1|eq-26-a|handle', clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', adjustmentId: 'handle', value: 'v-bar', by: 'client', updatedAt: 10 },
    { id: 'c1|eq-26-a|grip', clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', adjustmentId: 'grip', value: 'wide', by: 'client', updatedAt: 11 },
  ]);
  const n = await saveChoices(store, {
    clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', adj: { handle: 'rope', grip: 'wide' }, by: 'trainer',
  });
  assert.equal(n, 1);
  assert.deepEqual(
    (({ id, clientId, equipmentId, exerciseId, adjustmentId, value, by }) => ({ id, clientId, equipmentId, exerciseId, adjustmentId, value, by }))(store.rows.get('c1|eq-26-a|handle')),
    { id: 'c1|eq-26-a|handle', clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', adjustmentId: 'handle', value: 'rope', by: 'trainer' });
  assert.equal(store.rows.get('c1|eq-26-a|grip').updatedAt, 11, 'той самий хват — налаштування не чіпається');
  // нове налаштування (його ще не було) — створюється; порожній вибір — нічого
  assert.equal(await saveChoices(store, { clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-b', adj: { handle: 'rope' }, by: 'client' }), 1);
  assert.equal(store.rows.get('c1|eq-26-b|handle').value, 'rope');
  assert.equal(await saveChoices(store, { clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', adj: undefined, by: 'client' }), 0);
});

// --- F5: хват, вибраний на схемі, одразу у формі нового підходу (P1, G44) -----------------------------
import { formChoices, settingValues } from '../src/ui/log-data.js';
import { makeSetting } from '../src/schemes/values.js';

const SEATED_PRESS = {
  id: 'eq-14', name: 'Жим у тренажері сидячи',
  adjustments: [
    { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5, approx: true },
    { id: 'grip-pos', label: 'Хват', kind: 'options', options: [{ id: 'pos-1', label: 'Прямий' }, { id: 'pos-2', label: 'Під 90°' }] },
  ],
};
const BENCH = {
  id: 'eq-bb-bench', name: 'Жим штанги лежачи',
  adjustments: [{ id: 'grip', label: 'Хват', kind: 'options', options: [
    { id: 'narrow', label: 'Вузький' }, { id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }] }],
};
const press = { clientId: 'c1', equipmentId: 'eq-14', exerciseId: 'eq-14-a' };
const bench = { clientId: 'c1', equipmentId: 'eq-bb-bench', exerciseId: 'eq-bb-bench-a' };
// Те, що пише схема (src/schemes/index.js → makeSetting): value — варіант; «Очистити» — null.
const schemePick = (store, who, adjustmentId, value) =>
  store.put('settings', makeSetting({ ...who, adjustmentId, value, by: 'trainer' }));

test('formChoices: хват, змінений на схемі вже після малювання екрана, — вибраний у формі нового підходу', async () => {
  const store = settingsStore([]);
  await schemePick(store, press, 'grip-pos', 'pos-1');
  const sessions = [{ id: 's1', ...press, date: '2026-10-20', sets: [{ reps: 10, left: 20, right: 20, adj: { 'grip-pos': 'pos-1' } }] }];
  const atRender = await settingValues(store, 'c1', 'eq-14-a');
  assert.equal(atRender['grip-pos'], 'pos-1', 'екран намальовано з «Прямий»');
  await schemePick(store, press, 'grip-pos', 'pos-2'); // на схемі «Під 90°», одразу «Записати підхід»
  assert.deepEqual(await formChoices(store, SEATED_PRESS, { ...press, sessions, upTo: '2026-10-26' }), { 'grip-pos': 'pos-2' });
  // штанга без жодного запису: вибрали «Широкий» на схемі — у формі «Широкий» без перезавантаження
  await schemePick(store, bench, 'grip', 'wide');
  assert.deepEqual(await formChoices(store, BENCH, { ...bench, sessions: [], upTo: '2026-10-26' }), { grip: 'wide' });
});

test('formChoices: «Очистити» на схемі — у формі для цього регулювання нічого, а не хват з останнього підходу', async () => {
  const store = settingsStore([]);
  await schemePick(store, press, 'grip-pos', 'pos-2');
  const sessions = [{ id: 's1', ...press, date: '2026-10-20', sets: [{ reps: 10, left: 20, right: 20, adj: { 'grip-pos': 'pos-1' } }] }];
  await schemePick(store, press, 'grip-pos', null);
  assert.deepEqual(await formChoices(store, SEATED_PRESS, { ...press, sessions, upTo: '2026-10-26' }), {});
  // налаштування ще ніколи не було — як і раніше, з останнього підходу
  const fresh = settingsStore([]);
  assert.deepEqual(await formChoices(fresh, SEATED_PRESS, { ...press, sessions, upTo: '2026-10-26' }), { 'grip-pos': 'pos-1' });
});

test('deleteSet м\'який: прибирає один підхід; останній — сесія deleted, а не зникає', async () => {
  const store = memoryStore([S('a', '2026-10-17', [{ reps: 10, weight: 40 }, { reps: 8, weight: 45 }])]);
  await deleteSet(store, store.rows.get('a'), 0);
  assert.deepEqual(store.rows.get('a').sets, [{ reps: 8, weight: 45 }]);
  await deleteSet(store, store.rows.get('a'), 0);
  assert.equal(store.rows.get('a').deleted, true);
  assert.ok(store.rows.has('a'), 'запис лишився — видалення поїде у файлі обміну');
  assert.deepEqual(await listSessions(store, 'c1'), []);
});

import { updateSet } from '../src/ui/log-data.js';
import { daySessions } from '../src/ui/today.js';

test('порядок вправ дня тримається: новий підхід, правка й видалення підходу в першій вправі не кидають її в кінець', async () => {
  const day = '2026-12-11';
  const store = memoryStore();
  const a = { clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a' };
  const b = { clientId: 'c1', equipmentId: 'eq-04', exerciseId: 'eq-04-a' };
  const c = { clientId: 'c1', equipmentId: 'eq-02', exerciseId: 'eq-02-a' };
  const order = async () => daySessions(await store.all('sessions'), day).map((s) => s.exerciseId);
  const tick = () => new Promise((r) => setTimeout(r, 3));

  await addSet(store, { ...a, set: { reps: 10, weight: 40 }, date: day });
  await tick();
  await addSet(store, { ...b, set: { reps: 10, weight: 100 }, date: day });
  await tick();
  await addSet(store, { ...c, set: { reps: 10, weight: 50 }, date: day });
  assert.deepEqual(await order(), ['eq-03-a', 'eq-04-a', 'eq-02-a']);

  const first = async () => (await store.all('sessions')).find((s) => s.exerciseId === 'eq-03-a');
  const created = (await first()).createdAt;
  assert.equal(typeof created, 'number');

  await tick();
  await addSet(store, { ...a, set: { reps: 8, weight: 45 }, date: day });
  assert.deepEqual(await order(), ['eq-03-a', 'eq-04-a', 'eq-02-a'], 'новий підхід у першій вправі');
  await updateSet(store, await first(), 0, { reps: 12, weight: 40 });
  assert.deepEqual(await order(), ['eq-03-a', 'eq-04-a', 'eq-02-a'], 'правка підходу');
  await deleteSet(store, await first(), 1);
  assert.deepEqual(await order(), ['eq-03-a', 'eq-04-a', 'eq-02-a'], 'видалення підходу');
  assert.equal((await first()).createdAt, created, 'час першого підходу не змінився');

  // видалили останній підхід і записали вправу заново — тепер вона остання
  await deleteSet(store, await first(), 0);
  await tick();
  await addSet(store, { ...a, set: { reps: 10, weight: 40 }, date: day });
  assert.deepEqual(await order(), ['eq-04-a', 'eq-02-a', 'eq-03-a']);
});

test('стара сесія без createdAt при першій правці закріплює теперішнє місце (updatedAt до правки)', async () => {
  const day = '2026-12-10';
  const store = memoryStore([
    { id: 'x', clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a', date: day, sets: [{ reps: 10, weight: 40 }], updatedAt: 100 },
    { id: 'y', clientId: 'c1', equipmentId: 'eq-04', exerciseId: 'eq-04-a', date: day, sets: [{ reps: 10, weight: 100 }], updatedAt: 200 },
  ]);
  await updateSet(store, store.rows.get('x'), 0, { reps: 11, weight: 40 });
  assert.equal(store.rows.get('x').createdAt, 100);
  assert.deepEqual(daySessions(await store.all('sessions'), day).map((s) => s.id), ['x', 'y']);
  await addSet(store, { clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a', set: { reps: 9, weight: 40 }, date: day });
  assert.deepEqual(daySessions(await store.all('sessions'), day).map((s) => s.id), ['x', 'y']);
});

import { moveInDay, reorderDay } from '../src/ui/log-data.js';

const D = (id, exerciseId, updatedAt, createdAt) => ({
  id, clientId: 'c1', equipmentId: 'eq-03', exerciseId, date: '2026-12-11', sets: [{ reps: 10, weight: 40 }], updatedAt,
  ...(createdAt === undefined ? {} : { createdAt }),
});
const applied = (day, moved) => {
  const byId = new Map(moved.map((s) => [s.id, s]));
  return daySessions(day.map((s) => byId.get(s.id) || s), '2026-12-11').map((s) => s.id);
};

test('moveInDay: забуту вправу з кінця ставимо між двома записаними — міняються лише сесії на відрізку', () => {
  const day = [D('a', 'x-a', 900, 100), D('b', 'x-b', 910, 200), D('c', 'x-c', 920, 300), D('d', 'x-d', 930, 400)];
  const moved = moveInDay(day, 3, 1);
  assert.deepEqual(applied(day, moved), ['a', 'd', 'b', 'c']);
  assert.deepEqual(moved.map((s) => [s.id, s.createdAt]), [['d', 200], ['b', 300], ['c', 400]], 'перша вправа не чіпається');
  // вниз і на сусіднє місце
  assert.deepEqual(applied(day, moveInDay(day, 0, 2)), ['b', 'c', 'a', 'd']);
  assert.deepEqual(applied(day, moveInDay(day, 1, 2)), ['a', 'c', 'b', 'd']);
  assert.deepEqual(moveInDay(day, 1, 2).map((s) => s.id).sort(), ['b', 'c']);
});

test('moveInDay: те саме місце, місце поза списком чи не число — нічого не міняє', () => {
  const day = [D('a', 'x-a', 900, 100), D('b', 'x-b', 910, 200)];
  for (const [from, to] of [[0, 0], [0, 2], [-1, 0], [2, 0], [0, 1.5], [null, 1]]) {
    assert.deepEqual(moveInDay(day, from, to), [], `${from} → ${to}`);
  }
  assert.deepEqual(moveInDay([], 0, 1), []);
});

test('moveInDay: старі сесії без createdAt і однакові часи — порядок усе одно стає таким, як перетягнули', () => {
  const old = [D('a', 'x-a', 100), D('b', 'x-b', 200), D('c', 'x-c', 300)];
  const moved = moveInDay(old, 2, 0);
  assert.deepEqual(applied(old, moved), ['c', 'a', 'b']);
  assert.ok(moved.every((s) => typeof s.createdAt === 'number'));
  const same = [D('a', 'x-a', 900, 500), D('b', 'x-b', 910, 500), D('c', 'x-c', 920, 500)];
  assert.deepEqual(applied(same, moveInDay(same, 0, 2)), ['b', 'c', 'a']);
});

test('reorderDay: пише новий порядок однією транзакцією, бере свіжий запис і піднімає updatedAt', async () => {
  const day = [D('a', 'x-a', 900, 100), D('b', 'x-b', 910, 200), D('c', 'x-c', 920, 300)];
  const db = new Map(day.map((s) => [s.id, { ...s }]));
  // після малювання екрана в «c» з'явився ще один підхід — перестановка не має його загубити
  db.set('c', { ...db.get('c'), sets: [{ reps: 10, weight: 40 }, { reps: 8, weight: 45 }], updatedAt: 950 });
  let calls = 0;
  const store = {
    async get(kind, id) { return db.get(id) || null; },
    async applyChanges(changes) {
      calls++;
      for (const s of changes.sessions) db.set(s.id, s);
    },
  };
  assert.equal(await reorderDay(store, day, 2, 0), 3);
  assert.equal(calls, 1);
  assert.deepEqual(daySessions([...db.values()], '2026-12-11').map((s) => s.id), ['c', 'a', 'b']);
  assert.equal(db.get('c').sets.length, 2, 'свіжий підхід на місці');
  assert.ok([...db.values()].every((s) => s.updatedAt > 950), 'updatedAt зріс — порядок поїде у файлі обміну');
  assert.equal(await reorderDay(store, day, 1, 1), 0);
  assert.equal(calls, 1, 'без зміни місця нічого не пишеться');
});

test('reorderDay: сесію, видалену після малювання екрана, не оживляє', async () => {
  const day = [D('a', 'x-a', 900, 100), D('b', 'x-b', 910, 200)];
  const db = new Map([['a', { ...day[0] }], ['b', { ...day[1], deleted: true, updatedAt: 990 }]]);
  const store = {
    async get(kind, id) { return db.get(id) || null; },
    async applyChanges(changes) { for (const s of changes.sessions) db.set(s.id, s); },
  };
  assert.equal(await reorderDay(store, day, 1, 0), 1);
  assert.equal(db.get('b').deleted, true);
  assert.equal(db.get('b').updatedAt, 990);
});

import { deleteClient } from '../src/ui/log-data.js';

test('byClient використовується, коли є у сховищі; deleteClient видаляє клієнта атомарно через applyChanges', async () => {
  const db = {
    clients: new Map([['c1', { id: 'c1', name: 'Олена', updatedAt: 1 }], ['c2', { id: 'c2', name: 'Іван', updatedAt: 1 }]]),
    sessions: new Map([
      ['s1', { id: 's1', clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a', date: '2026-10-18', sets: [{ reps: 10, weight: 40 }], updatedAt: 10 }],
      ['s2', { id: 's2', clientId: 'c2', equipmentId: 'eq-03', exerciseId: 'eq-03-a', date: '2026-10-18', sets: [{ reps: 8, weight: 50 }], updatedAt: 10 }],
    ]),
    settings: new Map([
      ['c1|eq-03-a|seat', { id: 'c1|eq-03-a|seat', clientId: 'c1', equipmentId: 'eq-03', exerciseId: 'eq-03-a', adjustmentId: 'seat', value: 3, updatedAt: 10 }],
    ]),
    measurements: new Map([
      ['m-c1-2026-12-01', { id: 'm-c1-2026-12-01', clientId: 'c1', date: '2026-12-01', values: { weight: 62 }, updatedAt: 10 }],
      ['m-c2-2026-12-01', { id: 'm-c2-2026-12-01', clientId: 'c2', date: '2026-12-01', values: { weight: 90 }, updatedAt: 10 }],
    ]),
  };
  let byClientCalls = 0;
  let applyCalls = 0;
  const indexedStore = {
    async all() { throw new Error('має читати через byClient, а не повним all()'); },
    async byClient(kind, clientId, { withDeleted = false } = {}) {
      byClientCalls++;
      return [...db[kind].values()].filter((x) => x.clientId === clientId && (withDeleted || !x.deleted));
    },
    async get(kind, id) { return db[kind].get(id) || null; },
    async applyChanges(changes) {
      applyCalls++;
      for (const k of ['clients', 'sessions', 'settings', 'measurements']) {
        for (const rec of changes[k] || []) db[k].set(rec.id, rec);
      }
    },
  };
  const listed = await listSessions(indexedStore, 'c1');
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, 's1');
  const vals = await settingValues(indexedStore, 'c1', 'eq-03-a');
  assert.deepEqual(vals, { seat: 3 });
  assert.equal(byClientCalls, 2);
  assert.equal((await listMeasurements(indexedStore, 'c1')).length, 1);

  await deleteClient(indexedStore, 'c1');
  assert.equal(applyCalls, 1, 'одна атомарна транзакція applyChanges');
  assert.equal(db.clients.get('c1').deleted, true);
  assert.equal(db.sessions.get('s1').deleted, true);
  assert.equal(db.settings.get('c1|eq-03-a|seat').deleted, true);
  assert.equal(db.clients.get('c2').deleted, undefined, 'інший клієнт не зачеплений');
  assert.equal(db.sessions.get('s2').deleted, undefined);
  assert.equal(db.measurements.get('m-c1-2026-12-01').deleted, true, 'заміри клієнта видаляються разом з ним');
  assert.equal(db.measurements.get('m-c2-2026-12-01').deleted, undefined);
});

import { listMeasurements, saveMeasurement, deleteMeasurement } from '../src/ui/log-data.js';

test('заміри: один запис на клієнта й дату — повторне збереження замінює, видалення м\'яке, збереження «оживляє»', async () => {
  const rows = new Map();
  let clock = 100;
  const store = {
    async all(kind, { withDeleted = false } = {}) {
      assert.equal(kind, 'measurements');
      return [...rows.values()].filter((m) => withDeleted || !m.deleted);
    },
    async get(kind, id) { return rows.get(id) || null; },
    async put(kind, obj) {
      const saved = { ...obj, updatedAt: ++clock };
      rows.set(saved.id, saved);
      return saved;
    },
    async remove(kind, id) { return this.put(kind, { ...rows.get(id), deleted: true }); },
  };
  const first = await saveMeasurement(store, { clientId: 'c1', date: '2026-12-01', values: { weight: 62.4, waist: 70 } });
  assert.equal(first.id, 'm-c1-2026-12-01');
  await saveMeasurement(store, { clientId: 'c1', date: '2026-12-01', values: { weight: 62 } });
  await saveMeasurement(store, { clientId: 'c2', date: '2026-12-01', values: { weight: 90 } });
  assert.equal(rows.size, 2);
  assert.deepEqual((await listMeasurements(store, 'c1')).map((m) => m.values), [{ weight: 62 }]);
  await deleteMeasurement(store, rows.get('m-c1-2026-12-01'));
  assert.deepEqual(await listMeasurements(store, 'c1'), []);
  assert.equal(rows.get('m-c1-2026-12-01').deleted, true, 'запис лишився — видалення поїде у файлі обміну');
  const back = await saveMeasurement(store, { clientId: 'c1', date: '2026-12-01', values: { weight: 61.8 } });
  assert.equal(back.deleted, undefined);
  assert.equal((await listMeasurements(store, 'c1')).length, 1);
});

test('форма на минулу дату не бере майбутнє налаштування і поважає скидання', async () => {
  const history = [
    { updatedAt: new Date(2020, 9, 1, 23, 59).getTime(), value: 'normal' },
    { updatedAt: new Date(2020, 9, 2, 0, 0).getTime(), value: null },
    { updatedAt: new Date(2020, 9, 3, 10, 0).getTime(), value: 'wide' },
  ];
  const db = settingsStore([{ ...bench, id: 'g', adjustmentId: 'grip', history, ...history[2] }]);
  const on = upTo => formChoices(db, BENCH, { ...bench, upTo, sessions: [
    { date: '2020-10-01', sets: [{ reps: 10, weight: 30, adj: { grip: 'narrow' } }] },
  ] });
  assert.deepEqual(await on('2020-09-30'), {});
  assert.deepEqual(await on('2020-10-01'), { grip: 'normal' });
  assert.deepEqual(await on('2020-10-02'), {});
  assert.deepEqual(await on('2020-10-03'), { grip: 'wide' });
  assert.deepEqual(await settingValues(db, 'c1', 'eq-bb-bench-a'), { grip: 'wide' });
});

test('редагування та видалення через застарілу форму не замінюють новіший підхід', async () => {
  const db = memoryStore();
  db.get = async (_, id) => db.rows.get(id);
  const date = '2026-11-14';
  const displayed = await addSet(db, { ...base, date, set: { reps: 8, weight: 45 } });
  await addSet(db, { ...base, date, set: { reps: 7, weight: 45 } });
  const revised = await updateSet(db, displayed, 0, { reps: 10, weight: 50 });
  assert.deepEqual(revised.sets, [{ reps: 10, weight: 50 }, { reps: 7, weight: 45 }]);
  await assert.rejects(updateSet(db, displayed, 0, { reps: 9, weight: 47.5 }), /Підхід уже змінено/);
  await assert.rejects(deleteSet(db, displayed, 0), /Підхід уже змінено/);
  const tie = { ...revised, sets: [{ reps: 1, weight: 20 }, revised.sets[1]] };
  await assert.rejects(deleteSet(db, tie, 0), /Підхід уже змінено/);
  await assert.rejects(deleteSet(db, { ...revised, clientId: 'інша' }, 0), /Підхід уже змінено/);
  assert.deepEqual(db.rows.get(displayed.id).sets, revised.sets);
});
