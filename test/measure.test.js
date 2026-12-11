// Заміри клієнта: чиста логіка (src/core/measure.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  METRICS, MEASURE_GROUPS, metricOf, measurementId, validateValues, validMeasureDate, isMeasurement, formatValue,
  formatDelta, sortMeasurements, metricsWithData, measureRows, measureSeries,
} from '../src/core/measure.js';
import { dateToT } from '../src/core/chartdata.js';

const M = (date, values, extra = {}) => ({ id: measurementId('c1', date), clientId: 'c1', date, values, updatedAt: 10, ...extra });

test('METRICS: унікальні id, кожен у своїй групі, вага — перша', () => {
  const ids = METRICS.map((m) => m.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids[0], 'weight');
  for (const m of METRICS) {
    assert.ok(MEASURE_GROUPS[m.group], m.id);
    assert.ok(m.label && m.max > 0, m.id);
    assert.match(m.id, /^[a-z][a-z0-9-]*$/);
  }
  assert.equal(metricOf('waist').unit, 'см');
  assert.equal(metricOf('нема'), null);
});

test('validateValues: кома й крапка, порожні поля пропускаються, округлення до сотих', () => {
  const r = validateValues({ weight: '82,4', 'fat-pct': '18.25', waist: ' 84 ', muscle: '', chest: undefined, bmi: 24.137 });
  assert.deepEqual(r, { ok: true, values: { weight: 82.4, 'fat-pct': 18.25, bmi: 24.14, waist: 84 } });
});

test('validateValues: не число, нуль, завелике — помилка під своїм полем; нічого не вписано — empty', () => {
  const r = validateValues({ weight: 'вісімдесят', 'fat-pct': '0', waist: '840', arm: '38' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ['fat-pct', 'waist', 'weight']);
  assert.match(r.errors.weight, /число/);
  assert.match(r.errors.waist, /перевірте/);
  assert.deepEqual(validateValues({}), { ok: false, errors: {}, empty: true });
  assert.deepEqual(validateValues({ weight: '  ' }), { ok: false, errors: {}, empty: true });
  assert.equal(validateValues({ weight: '-5' }).ok, false);
  assert.equal(validateValues({ weight: '8e1' }).ok, false);
});

test('validMeasureDate: справжня дата не з майбутнього', () => {
  assert.equal(validMeasureDate('2026-12-11', '2026-12-11'), '2026-12-11');
  assert.equal(validMeasureDate('2026-11-30', '2026-12-11'), '2026-11-30');
  assert.equal(validMeasureDate('2026-12-12', '2026-12-11'), null);
  assert.equal(validMeasureDate('2026-02-30', '2026-12-11'), null);
  for (const bad of ['', '11.12.2026', null, 20261211]) assert.equal(validMeasureDate(bad, '2026-12-11'), null);
});

test('measurementId / isMeasurement: один замір на клієнта й дату; чужий id, не числа, сміття — ні', () => {
  assert.equal(measurementId('c1', '2026-12-11'), 'm-c1-2026-12-11');
  assert.ok(isMeasurement(M('2026-12-11', { weight: 82.4 })));
  assert.ok(isMeasurement(M('2026-12-11', { weight: 82.4, 'new-metric': 5 })), 'показник з новішої версії не ламає файл');
  assert.ok(isMeasurement({ id: 'm-c1-2026-12-11', clientId: 'c1', date: '2026-12-11', deleted: true, updatedAt: 5 }));
  assert.ok(!isMeasurement({ ...M('2026-12-11', { weight: 82.4 }), id: 'm-c2-2026-12-11' }), 'id не від цього клієнта');
  assert.ok(!isMeasurement(M('2026-12-11', { weight: '82' })));
  assert.ok(!isMeasurement(M('2026-12-11', { weight: -1 })));
  assert.ok(!isMeasurement(M('2026-12-11', { 'Вага <b>': 1 })));
  assert.ok(!isMeasurement(M('11.12.2026', { weight: 82 })));
  assert.ok(!isMeasurement({ id: 'm-c1-2026-12-11', clientId: 'c1', date: '2026-12-11' }), 'живий запис без значень');
  for (const bad of [null, 5, [], 'x']) assert.ok(!isMeasurement(bad));
});

test('formatValue / formatDelta', () => {
  assert.equal(formatValue('weight', 82.4), '82,4 кг');
  assert.equal(formatValue('fat-pct', 18), '18 %');
  assert.equal(formatValue('bmi', 24.1), '24,1');
  assert.equal(formatDelta(-0.6), '−0,6');
  assert.equal(formatDelta(1.25), '+1,25');
  assert.equal(formatDelta(0), '');
  assert.equal(formatDelta(null), '');
});

const LIST = [
  M('2026-10-01', { weight: 84, waist: 88 }),
  M('2026-11-01', { weight: 83, 'fat-pct': 20 }),
  M('2026-12-01', { weight: 82.4, 'fat-pct': 18.5, waist: 85 }),
  M('2026-11-15', { weight: 90 }, { deleted: true }),
];

test('sortMeasurements: від нових до старих, без видалених; metricsWithData — у порядку показників', () => {
  assert.deepEqual(sortMeasurements(LIST).map((m) => m.date), ['2026-12-01', '2026-11-01', '2026-10-01']);
  assert.deepEqual(metricsWithData(LIST), ['weight', 'fat-pct', 'waist']);
  assert.deepEqual(metricsWithData([]), []);
  assert.deepEqual(sortMeasurements(null), []);
});

test('measureRows: значення і зміна проти попереднього заміру, де цей показник був', () => {
  const rows = measureRows(LIST[2], LIST);
  assert.deepEqual(rows.map((r) => [r.id, r.text, r.deltaText]), [
    ['weight', '82,4 кг', '−0,6'],
    ['fat-pct', '18,5 %', '−1,5'],
    ['waist', '85 см', '−3'], // талії в листопаді не міряли — порівняння з жовтнем
  ]);
  const first = measureRows(LIST[0], LIST);
  assert.deepEqual(first.map((r) => [r.id, r.delta, r.deltaText]), [['weight', null, ''], ['waist', null, '']]);
  // видалений замір (90 кг) у порівнянні не бере участі
  assert.equal(measureRows(LIST[2], LIST)[0].delta, -0.6);
});

test('measureSeries: точка на кожен замір з цим показником, за датою; невідомий показник — порожньо', () => {
  const r = measureSeries('weight', LIST);
  assert.equal(r.series.length, 1);
  assert.equal(r.yUnit, 'кг');
  assert.equal(r.series[0].label, 'Вага, кг');
  assert.deepEqual(r.series[0].points.map((p) => [p.t, p.y]), [
    [dateToT('2026-10-01'), 84], [dateToT('2026-11-01'), 83], [dateToT('2026-12-01'), 82.4],
  ]);
  assert.equal(measureSeries('waist', LIST).series[0].points.length, 2);
  assert.equal(measureSeries('bmi', LIST).series.length, 0, 'немає значень — немає серії');
  assert.equal(measureSeries('bmi', LIST).series.length, 0);
  assert.equal(measureSeries('bmi', [M('2026-12-01', { bmi: 24.1 })]).series[0].label, 'ІМТ');
  assert.deepEqual(measureSeries('нема', LIST), { series: [], yUnit: '' });
});
