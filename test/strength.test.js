import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { seedEquipment, exerciseTabs, menuEquipment, repsOnly } from '../src/core/catalog.js';
import { searchExercises } from '../src/core/gym.js';
import { groupsFor } from '../src/core/muscles.js';
import { exerciseWeightMode, formatSetLine, validateSet, weightStep } from '../src/core/model.js';
import { programOptions } from '../src/core/program.js';
import { chartSeries } from '../src/core/chartdata.js';
import { analyse } from '../src/core/stats.js';
import { equipmentIcon, noAdjustmentsText, schemeFor, schemeSvg } from '../src/schemes/index.js';

const catalog = seedEquipment();
const machine = slug => catalog.find(e => e.id === 'eq-' + slug);
const pairs = [['db-front', 'db-front-fly'], ['bb-bench', 'bb-incline'], ['smith-bench', 'smith-incline'],
  ['smith-squat', 'smith-squat-angled'], ['crunch-mat', 'crunch-decline']];

test('нові вправи в меню, програмі й на карті м’язів, кожна зі своєю ілюстрацією', () => {
  const menu = menuEquipment(catalog).map(item => item.equipment);
  const options = programOptions(catalog);
  for (const [slug, group, muscles] of [
    ['dips', 'arms', ['chest', 'triceps']], ['trx-curl', 'arms', ['biceps']],
    ['db-front-fly', 'dumbbells', ['chest', 'shoulders']],
    ['smith-squat', 'legs', ['glutes', 'quads']], ['smith-squat-angled', 'legs', ['glutes', 'quads']],
    ['smith-bench', 'chest', ['chest']], ['smith-incline', 'chest', ['chest']],
    ['crunch-mat', 'abs', ['core']], ['crunch-decline', 'abs', ['core']],
    ['plate-front', 'shoulders', ['shoulders']], ['hyperextension', 'back', ['back', 'glutes', 'hamstrings']],
  ]) {
    const eq = machine(slug);
    const id = eq.id + '-a';
    assert.equal(eq.group, group);
    assert.ok(menu.includes(eq));
    assert.deepEqual(groupsFor(id), muscles);
    assert.equal(options.filter(o => o.exerciseId === id && o.equipmentId === eq.id && !o.cardio).length, 1);
    const src = 'images/schemes/' + slug + '.webp';
    assert.ok(existsSync(new URL('../' + src, import.meta.url)));
    assert.ok(equipmentIcon(eq).includes(src));
    assert.ok(schemeSvg(schemeFor(eq), eq, id).includes(src));
  }
});

test('пошук за звичними назвами і різними відмінками знаходить потрібний варіант', () => {
  for (const [query, slug] of [
    ['Бруси', 'dips'], ['бруса', 'dips'], ['віджимання на брусах', 'dips'],
    ['петлі', 'trx-curl'], ['TRX біцепс', 'trx-curl'], ['згинання на петлях трх', 'trx-curl'],
    ['гантелями нижнім хватом', 'db-front-fly'], ['підйом двома руками', 'db-front-fly'],
    ['присід в сміті рівному', 'smith-squat'], ['присід Сміт під нахилом', 'smith-squat-angled'],
    ['Сміт горизонтальн', 'smith-bench'], ['сміт жим наклонна лавка', 'smith-incline'],
    ['жим штанги від груді похила лава', 'bb-incline'], ['прес на підлозі на коврику', 'crunch-mat'],
    ['прес на наклонній лавці', 'crunch-decline'], ['піднімання бліна', 'plate-front'], ['гіперекст', 'hyperextension'],
  ]) assert.deepEqual(searchExercises(catalog, query).map(hit => hit.eq.id), ['eq-' + slug], query);
});

