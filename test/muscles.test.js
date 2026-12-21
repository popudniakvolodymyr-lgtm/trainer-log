import test from 'node:test';
import assert from 'node:assert/strict';
import { seedEquipment } from '../src/core/catalog.js';
import { weeklyAverage, firstDay, groupsFor, level, muscleLoad, MUSCLES } from '../src/core/muscles.js';

const session = (name, n, date = '2026-12-15') => ({
  clientId: 'c', equipmentId: 'eq-' + name, exerciseId: 'eq-' + name + '-a', date,
  sets: Array.from({ length: n }, () => ({ reps: 8 })),
});

test('карта охоплює всі силові вправи, включно зі схованими, без кардіо', () => {
  const seen = new Set();
  for (const eq of seedEquipment()) {
    for (const ex of eq.exercises) {
      const groups = groupsFor(ex.id);
      assert.equal(groups.length > 0, eq.weightMode !== 'cardio', ex.id);
      assert.equal(groups.length, new Set(groups).size);
      groups.forEach(g => seen.add(g));
    }
  }
  assert.deepEqual(seen, new Set(Object.keys(MUSCLES)));
  assert.deepEqual(groupsFor('eq-03-b'), ['shoulders']);
  assert.deepEqual(groupsFor('eq-crossover-e'), ['biceps']);
  assert.deepEqual(groupsFor('eq-db-front-a'), ['shoulders']);
  assert.deepEqual(groupsFor('eq-db-front-fly-a'), ['chest', 'shoulders']);
  assert.deepEqual(groupsFor('eq-bb-hip-thrust-a'), ['glutes']);
});

test('межі кольорів і календарних періодів', () => {
  assert.deepEqual([0, 1, 5, 6, 10, 11, 15, 16, 100].map(level), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  assert.equal(firstDay('2026-01-01', 7), '2025-12-26');
  assert.equal(firstDay('2024-03-01', 2), '2024-02-29');
  assert.equal(firstDay('2026-03-30', 1), '2026-03-30');
});

test('фільтрує дату й клієнта, об’єднує сесії вправи, остання дата не залежить від сортування', () => {
  const s = session('03', 2);
  const load = muscleLoad([s, session('03', 1), session('03', 4, '2026-12-09'),
    { ...s, clientId: 'd' }, { ...s, deleted: true }, session('03', 6, '2026-12-08'),
    session('03', 2, '2026-12-16'), session('cardio', 3), session('custom', 5),
    { ...s, sets: [{ minutes: 20 }] }], 'c', '2026-12-15', 7);
  assert.equal(load.workouts, 2);
  assert.equal(load.total, 7);
  assert.equal(load.other.count, 5);
  assert.equal(load.groups.chest.count, 7);
  assert.deepEqual([...load.groups.chest.rows.values()], [
    { count: 7, equipmentId: 'eq-03', exerciseId: 'eq-03-a', last: '2026-12-15' },
  ]);
});

test('дві сторони та кілька цільових груп не множать загальне число підходів', () => {
  const legs = { ...session('04', 0), sets: [{ reps: 8, leg: 'left' }, { reps: 8, leg: 'right' }] };
  const arms = { ...session('db-curl', 0), sets: [{ left: 10, right: 10, reps: 12 }] };
  const { total, groups } = muscleLoad([legs, arms], 'c', '2026-12-15', 1);
  assert.equal(total, 3);
  assert.equal(groups.glutes.count, 2);
  assert.equal(groups.quads.count, 2);
  assert.equal(groups.biceps.count, 1);
  assert.equal(groups.triceps.count, 0);
});

test('власна вправа для кількох груп, охоплені дати і середнє за календарні дні', async () => {
  const { assignMuscles } = await import('../src/schemes/equipment-edit.js');
  const { analyse } = await import('../src/core/stats.js');
  const { buildPackage, parsePackage } = await import('../src/core/sync.js');
  const eq = { id: 'eq-my', name: 'Мій', exercises: [{ id: 'eq-my-a', name: 'Вправа' }], weightMode: 'single', updatedAt: 3 };
  const assigned = assignMuscles(eq, 'eq-my-a', ['chest', 'shoulders']);
  const records = [session('my', 9, '2026-12-02'), session('my', 3, '2026-11-25')];
  const load = muscleLoad(records, 'c', '2026-12-15', 30, [assigned]);
  assert.equal(load.first, '2026-11-25');
  assert.equal(load.last, '2026-12-02');
  assert.equal(load.total, 12);
  assert.equal(load.other.count, 0);
  assert.equal(load.groups.chest.count, 12);
  assert.equal(load.groups.shoulders.count, 12);
  assert.equal(analyse(records, [assigned], '2026-12-15').days.get('2026-12-02').groups.chest, 9);
  assert.equal(weeklyAverage(load.total, 30), 2.8);
  assert.equal(weeklyAverage(207, 90), 16.1);
  assert.deepEqual(groupsFor('eq-my-a', eq), []);
  assert.throws(() => assignMuscles(eq, 'eq-my-a', ['chest', 'chest']));
  const backup = buildPackage('backup', { equipment: [assigned] }, { role: 'trainer' });
  assert.ok(parsePackage(JSON.stringify(backup)).ok);
  backup.equipment[0].exercises[0].muscles = ['unknown'];
  assert.equal(parsePackage(JSON.stringify(backup)).ok, false);
});
