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

test('deleteSet м\'який: прибирає один підхід; останній — сесія deleted, а не зникає', async () => {
  const store = memoryStore([S('a', '2026-10-17', [{ reps: 10, weight: 40 }, { reps: 8, weight: 45 }])]);
  await deleteSet(store, store.rows.get('a'), 0);
  assert.deepEqual(store.rows.get('a').sets, [{ reps: 8, weight: 45 }]);
  await deleteSet(store, store.rows.get('a'), 0);
  assert.equal(store.rows.get('a').deleted, true);
  assert.ok(store.rows.has('a'), 'запис лишився — видалення поїде у файлі обміну');
  assert.deepEqual(await listSessions(store, 'c1'), []);
});
