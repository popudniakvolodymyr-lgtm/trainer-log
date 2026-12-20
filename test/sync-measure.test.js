// Заміри у файлі обміну й копії: їдуть разом із записами, злиття за id, перепризначення клієнта,
// сумісність зі старішими версіями програми.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPackage, parsePackage, planImport, applyImport, selectForClient, selectForTrainer, selectBackup, summaryText, resolveMeasurements,
} from '../src/core/sync.js';
import { measurementId, changeMeasurement, mergeMeasurement, measurementDiff, measurementConflicts, isMeasurement } from '../src/core/measure.js';
import { seedEquipment } from '../src/core/catalog.js';

const KINDS = ['clients', 'equipment', 'sessions', 'settings', 'measurements'];

function phone({ role = null, clientId = null, clients = [], sessions = [], settings = [], measurements = [], aliases = {} } = {}) {
  return {
    meta: { role, deviceId: `dev-${role}`, clientId, trainerName: null, lastBackupAt: null, aliases },
    clients, sessions, settings, measurements, equipment: seedEquipment(),
  };
}
/** Записує changes у стан так само, як store.applyChanges. */
function commit(state, changes) {
  const next = { ...state, meta: { ...state.meta, ...(changes.meta || {}) } };
  for (const kind of KINDS) {
    const map = new Map((state[kind] || []).map((x) => [x.id, x]));
    for (const rec of changes[kind] || []) map.set(rec.id, rec);
    next[kind] = [...map.values()];
  }
  return next;
}
function importText(state, text, opts = {}) {
  const parsed = parsePackage(text, { role: state.meta.role });
  if (!parsed.ok) return { error: parsed.error, state };
  const plan = planImport(parsed.pkg, state);
  if (plan.error) return { error: plan.error, state };
  const res = applyImport(parsed.pkg, state, opts);
  return { plan, summary: res.summary, changes: res.state, state: commit(state, res.state) };
}
const live = (list) => list.filter((x) => !x.deleted);
const M = (clientId, date, values, updatedAt, extra = {}) => ({ id: measurementId(clientId, date), clientId, date, values, updatedAt, ...extra });
const C = (id, name) => ({ id, name, updatedAt: 1 });
const clientFile = (state) => JSON.stringify(buildPackage('client-to-trainer', selectForTrainer(state), state.meta));
const trainerFile = (state, clientId) => JSON.stringify(buildPackage('trainer-to-client', selectForClient(state, clientId), state.meta));

test('спільний замір: незалежні правки, очищення одного поля та повернення старого файлу', () => {
  const old = M('c1', '2026-12-19', { weight: 68, waist: 72, arm: 28 }, 100);
  const update = (values, at) => changeMeasurement(old, { ...old, values }, at);
  const a = update({ weight: 68, waist: 73 }, 300);
  const b = update({ weight: 67.1, waist: 72, arm: 28 }, 400);
  assert.deepEqual(a.fieldAt, { weight: 100, waist: 300, arm: 300 });
  assert.deepEqual(b.fieldAt, { weight: 400, waist: 100, arm: 100 });
  const merged = mergeMeasurement(a, b);
  assert.deepEqual(merged.values, { weight: 67.1, waist: 73 });
  assert.deepEqual(mergeMeasurement(b, a), merged);
  assert.equal(mergeMeasurement(merged, old), merged);
  assert.equal(mergeMeasurement(merged, b), merged);
  assert.deepEqual(measurementDiff(b, merged), [
    { key: 'waist', before: 72, after: 73 }, { key: 'arm', before: 28, after: undefined },
  ]);
  const same = update({ weight: 68, waist: 73, arm: 30 }, 300);
  assert.equal(mergeMeasurement(a, same).values.arm, undefined, 'за рівного часу очищення перемагає');
  assert.deepEqual(mergeMeasurement(a, same).values, mergeMeasurement(same, a).values);
});

test('видалений день і його повторне заповнення не відновлюють старі обхвати', () => {
  const old = M('c1', '2026-12-19', { weight: 68, waist: 72 }, 90);
  for (const tomb of [changeMeasurement(old, { ...old, deleted: true }, 100), { ...old, deleted: true, updatedAt: 100 }]) {
    assert.equal(mergeMeasurement(old, tomb).deleted, true);
    const next = changeMeasurement(tomb, { ...old, values: { weight: 65 } }, 101);
    assert.equal(next.clearedAt, 100);
    assert.deepEqual(mergeMeasurement(next, old).values, { weight: 65 });
    const state = phone({ role: 'trainer', clients: [C('c1', 'Оля')], measurements: [next] });
    const restored = importText(phone(), JSON.stringify(buildPackage('backup', selectBackup(state), state.meta)));
    assert.deepEqual(restored.state.measurements[0], next);
  }
});

