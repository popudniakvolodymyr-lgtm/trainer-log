import test from 'node:test';
import assert from 'node:assert/strict';
import { changeSet, mergeSession, mergeSetting, tracked } from '../src/core/revisions.js';
import { applyImport, buildPackage, parsePackage } from '../src/core/sync.js';
import { listSessions, updateSet, deleteSet } from '../src/ui/log-data.js';

const base = { id: 's', clientId: 'c', equipmentId: 'e', exerciseId: 'x', date: '2026-12-10',
  sets: [{ reps: 10 }, { reps: 8 }], updatedAt: 10 };
const clients = [{ id: 'c', name: 'Тест', updatedAt: 1 }];
const file = s => buildPackage('client-to-trainer', { clients, sessions: [s] }, { role: 'client' });
const receive = (local, incoming) => {
  const parsed = parsePackage(JSON.stringify(file(incoming)), { role: 'trainer' });
  assert.ok(parsed.ok);
  return applyImport(parsed.pkg, { meta: { role: 'trainer' }, clients, sessions: [local] }).state.sessions;
};

test('зміни різних підходів на двох телефонах зберігаються в обох напрямках', () => {
  const left = changeSet(base, 0, { reps: 12, feel: 4 });
  const right = changeSet(base, 1, { reps: 9, adj: { grip: 'wide' } });
  const [both] = receive(left, right);
  assert.deepEqual(both.sets, [left.sets[0], right.sets[1]]);
  assert.deepEqual(receive(right, left), [both]);
  assert.deepEqual(receive(both, right), []);
  assert.deepEqual(receive(both, left), []);
  assert.deepEqual(receive(base, base), []);
});

test('додавання однакових підходів незалежне, повторний імпорт не дублює', () => {
  const a = changeSet(base, null, { reps: 5 });
  const b = changeSet(base, null, { reps: 5 });
  const [both] = receive(a, b);
  assert.equal(both.sets.length, 4);
  assert.equal(new Set(both.setMeta.map(m => m.id)).size, 4);
  assert.deepEqual(receive(both, a), []);
  assert.deepEqual(receive(b, a), [both]);
});

test('видалення не губить паралельну правку, старий файл не повертає підхід', () => {
  const a = changeSet(base, 0, null);
  const b = changeSet(base, 1, { reps: 12 });
  const [both] = receive(a, b);
  assert.deepEqual(both.sets, [{ reps: 12 }]);
  const gone = changeSet(both, 0, null);
  assert.equal(gone.deleted, true);
  assert.deepEqual(receive(gone, base), []);
  const next = changeSet(gone, null, { reps: 1 });
  assert.deepEqual(receive(next, b), []);
  assert.deepEqual(next.sets, [{ reps: 1 }]);
});

test('одночасні зміни того самого підходу дають однаковий результат, пізніша перемагає', () => {
  const a = changeSet(base, 0, { reps: 12 });
  const b = changeSet(base, 0, { reps: 13 });
  b.setMeta[0].updatedAt = a.setMeta[0].updatedAt;
  assert.deepEqual(mergeSession(a, b), mergeSession(b, a));
  const newer = changeSet(b, 0, { reps: 4 });
  assert.equal(mergeSession(a, newer).sets[0].reps, 4);
});

test('перевірка версії, відповідності кількості й унікальності ключів', () => {
  const pkg = file(base);
  const ok = x => parsePackage(JSON.stringify(x)).ok;
  assert.equal(ok({ ...pkg, version: 1 }), false);
  assert.equal(ok({ ...pkg, version: 2 }), true);
  assert.equal(ok({ ...pkg, version: pkg.version + 1 }), false);
  const s = tracked(base);
  assert.equal(ok({ ...pkg, sessions: [{ ...s, setMeta: [] }] }), false);
  assert.equal(ok({ ...pkg, sessions: [{ ...s, removedSets: [s.setMeta[0]] }] }), false);
  assert.throws(() => receive({ ...base, clientId: 'someone' }, base));
});

test('дві сесії в одній даті зберігають адреси підходів для правки та видалення', async () => {
  const rows = new Map([['s', base], ['t', { ...base, id: 't', updatedAt: 20 }]]);
  const db = { all: async () => [...rows.values()].filter(s => !s.deleted),
    get: async (_, id) => rows.get(id), put: async (_, row) => rows.set(row.id, row) };
  const list = await listSessions(db, 'c');
  assert.equal(list.length, 1);
  assert.equal(list[0].sets.length, 4);
  await updateSet(db, list[0], 3, { reps: 17 });
  await deleteSet(db, list[0], 2);
  assert.deepEqual(rows.get('t').sets, [{ reps: 17 }]);
  assert.deepEqual(rows.get('s'), base);
});

test('обмін налаштуваннями зберігає обидві історії без дублів', () => {
  const a = { updatedAt: 1, value: 2, by: 'client' };
  const b = { updatedAt: 2, value: 3, by: 'trainer' };
  const ab = mergeSetting(a, b);
  assert.equal(ab.value, 3);
  assert.deepEqual(ab.history, [a, b]);
  assert.deepEqual(mergeSetting(ab, a), ab);
  assert.deepEqual(mergeSetting(b, a), ab);
});
