import test from 'node:test';
import assert from 'node:assert/strict';
import { seedEquipment } from '../src/core/catalog.js';
import { buildPackage, parsePackage, applyImport } from '../src/core/sync.js';
import { weekday, week, planProgress, validProgram, programOptions } from '../src/core/program.js';
import { analyse, compareSets, periodStats } from '../src/core/stats.js';

const eq = seedEquipment();
const date = '2026-12-15';
const prev = '2026-12-08';
const lift = { equipmentId: 'eq-bb-bench', exerciseId: 'eq-bb-bench-a', sets: 2, min: 8, max: 12, rest: 90 };
const row = (sets, day = date, id = lift.equipmentId, exerciseId = id + '-a') =>
  ({ clientId: 'c', equipmentId: id, exerciseId, date: day, sets });
const set = { weight: 50, reps: 8 };

test('тиждень від понеділка, прогрес силових і кардіо, вільні записи збережені', () => {
  assert.equal(weekday(date), 1);
  assert.equal(weekday('2026-12-13'), 6);
  const cardio = { ...programOptions(eq).find(o => o.cardio), minutes: 20 };
  const entries = [row([set, { ...set, warmup: true }]), row([set], prev), { ...row([set]), deleted: true },
    row([{ minutes: 8 }, { minutes: 12 }], date, cardio.equipmentId, cardio.exerciseId)];
  const progress = planProgress([cardio, lift], entries, date);
  assert.equal(progress.completed, 1);
  assert.equal(progress.next.exerciseId, lift.exerciseId);
  assert.equal(progress.next.remaining, 1);
  assert.equal(planProgress([lift], [...entries, row([set])], date).next, undefined);
});

test('програма у файлі одного клієнта, відновлення, очищення та перевірка діапазону', () => {
  const clients = [{ id: 'c', name: 'Клієнт', updatedAt: 1 }];
  const days = week();
  days[1].push(lift);
  const meta = { role: 'trainer', programs: { c: { updatedAt: 5, days }, d: { updatedAt: 3, days: week() } } };
  const pkg = buildPackage('trainer-to-client', { clients }, meta);
  assert.deepEqual(pkg.programs, meta.programs.c);
  assert.ok(parsePackage(JSON.stringify(pkg)).ok);
  const state = { meta: { role: 'client', clientId: 'c' }, clients };
  Object.assign(state.meta, applyImport(pkg, state).state.meta);
  assert.deepEqual(state.meta.programs, { c: meta.programs.c });
  assert.equal(applyImport(pkg, state).state.meta.programs, undefined);
  const cleared = { ...pkg, programs: { updatedAt: 9, days: week() } };
  Object.assign(state.meta, applyImport(cleared, state).state.meta);
  assert.deepEqual(state.meta.programs.c.days, week());
  assert.equal(applyImport(pkg, state).state.meta.programs, undefined);
  const backup = buildPackage('backup', { clients }, meta);
  assert.deepEqual(applyImport(backup, { meta: {} }).state.meta.programs, meta.programs);
  days[1].push(lift);
  assert.ok(!validProgram(meta.programs.c, Boolean));
  pkg.programs.days[1] = [{ ...lift, max: 4 }];
  assert.equal(parsePackage(JSON.stringify(pkg)).ok, false);
});

test('порівняння бере найближчу відповідну дату, розрізняє ногу, розминку та варіанти', () => {
  const sample = { ...set, leg: 'left', adj: { grip: 'a', handle: 'b', stance: 'c' } };
  const other = Object.keys(sample.adj).map(k => ({ ...sample, adj: { ...sample.adj, [k]: 'd' } }));
  const data = [row([sample]), row([...other, { ...sample, leg: null }, { ...sample, warmup: true }], '2026-12-14'),
    row([sample], prev), row([sample], '2026-11-02')];
  assert.deepEqual(compareSets(data, date, { ...sample, adj: { stance: 'c', handle: 'b', grip: 'a' } }),
    { previous: prev, before: [sample], current: [sample] });
});

test('обсяг за режимом вправи, розминка, оцінки та межі сусідніх періодів', () => {
  const data = analyse([row([set], prev), row([set], '2026-12-09'), row([set], '2026-12-16'),
    row([{ left: 10, right: 12, reps: 4, feel: 3 }], date, 'eq-crossover', 'eq-crossover-f'),
    row([set], date, 'eq-crossover', 'eq-crossover-d'), row([{ ...set, warmup: true }]),
    row([set], date, 'eq-20'), row([{ reps: 6 }, { reps: 4, extra: 5 }], date, 'eq-bar')], eq, date);
  const { current, previous } = periodStats(data, date, 7);
  assert.equal(current.volume, 908);
  assert.equal(current.days, 2);
  assert.equal(current.sets, 6);
  assert.equal(current.warmups, 1);
  assert.equal(current.feelings[2], 1);
  assert.ok(Object.keys(current.groups).length);
  assert.equal(previous.volume, 400);
  assert.equal(periodStats(data, date, 365).start, '2025-12-16');
});

test('рекорди за різні дні, без нічиїх, противага за рівних повторень', () => {
  const data = analyse([row([set], prev), row([set, { ...set, reps: 9 }, { ...set, weight: 60 }]),
    row([set], prev, 'eq-20'), row([{ ...set, weight: 30, reps: 6 }, { ...set, weight: 40 }], date, 'eq-20'),
    row([{ reps: 5 }], prev, 'eq-bar'), row([{ reps: 6 }, { reps: 7 }], date, 'eq-bar')], eq, date);
  assert.deepEqual(data.records.map(r => r.type).sort(), ['assist', 'pullups', 'reps', 'volume', 'weight']);
  assert.equal(data.records.find(r => r.type === 'assist').value, 40);
  assert.equal(data.records.find(r => r.type === 'pullups').value, 7);
  assert.equal(analyse([row([set], prev), row([set])], eq, date).records.length, 0);
});
