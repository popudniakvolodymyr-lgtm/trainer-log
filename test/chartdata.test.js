import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chartSeries, filterChartSessions } from '../src/core/chartdata.js';

// Очікування пораховано вручну з прикладів нижче, не з коду під тестом.
const day = (y, m, d) => Date.UTC(y, m - 1, d);
const session = (date, sets, extra = {}) => ({
  id: `s-${date}`, clientId: 'c1', equipmentId: 'e1', exerciseId: 'x1', date, sets, updatedAt: 1, ...extra,
});

test('одна вага: кожен підхід — окрема точка, підписана повтореннями', () => {
  const res = chartSeries('single', [
    session('2026-10-17', [{ reps: 12, weight: 45 }, { reps: 10, weight: 50 }]),
    session('2026-10-10', [{ reps: 10, weight: 40 }]),
  ]);
  assert.equal(res.yUnit, 'кг');
  assert.equal(res.series.length, 1);
  const pts = res.series[0].points;
  assert.deepEqual(pts.map((p) => p.y), [40, 45, 50]); // від старих до нових
  assert.deepEqual(pts.map((p) => p.t), [day(2026, 10, 10), day(2026, 10, 17), day(2026, 10, 17)]);
  assert.deepEqual(pts.map((p) => p.label), ['×10', '×12', '×10']);
});

test('жодних обчислених «робочих» значень: три підходи → рівно три точки в одній серії', () => {
  const res = chartSeries('single', [
    session('2026-10-17', [{ reps: 10, weight: 40 }, { reps: 10, weight: 40 }, { reps: 8, weight: 60 }]),
  ]);
  assert.equal(res.series.length, 1);
  assert.equal(res.series[0].points.length, 3);
  assert.deepEqual(res.series[0].points.map((p) => p.y), [40, 40, 60]);
});

test('Л/П: дві серії різних кольорів, ліва й права вага окремо', () => {
  const res = chartSeries('perHand', [
    session('2026-10-17', [{ reps: 10, left: 20, right: 22.5 }]),
    session('2026-10-10', [{ reps: 8, left: 17.5, right: 20 }]),
  ]);
  assert.equal(res.yUnit, 'кг');
  assert.equal(res.series.length, 2);
  const [l, r] = res.series;
  assert.equal(l.key, 'left');
  assert.equal(r.key, 'right');
  assert.notEqual(l.color, r.color);
  assert.deepEqual(l.points.map((p) => p.y), [17.5, 20]);
  assert.deepEqual(r.points.map((p) => p.y), [20, 22.5]);
  assert.match(l.label, /Л/);
  assert.match(r.label, /П/);
});

test('турнік без ваги — серія повторень', () => {
  const res = chartSeries('bodyweight', [
    session('2026-10-10', [{ reps: 8, extra: null }]),
    session('2026-10-17', [{ reps: 10, extra: null }, { reps: 9, extra: null }]),
  ]);
  assert.equal(res.yUnit, 'повт.');
  assert.equal(res.series.length, 1);
  assert.deepEqual(res.series[0].points.map((p) => p.y), [8, 10, 9]);
});

test('турнік із додатковою вагою: дві осі — повторення без ваги і дод. вага окремо, без провалів у 0', () => {
  const res = chartSeries('bodyweight', [
    session('2026-10-10', [{ reps: 8, extra: null }]),
    session('2026-10-17', [{ reps: 5, extra: 0 }, { reps: 6, extra: 7.5 }, { reps: 5, extra: 15 }]),
  ]);
  assert.equal(res.yUnit, 'повт. / кг');
  assert.equal(res.series.length, 2);
  const [reps, extra] = res.series;
  assert.equal(reps.key, 'reps');
  assert.equal(reps.unit, 'повт.');
  assert.deepEqual(reps.points.map((p) => p.y), [8, 5]);
  assert.equal(extra.key, 'extra');
  assert.equal(extra.unit, 'кг');
  assert.deepEqual(extra.points.map((p) => p.y), [7.5, 15]);
  assert.deepEqual(extra.points.map((p) => p.label), ['×6', '×5']);
  // лише підходи з дод. вагою — одна серія у кг
  const onlyExtra = chartSeries('bodyweight', [session('2026-10-17', [{ reps: 6, extra: 10 }])]);
  assert.equal(onlyExtra.yUnit, 'кг');
  assert.equal(onlyExtra.series.length, 1);
  assert.equal(onlyExtra.series[0].key, 'extra');
});