test('перемикачі працюють в обидва боки, не ведуть на сховане й зберігають власні вкладки', () => {
  for (const pair of pairs) {
    const entries = pair.map(machine);
    for (const eq of entries) {
      assert.deepEqual(exerciseTabs(catalog, eq).map(tab => [tab.equipmentId, tab.id]),
        entries.map(e => [e.id, e.id + '-a']));
    }
    const [a, b] = entries;
    for (const patch of [{ hidden: true }, { deleted: true }, { retired: true }, { exercises: [] }]) {
      assert.equal(exerciseTabs([a, { ...b, ...patch }], a).length, 1);
    }
    const own = { ...a, exercises: [...a.exercises, { id: 'own', name: 'Власна вправа' }] };
    assert.deepEqual(exerciseTabs([own, b], own).map(tab => tab.id), [a.id + '-a', 'own']);
  }
  assert.deepEqual(exerciseTabs(catalog, machine('15')).map(tab => tab.id), ['eq-15-a', 'eq-15-b']);
});

test('підйом зі зведенням — обидві гантелі одночасно, вага окремо для кожної руки', () => {
  const eq = machine('db-front-fly');
  const id = 'eq-db-front-fly-a';
  assert.deepEqual(exerciseTabs(catalog, eq).map(t => t.name), ['По черзі', 'Зі зведенням']);
  assert.match(noAdjustmentsText(eq, id), /долонями догори.*одночасно/);
  const mode = exerciseWeightMode(eq, id);
  assert.equal(mode, 'perHand');
  const { set } = validateSet(mode, { reps: 12, left: '2,5', right: '3' }, { step: weightStep(eq) });
  assert.equal(formatSetLine(eq, id, set), '12 × Л 2,5 / П 3 кг');
});

test('Сміт і диск — одна вага з кроком 2,5 кг, хват на обох жимах зберігається в підході', () => {
  for (const slug of ['smith-squat', 'smith-squat-angled', 'smith-bench', 'smith-incline', 'plate-front']) {
    const eq = machine(slug);
    const id = eq.exercises[0].id;
    const mode = exerciseWeightMode(eq, id);
    assert.equal(mode, 'single');
    const opts = { step: weightStep(eq), adjustments: eq.adjustments };
    assert.equal(opts.step, 2.5);
    assert.equal(validateSet(mode, { reps: 8, weight: 11 }, opts).ok, false);
    const { set } = validateSet(mode, { reps: 8, weight: '12,5', adj: { grip: 'wide' } }, opts);
    const press = ['smith-bench', 'smith-incline'].includes(slug);
    assert.equal(set.weight, 12.5);
    assert.equal(set.adj?.grip, press ? 'wide' : undefined);
    if (press) assert.match(formatSetLine(eq, id, set), /Широкий/);
  }
});

test('власна вага — рекорди повторень окремо від підтягувань, у графіку й обсязі враховується +кг', () => {
  for (const slug of ['crunch-mat', 'crunch-decline', 'hyperextension', 'dips', 'trx-curl']) {
    const eq = machine(slug);
    const exerciseId = eq.exercises[0].id;
    const mode = exerciseWeightMode(eq, exerciseId);
    assert.equal(mode, 'bodyweight');
    const session = (date, sets) => ({ date, exerciseId, equipmentId: eq.id, sets });
    const row = session('2026-12-20', [validateSet(mode, { reps: 15 }).set]);
    const rows = [session('2026-12-19', [{ reps: 10, extra: null }]), row];
    assert.equal(formatSetLine(eq, exerciseId, row.sets[0]), '15 повт.');
    const weighted = !['crunch-mat', 'trx-curl'].includes(slug);
    assert.equal(repsOnly(exerciseId), !weighted);
    if (weighted) {
      const { set } = validateSet(mode, { reps: 8, extra: '7,5' });
      assert.equal(formatSetLine(eq, exerciseId, set), '8 × +7,5 кг');
      row.sets.push(set);
    }
    const chart = chartSeries(mode, rows);
    assert.deepEqual(chart.series.map(s => s.points.map(p => p.y)), weighted ? [[10, 15], [7.5]] : [[10, 15]]);
    const data = analyse(rows, catalog, row.date);
    assert.equal(data.days.get(row.date).volume, weighted ? 60 : 0);
    assert.deepEqual(data.records.map(r => [r.type, r.value]), [['bodyweight', 15]]);
  }
});
