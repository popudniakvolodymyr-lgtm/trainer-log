import test from 'node:test';
import assert from 'node:assert/strict';
import { activity, goalProgress, weightModeForGoal } from '../src/core/goals.js';
import { seedEquipment } from '../src/core/catalog.js';
import { buildPackage, parsePackage, applyImport } from '../src/core/sync.js';

const eq = seedEquipment();
const now = '2026-12-15';
const date = day => new Date(2026, 11, day, 12).getTime();
const row = (equipmentId, sets, day = now, exerciseId = equipmentId + '-a') =>
  ({ clientId: 'c', exerciseId, equipmentId, date: day, sets });
const lift = { type: 'weight', id: 'g', exerciseId: 'eq-bb-bench-a', equipmentId: 'eq-bb-bench', target: 80, reps: 8 };
const bench = (weight, day) => row('eq-bb-bench', [{ reps: 9, weight }], day);
const goal = (g, sessions) => goalProgress(g, sessions, eq, now);

test('місяць рахує дні, без порожніх, видалених, майбутніх і дублів', () => {
  const sessions = [bench(80, '2026-11-30'), bench(70, '2026-12-01'), bench(70), bench(90),
    { ...bench(45, '2026-12-10'), deleted: true }, row('eq-02', [], '2026-12-11'), bench(60, '2027-01-01')];
  assert.equal(activity(sessions, now).count, 2);
  assert.equal(activity(sessions, now).last, now);
  assert.equal(activity([], now).status, 'empty');
  assert.equal(goal({ type: 'visits', target: 3 }, sessions).percent, 66.7);
  assert.equal(goal({ type: 'visits', target: 1 }, sessions).percent, 100);
});

test('після семи днів розрізняємо перерву та дані зі старого файлу', () => {
  const sessions = [bench(50, '2026-12-08')];
  assert.equal(activity(sessions, now, { createdAt: date(15) }).status, 'break');
  assert.equal(activity(sessions, now, { createdAt: date(7), updatedAt: date(15) }).status, 'stale');
  assert.equal(activity(sessions, now).status, 'stale');
  assert.equal(activity([bench(70)], now).status, 'recent');
});

test('остання відповідна дата, найкраща вага дня, без розминки та коротких підходів', () => {
  const rows = [bench(70, '2026-12-14'), bench(55, '2026-12-14'), bench(85, '2026-12-09'),
    row('eq-bb-bench', [{ weight: 90, reps: 7 }, { weight: 77, reps: 8, warmup: true }])];
  assert.deepEqual(goal(lift, rows), { date: '2026-12-14', value: 70, percent: 87.5, done: false, hasData: true });
  assert.equal(goal(lift, [bench(80)]).done, true);
  assert.equal(goal(lift, []).hasData, false);
});

test('режим ваги визначається вправою, противага й односторонні підходи не підміняють ціль', () => {
  const cross = eq.find(e => e.id === 'eq-crossover');
  assert.equal(weightModeForGoal(cross, 'eq-crossover-f'), 'perHand');
  assert.equal(weightModeForGoal(cross, 'eq-crossover-d'), 'single');
  assert.equal(weightModeForGoal(eq.find(e => e.id === 'eq-20'), 'eq-20-a'), null);
  const per = { ...lift, equipmentId: 'eq-crossover', exerciseId: 'eq-crossover-f' };
  assert.equal(goal(per, [row(per.equipmentId, [{ reps: 10, left: 45, right: 40 }], now, per.exerciseId)]).value, 40);
  const legs = { ...lift, equipmentId: 'eq-04', exerciseId: 'eq-04-a' };
  assert.equal(goal(legs, [row('eq-04', [{ reps: 10, weight: 50, leg: 'left' }])]).hasData, false);
  assert.equal(goal({ type: 'pullups', target: 15 }, [row('eq-bar', [{ reps: 11 }, { reps: 12, extra: 5 }])]).percent, 73.3);
});

test('обмін цілями ізольований за клієнтом, скасування цілі та відновлення переживають повторний імпорт', () => {
  const clients = [{ id: 'c', name: 'Клієнт', updatedAt: 1 }];
  const meta = { role: 'trainer', goals: { c: { updatedAt: 5, items: [lift] }, d: { updatedAt: 3, items: [] } } };
  const pkg = buildPackage('trainer-to-client', { clients }, meta);
  assert.deepEqual(pkg.goals, meta.goals.c);
  assert.ok(parsePackage(JSON.stringify(pkg)).ok);
  const state = { meta: { role: 'client', clientId: 'c' }, clients };
  Object.assign(state.meta, applyImport(pkg, state).state.meta);
  assert.deepEqual(state.meta.goals, { c: meta.goals.c });
  const cleared = { ...pkg, goals: { updatedAt: 9, items: [] } };
  Object.assign(state.meta, applyImport(cleared, state).state.meta);
  assert.deepEqual(state.meta.goals.c.items, []);
  assert.equal(applyImport(pkg, state).state.meta.goals, undefined);
  const backup = buildPackage('backup', { clients }, meta);
  assert.deepEqual(applyImport(backup, { meta: {} }).state.meta.goals, meta.goals);
  pkg.goals.items = [{ ...lift, target: 0 }];
  assert.equal(parsePackage(JSON.stringify(pkg)).ok, false);
});

test('дату імпорту прив’язано до вибраної картки, повтор не освіжає дані', () => {
  const state = { meta: { role: 'trainer' }, clients: [{ id: 'real', name: 'Тест', updatedAt: 1 }] };
  const pkg = buildPackage('client-to-trainer', { clients: [{ id: 'c', name: 'Тест', updatedAt: 1 }] },
    { role: 'client' }, { now: date(10) });
  const first = applyImport(pkg, state, { targetClientId: 'real', now: date(11) });
  Object.assign(state.meta, first.state.meta);
  assert.deepEqual(state.meta.receipts, { real: { updatedAt: date(11), createdAt: date(10) } });
  assert.equal(applyImport(pkg, state, { now: date(12) }).state.meta.receipts, undefined);
  assert.equal(applyImport({ ...pkg, createdAt: date(8) }, state).state.meta.receipts, undefined);
});
