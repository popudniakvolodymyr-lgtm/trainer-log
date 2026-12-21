import test from 'node:test';
import assert from 'node:assert/strict';
import { recentExercises, favoriteChange, pairExercises, summaryForDay, searchExercises, workoutChange } from '../src/core/gym.js';
import { seedEquipment } from '../src/core/catalog.js';
import { changeSet, mergeSession, reverseSet } from '../src/core/revisions.js';
import { buildPackage, parsePackage, applyImport } from '../src/core/sync.js';
import { muscleLoad } from '../src/core/muscles.js';
import { formatSetLine, today } from '../src/core/model.js';

test('пошук за словами відкриває конкретну вправу, зокрема серед вкладок', () => {
  const eq = seedEquipment();
  const ids = q => searchExercises(eq, q).map(x => x.ex?.id || (x.eq.exercises.length === 1 ? x.eq.exercises[0].id : x.eq.id));
  assert.ok(ids('жим лежачи').includes('eq-bb-bench-a'));
  assert.ok(ids('жим лежачи').includes('eq-db-press-a'));
  // Пошук за частиною слова також знаходить «розведення» лежачи.
  assert.equal(ids('зведення гантелей')[0], 'eq-db-front-fly-a');
  assert.deepEqual(ids('зі зведенням'), ['eq-db-front-fly-a']);
  assert.deepEqual(ids('долонями догори'), ['eq-db-front-fly-a']);
  assert.deepEqual(ids('гантелі підйом перед собою'), ['eq-db-front-a', 'eq-db-front-fly-a']);
  assert.deepEqual(ids('Кросовер каната'), ['eq-crossover-c']);
  assert.deepEqual(ids('Відведення рук назад'), ['eq-03-b']);
  assert.deepEqual(ids('  '), []);
  assert.deepEqual(ids('Кросовер'), ['eq-crossover']);
});

test('зміна суперсету не залишає односторонніх пар', () => {
  const pairs = pairExercises({ a: 'b', b: 'a', c: 'd', d: 'c' }, 'a', 'd');
  assert.deepEqual(pairs, { a: 'd', d: 'a' });
  assert.deepEqual(pairExercises(pairs, 'd', null), {});
});

test('початок, завершення та продовження підсумовують інтервали дня', () => {
  const start = new Date(2026, 10, 3, 12).getTime();
  let p = {};
  for (const delta of [0, 10000, 30000, 50000]) p = { ...p, ...workoutChange(p, start + delta) };
  assert.equal(p.durations[today(new Date(start))], 30000);
  assert.equal(p.started, null);
});

test('статистика розрізняє робочі підходи, розминку й кардіо', () => {
  const date = '2026-12-15';
  const warm = { reps: 10, weight: 20, warmup: true };
  const rows = [
    { date, clientId: 'c', exerciseId: 'eq-02-a', sets: [warm, { reps: 5 }] },
    { date, clientId: 'c', equipmentId: 'eq-cardio', exerciseId: 'eq-cardio-a', sets: [{ minutes: 8 }] },
  ];
  assert.deepEqual(summaryForDay(rows, date), { exercises: 2, warm: 1, work: 1, minutes: 8 });
  const load = muscleLoad(rows, 'c', date, 1);
  assert.equal(load.warmups, 1);
  assert.equal(load.groups.chest.count, 1);
  assert.match(formatSetLine(null, 'eq-02-a', warm), /Розминка/);
});

test('скасування правки, додавання і видалення доходить до другого телефона', () => {
  const initial = { id: 's', sets: [{ reps: 10 }, { reps: 12 }], updatedAt: 100 };
  for (const [i, value] of [[0, null], [1, { reps: 4 }], [null, { reps: 6 }]]) {
    const after = changeSet(initial, i, value);
    const undo = reverseSet(initial, after);
    assert.deepEqual(mergeSession(after, undo).sets, initial.sets);
    assert.deepEqual(mergeSession(undo, after).sets, initial.sets);
  }
  const first = changeSet({ id: 'new', sets: [] }, null, { reps: 5 });
  assert.ok(reverseSet(null, first).deleted);
});

test('клієнт отримує лише свої заміни, резервна копія зберігає також локальні параметри', () => {
  const meta = { role: 'trainer', gym: { c: { favorites: ['eq-03'], favoriteExercises: ['eq-crossover-f'], updatedAt: 1 } },
    alternatives: { c: { rules: { a: ['b'] }, updatedAt: 5 }, d: { rules: { a: ['secret'] }, updatedAt: 7 } } };
  const data = { clients: [{ id: 'c', name: 'Клієнт', updatedAt: 1 }] };
  const pkg = buildPackage('trainer-to-client', data, meta);
  const text = JSON.stringify(pkg);
  assert.doesNotMatch(text, /secret|favorites|favoriteExercises/);
  const parsed = parsePackage(text);
  assert.ok(parsed.ok);
  const state = { meta: { role: 'client', clientId: 'c' }, ...data };
  const changes = applyImport(parsed.pkg, state).state;
  assert.deepEqual(changes.meta.alternatives, { c: meta.alternatives.c });
  Object.assign(state.meta, changes.meta);
  assert.deepEqual(applyImport(parsed.pkg, state).state.meta, {});
  const backup = parsePackage(JSON.stringify(buildPackage('backup', data, meta)));
  assert.deepEqual(applyImport(backup.pkg, { meta: {} }).state.meta.gym, meta.gym);
  pkg.alternatives.rules.a = 'bad';
  assert.equal(parsePackage(JSON.stringify(pkg)).ok, false);
});

test('останні й обрані розрізняють дві вправи одного тренажера, старі зірочки залишаються', () => {
  const row = (exerciseId, date, updatedAt) => ({ equipmentId: 'eq', exerciseId, date, updatedAt, sets: [{}] });
  const sessions = [row('b', '2026-11-02', 2), row('b', '2026-11-02', 5), row('a', '2026-11-02', 3),
    row('a', '2026-11-01', 8), { ...row('d', '2026-11-03', 9), deleted: true }];
  assert.deepEqual(recentExercises(sessions).map(s => s.exerciseId), ['b', 'a']);
  assert.deepEqual(recentExercises(sessions, '2026-11-01').map(s => s.exerciseId), ['a']);
  const profile = { favorites: ['eq'], favoriteExercises: ['b'] };
  assert.deepEqual(favoriteChange(profile, 'a', true), { favoriteExercises: ['b', 'a'] });
  assert.deepEqual(favoriteChange(profile, 'eq', false), { favorites: [] });
  assert.deepEqual(favoriteChange(profile, 'b', true), { favoriteExercises: [] });
  assert.deepEqual(profile, { favorites: ['eq'], favoriteExercises: ['b'] });
});