test('кардіо: тривалість і дистанція — дві серії; підхід без км не дає точки дистанції', () => {
  const res = chartSeries('cardio', [
    session('2026-10-10', [{ minutes: 20, km: null, kcal: null }]),
    session('2026-10-17', [{ minutes: 30, km: 5, kcal: 250 }]),
  ]);
  assert.equal(res.series.length, 2);
  const [min, km] = res.series;
  assert.equal(min.key, 'minutes');
  assert.equal(min.unit, 'хв');
  assert.deepEqual(min.points.map((p) => p.y), [20, 30]);
  assert.equal(km.key, 'km');
  assert.equal(km.unit, 'км');
  assert.deepEqual(km.points.map((p) => p.y), [5]);
  assert.deepEqual(km.points.map((p) => p.t), [day(2026, 10, 17)]);
});

test('одна вага: старі записи Л/П (до переходу на суму) сумуються й лишаються на графіку', () => {
  const res = chartSeries('single', [
    session('2026-12-07', [{ reps: 10, left: 20, right: 20 }, { reps: 5, left: 50, right: 50 }]),
    session('2026-12-10', [{ reps: 8, weight: 90 }]),
  ]);
  assert.equal(res.series.length, 1);
  assert.deepEqual(res.series[0].points.map((p) => p.y), [40, 100, 90]);
  assert.deepEqual(res.series[0].points.map((p) => p.label), ['×10', '×5', '×8']);
});

test('порожньо: немає сесій або всі видалені → жодної серії', () => {
  assert.deepEqual(chartSeries('single', []).series, []);
  const del = session('2026-10-17', [{ reps: 10, weight: 40 }], { deleted: true });
  assert.deepEqual(chartSeries('single', [del]).series, []);
  assert.deepEqual(chartSeries('single', [session('2026-10-17', [])]).series, []);
});

// --- дві ноги / одна нога (spec «Правки, третя черга» W2) --------------------

test('legs: дві ноги — одна серія загальної ваги', () => {
  const res = chartSeries('legs', [
    session('2026-10-17', [{ reps: 10, weight: 120, leg: null }, { reps: 8, weight: 130, leg: null }]),
    session('2026-10-10', [{ reps: 10, weight: 110, leg: null }]),
  ]);
  assert.equal(res.yUnit, 'кг');
  assert.equal(res.series.length, 1);
  assert.deepEqual(res.series[0].points.map((p) => p.y), [110, 120, 130]);
  assert.deepEqual(res.series[0].points.map((p) => p.label), ['×10', '×10', '×8']);
});

test('legs: одна нога — ліва й права окремими серіями своїх кольорів, поруч з двома ногами', () => {
  const res = chartSeries('legs', [
    session('2026-10-17', [
      { reps: 10, weight: 120, leg: null },
      { reps: 10, weight: 60, leg: 'left' },
      { reps: 10, weight: 62.5, leg: 'right' },
      { reps: 8, weight: 65, leg: 'left' },
    ]),
  ]);
  assert.equal(res.series.length, 3);
  const both = res.series.find((s) => s.points.some((p) => p.y === 120));
  const left = res.series.find((s) => /ліва нога/.test(s.label));
  const right = res.series.find((s) => /права нога/.test(s.label));
  assert.ok(both && left && right);
  assert.deepEqual(both.points.map((p) => p.y), [120]);
  assert.deepEqual(left.points.map((p) => p.y), [60, 65]);
  assert.deepEqual(right.points.map((p) => p.y), [62.5]);
  assert.equal(new Set(res.series.map((s) => s.color)).size, 3, 'три різні кольори');
  assert.equal(new Set(res.series.map((s) => s.key)).size, 3);
});