test('коректні v2 і копії v1 читаються, пошкоджені позначки полів відхиляються', () => {
  const old = M('c1', '2026-12-19', { weight: 68 }, 100);
  const trainer = phone({ role: 'trainer', clients: [C('c1', 'Оля')], measurements: [old] });
  const pkg = JSON.parse(trainerFile(trainer, 'c1'));
  const client = phone({ role: 'client', clientId: 'c1', measurements: [{ ...old, values: { arm: 25 }, updatedAt: 125 }] });
  assert.deepEqual(importText(client, JSON.stringify({ ...pkg, version: 2 })).state.measurements[0].values, { weight: 68, arm: 25 });
  const legacy = { ...buildPackage('backup', selectBackup(trainer), trainer.meta), version: 1 };
  assert.deepEqual(importText(phone(), JSON.stringify(legacy)).state.measurements, [old]);
  for (const fieldAt of [null, [], {}, { weight: -1 }, { weight: '2' }, { weight: 120 }, { weight: 1, constructor: 2 }]) {
    assert.equal(parsePackage(JSON.stringify({ ...pkg, measurements: [{ ...old, fieldAt }] })).ok, false);
  }
});

test('файл тренера несе заміри лише цього клієнта; клієнт їх отримує; повторно — «Нового нічого»', () => {
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена'), C('c2', 'Іван')],
    measurements: [M('c1', '2026-12-01', { weight: 62.4, 'fat-pct': 24 }, 100), M('c2', '2026-12-01', { weight: 90 }, 100)],
  });
  const text = trainerFile(trainer, 'c1');
  assert.deepEqual(JSON.parse(text).measurements.map((m) => m.clientId), ['c1']);
  const client = phone({ role: 'client', clientId: 'c1', clients: [C('c1', 'Олена')] });
  const r = importText(client, text);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.state.measurements, [M('c1', '2026-12-01', { weight: 62.4, 'fat-pct': 24 }, 100)]);
  assert.equal(r.summary.measurements.added, 1);
  assert.equal(summaryText(r.summary), 'Додано 1 замір');
  const again = importText(r.state, text);
  assert.deepEqual(again.changes.measurements, []);
  assert.equal(summaryText(again.summary), 'Нового нічого');
});

test('вага клієнта й обхвати тренера за один день зберігаються в обох напрямках і при повторі', () => {
  const date = '2026-12-19';
  const clients = [C('c1', 'Олена')];
  const t = phone({ role: 'trainer', clients, measurements: [M('c1', date, { waist: 73, arm: 29 }, 100)] });
  const c = phone({ role: 'client', clientId: 'c1', clients, measurements: [M('c1', date, { weight: 67.1 }, 200)] });
  const merged = importText(t, clientFile(c));
  const back = importText(c, trainerFile(merged.state, 'c1'));
  for (const r of [merged, back, importText(c, trainerFile(t, 'c1'))]) {
    assert.equal(r.state.measurements.length, 1);
    assert.deepEqual(r.state.measurements[0].values, { weight: 67.1, waist: 73, arm: 29 });
  }
  assert.deepEqual(importText(merged.state, clientFile(back.state)).changes.measurements, []);
  assert.deepEqual(importText(merged.state, clientFile(c)).changes.measurements, []);
});

test('файл клієнта: заміри йдуть у його картку в тренера; пізніша правка перемагає, видалення переходить', () => {
  const client = phone({
    role: 'client', clientId: 'c1', clients: [C('c1', 'Олена')],
    measurements: [
      M('c1', '2026-12-01', { weight: 62 }, 300),
      M('c1', '2026-11-01', { weight: 63 }, 400, { deleted: true }),
      M('c1', '2026-10-01', { weight: 64 }, 50),
    ],
  });
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена')],
    measurements: [
      M('c1', '2026-12-01', { weight: 62.4, 'fat-pct': 24 }, 100), // старіше — заміниться
      M('c1', '2026-11-01', { weight: 63 }, 100),                  // клієнт видалив пізніше
      M('c1', '2026-10-01', { weight: 64.5, waist: 70 }, 200),     // у тренера новіше — лишається
    ],
  });
  const r = importText(trainer, clientFile(client));
  const byDate = Object.fromEntries(r.state.measurements.map((m) => [m.date, m]));
  assert.deepEqual(byDate['2026-12-01'].values, { weight: 62, 'fat-pct': 24 }, 'у старому файлі пропуск не є видаленням');
  assert.equal(byDate['2026-11-01'].deleted, true);
  assert.deepEqual(byDate['2026-10-01'].values, { weight: 64.5, waist: 70 });
  assert.equal(r.state.measurements.length, 3, 'один замір на дату — без дублів');
});