test('legs: старі записи Л/П на цих тренажерах — як були (дві серії Л і П)', () => {
  const res = chartSeries('legs', [
    session('2026-10-10', [{ reps: 8, left: 17.5, right: 20 }]),
    session('2026-10-17', [{ reps: 10, weight: 120, leg: null }]),
  ]);
  const l = res.series.find((s) => s.key === 'left');
  const r = res.series.find((s) => s.key === 'right');
  assert.deepEqual(l.points.map((p) => p.y), [17.5]);
  assert.deepEqual(r.points.map((p) => p.y), [20]);
  assert.match(l.label, /Л/);
  assert.match(r.label, /П/);
  const both = res.series.find((s) => s.key !== 'left' && s.key !== 'right');
  assert.deepEqual(both.points.map((p) => p.y), [120]);
  assert.equal(res.series.length, 3);
});

// --- кросовер: графік за типом вправи (spec «Правки, п'ята черга» P4) -------------------------
import { exerciseWeightMode } from '../src/core/model.js';

const CROSSOVER = {
  id: 'eq-crossover', name: 'Кросовер', group: 'chest', weightMode: 'single', step: 5,
  exercises: [
    { id: 'eq-crossover-a', name: 'Зведення рук у кросовері', weightMode: 'perHand' },
    { id: 'eq-crossover-c', name: 'Тяга каната до обличчя', weightMode: 'single' },
  ],
  adjustments: [],
};

test('кросовер: зведення — дві серії Л і П, тяга каната — одна вага; хват і смайлик точок не додають', () => {
  const fly = chartSeries(exerciseWeightMode(CROSSOVER, 'eq-crossover-a'), [
    session('2026-10-20', [{ reps: 12, left: 10, right: 15, adj: { handle: 'd-handle' }, feel: 3 }, { reps: 10, left: 15, right: 15 }]),
  ]);
  assert.deepEqual(fly.series.map((s) => [s.key, s.points.map((p) => p.y)]), [['left', [10, 15]], ['right', [15, 15]]]);
  const rope = chartSeries(exerciseWeightMode(CROSSOVER, 'eq-crossover-c'), [
    session('2026-10-20', [{ reps: 10, weight: 40, adj: { handle: 'rope' }, feel: 4 }]),
  ]);
  assert.deepEqual(rope.series.map((s) => [s.key, s.points.map((p) => [p.y, p.label])]), [['weight', [[40, '×10']]]]);
});

import { pickDateTicks } from '../src/ui/chart.js';

test('pickDateTicks: близькі дати на осі X не накладаються одна на одну', () => {
  const day = (d) => Date.UTC(2026, 9, d);
  const days = [day(1), day(17), day(18)]; // 17 і 18 стоять впритул біля правого краю
  const xOf = (t) => 58 + ((t - days[0]) / (days[2] - days[0])) * 272;
  const ticks = pickDateTicks(days, xOf, { minGap: 46 });
  assert.deepEqual(ticks, [day(1), day(18)], '17.10 пропущено, щоб не налізло на 18.10');
  // рівномірні дати лишаються всі
  const spread = [day(1), day(10), day(20), day(30)];
  const xSpread = (t) => 58 + ((t - spread[0]) / (spread[3] - spread[0])) * 272;
  assert.deepEqual(pickDateTicks(spread, xSpread, { minGap: 46 }), spread);
});

test('фільтри графіка зберігають історію і справжній номер підходу', () => {
  const set = { reps: 5, weight: 60, adj: { grip: 'wide' }, leg: 'right' };
  const records = [
    session('2026-10-01', [set]), session('2026-10-02', [{ ...set, warmup: true }, set, { ...set, leg: null }]),
    session('2026-10-31', [{ ...set, adj: { grip: 'normal' } }, set]), session('2026-11-01', [set]),
    session('2026-10-22', [set], { deleted: true }),
  ];
  const original = JSON.stringify(records);
  const all = filterChartSessions(records);
  assert.deepEqual(chartSeries('legs', all), chartSeries('legs', records));
  const result = filterChartSessions(records, {
    end: '2026-10-31', days: 30, warmups: false, leg: 'right', adj: { grip: 'wide' },
  });
  assert.deepEqual(result.map(s => s.date), ['2026-10-02', '2026-10-31']);
  assert.deepEqual(chartSeries('legs', result).series[0].points.map(p => p.n), [2, 2]);
  assert.equal(filterChartSessions(records, { leg: 'both' }).length, 1);
  assert.equal(JSON.stringify(records), original);
});