test('новий клієнт у вибрану картку тренера: id замірів перераховується під неї', () => {
  const client = phone({
    role: 'client', clientId: 'own-1', clients: [C('own-1', 'Оля')],
    measurements: [M('own-1', '2026-12-01', { weight: 62 }, 300)],
  });
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена')], measurements: [M('c1', '2026-11-01', { weight: 63 }, 100)],
  });
  const r = importText(trainer, clientFile(client), { targetClientId: 'c1' });
  assert.deepEqual(live(r.state.measurements).map((m) => [m.id, m.clientId, m.date]).sort(), [
    ['m-c1-2026-11-01', 'c1', '2026-11-01'], ['m-c1-2026-12-01', 'c1', '2026-12-01'],
  ]);
  assert.ok(!r.state.measurements.some((m) => m.clientId === 'own-1'), 'чужого id у тренера не лишилось');
});

test('клієнт, що почав сам, переходить на id тренера: свої заміри переїжджають, старі позначаються видаленими', () => {
  const client = phone({
    role: 'client', clientId: 'own-1', clients: [C('own-1', 'Оля')],
    measurements: [M('own-1', '2026-12-05', { waist: 70 }, 300), M('own-1', '2026-12-01', { weight: 61 }, 50)],
  });
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена')], aliases: { 'own-1': 'c1' },
    measurements: [M('c1', '2026-12-01', { weight: 62.4, 'fat-pct': 24 }, 100)],
  });
  const r = importText(client, trainerFile(trainer, 'c1'));
  assert.equal(r.state.meta.clientId, 'c1');
  const mine = live(r.state.measurements);
  assert.deepEqual(mine.map((m) => [m.id, m.values]).sort(), [
    ['m-c1-2026-12-01', { weight: 62.4, 'fat-pct': 24 }],
    ['m-c1-2026-12-05', { waist: 70 }],
  ]);
  assert.ok(r.state.measurements.filter((m) => m.clientId === 'own-1').every((m) => m.deleted));
});

test('копія: заміри зберігаються й відновлюються на чистому телефоні', () => {
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена'), C('c2', 'Іван')],
    measurements: [M('c1', '2026-12-01', { weight: 62.4 }, 100), M('c2', '2026-12-02', { chest: 104, arm: 38.5 }, 100)],
  });
  const text = JSON.stringify(buildPackage('backup', selectBackup(trainer), trainer.meta));
  const r = importText(phone(), text);
  assert.equal(r.error, undefined);
  assert.equal(r.state.meta.role, 'trainer');
  assert.deepEqual(r.state.measurements.map((m) => m.id).sort(), ['m-c1-2026-12-01', 'm-c2-2026-12-02']);
});

test('файл старішої версії (без замірів) читається як раніше і наявних замірів не чіпає', () => {
  const trainer = phone({ role: 'trainer', clients: [C('c1', 'Олена')] });
  const pkg = buildPackage('trainer-to-client', selectForClient(trainer, 'c1'), trainer.meta);
  delete pkg.measurements;
  const client = phone({
    role: 'client', clientId: 'c1', clients: [C('c1', 'Олена')], measurements: [M('c1', '2026-12-01', { weight: 62 }, 5)],
  });
  const r = importText(client, JSON.stringify(pkg));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.changes.measurements, []);
  assert.equal(r.state.measurements.length, 1);
});

test('биті заміри у файлі → «Файл пошкоджений…», нічого не записано', () => {
  const trainer = phone({ role: 'trainer', clients: [C('c1', 'Олена')], measurements: [M('c1', '2026-12-01', { weight: 62 }, 5)] });
  const client = phone({ role: 'client', clientId: 'c1', clients: [C('c1', 'Олена')] });
  const broken = [
    (m) => { m.values = { weight: '62' }; },
    (m) => { m.values = { weight: -1 }; },
    (m) => { m.id = 'm-c2-2026-12-01'; },            // id не цього клієнта — чужий замір не підмінити
    (m) => { m.date = '01.12.2026'; },
    (m) => { m.clientId = '../x'; m.id = `m-${m.clientId}-${m.date}`; },
    (m) => { delete m.updatedAt; },
    (m) => { delete m.values; },
  ];
  for (const breakIt of broken) {
    const pkg = buildPackage('trainer-to-client', selectForClient(trainer, 'c1'), trainer.meta);
    pkg.measurements = pkg.measurements.map((m) => ({ ...m }));
    breakIt(pkg.measurements[0]);
    const r = importText(client, JSON.stringify(pkg));
    assert.match(r.error || '', /пошкоджений/, breakIt.toString());
    assert.deepEqual(r.state, client);
  }
  const notList = buildPackage('trainer-to-client', selectForClient(trainer, 'c1'), trainer.meta);
  notList.measurements = { x: 1 };
  assert.match(importText(client, JSON.stringify(notList)).error, /пошкоджений/);
});

test('чужі заміри у файлі тренера (іншого клієнта) клієнту не записуються', () => {
  const trainer = phone({
    role: 'trainer', clients: [C('c1', 'Олена'), C('c2', 'Іван')],
    measurements: [M('c1', '2026-12-01', { weight: 62 }, 5)],
  });
  const pkg = buildPackage('trainer-to-client', selectForClient(trainer, 'c1'), trainer.meta);
  pkg.measurements.push(M('c2', '2026-12-01', { weight: 90 }, 5));
  const client = phone({ role: 'client', clientId: 'c1', clients: [C('c1', 'Олена')] });
  const r = importText(client, JSON.stringify(pkg));
  assert.deepEqual(r.state.measurements.map((m) => m.clientId), ['c1']);
});

test('два телефони правили той самий показник, зокрема одночасно та з різними годинниками', () => {
  const base = M('c1', '2026-12-16', { weight: 68, waist: 70, arm: 30 }, 10);
  for (const time of [20, 30, 40]) {
    const own = changeMeasurement(base, { ...base, values: { weight: 69, waist: 70 } }, 30);
    const remote = changeMeasurement(base, { ...base, values: { weight: 67, waist: 71, arm: 29 } }, time);
    const old = phone({ role: 'trainer', clients: [C('c1', 'Іра')], measurements: [own] });
    const current = phone({ role: 'client', clientId: 'c1', clients: old.clients, measurements: [remote] });
    const pkg = JSON.parse(clientFile(current));
    const { state, conflicts } = applyImport(pkg, old);
    assert.deepEqual(conflicts.map(f => f.key).sort(), ['arm', 'weight']);
    resolveMeasurements(state, conflicts, conflicts.map(f => f.key === 'weight' ? 'file' : 'local'), 5);
    const [row] = state.measurements;
    assert.equal(isMeasurement(row), true);
    assert.deepEqual(row.values, { weight: 67, waist: 71 });
    assert.equal(row.fieldAt.waist, time);
    assert.ok(row.fieldAt.arm > Math.max(time, 30) && row.fieldAt.weight === row.fieldAt.arm);
    for (const prev of [own, remote, base]) {
      assert.deepEqual(measurementConflicts(row, prev), []);
      assert.deepEqual(measurementConflicts(prev, row), []);
      assert.equal(mergeMeasurement(row, prev), row);
    }
    const updated = commit(old, state);
    const repeat = applyImport(pkg, updated);
    assert.deepEqual(repeat.conflicts, []);
    assert.deepEqual(repeat.state.measurements, []);
    const back = importText(current, trainerFile(updated, 'c1'));
    assert.deepEqual(back.state.measurements[0].values, row.values);
  }
});

test('послідовні зміни поля і видалення дня відрізняються від незалежних правок', () => {
  const first = M('c1', '2026-12-16', { weight: 70, waist: 72 }, 100);
  const other = changeMeasurement(first, { ...first, values: { weight: 68, waist: 72 } }, 130);
  const deleted = changeMeasurement(first, { ...first, deleted: true }, 140);
  assert.deepEqual(measurementConflicts(first, deleted), []);
  assert.deepEqual(measurementConflicts(other, deleted).map(d => d.key), ['weight']);
  const again = changeMeasurement(deleted, { ...first, values: { weight: 66 } }, 150);
  for (const x of [first, deleted]) assert.deepEqual(measurementConflicts(x, again), []);
  for (const x of [again, deleted, other, mergeMeasurement(deleted, other)]) assert.equal(isMeasurement(x), true);
  for (const seenAt of [null, [], { weight: 'x' }, { weight: [1, 150] }, { weight: [-5] }, { constructor: [1] }]) {
    assert.equal(isMeasurement({ ...again, seenAt }), false);
  }
  assert.equal(isMeasurement({ ...again, deleted: true }), false);
  assert.equal(isMeasurement({ ...again, date: '2026-02-31', id: 'm-c1-2026-02-31' }), false);
});
