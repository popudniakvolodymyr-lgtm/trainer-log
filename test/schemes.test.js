import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedEquipment, HANDLES } from '../src/core/catalog.js';
import { SCHEMES, schemeFor } from '../src/schemes/registry.js';
import { handleIcon } from '../src/schemes/handles.js';
import { valuesFor, makeSetting, positionHint } from '../src/schemes/values.js';
import {
  renameEquipment, addEquipment, addExercise, renameExercise, removeExercise,
  addAdjustment, renameAdjustment, renameOption, setPositionCount, removeAdjustment, parseOptions,
} from '../src/schemes/equipment-edit.js';

// Очікування — зі spec.md (історії 18–24) і gym/adjustments.md, не з коду під тестом.
const byId = Object.fromEntries(seedEquipment().map((e) => [e.id, e]));
const active = (eq) => eq.adjustments.filter((a) => !a.deleted);

// Значення мітки регулювання на малюнку: <g … data-marker="<adj>" … data-value="<v>">
const markerValue = (svg, adjId) => {
  const m = new RegExp(`data-marker="${adjId}"[^>]*data-value="([^"]*)"`).exec(svg);
  return m ? m[1] : null;
};

// Кардіо (Q8) малює таск 10 у src/schemes/cardio.js — до того заглушка; таск 10 прибирає звідси.
const PENDING = new Set();

test('кожен schemeId каталогу має схему в реєстрі', () => {
  for (const eq of seedEquipment()) {
    if (!eq.schemeId || eq.hidden || PENDING.has(eq.schemeId)) continue;
    assert.ok(schemeFor(eq), `${eq.id}: немає схеми ${eq.schemeId}`);
    assert.equal(schemeFor(eq).id, eq.schemeId, eq.id);
  }
  assert.equal(schemeFor(byId['eq-03']), SCHEMES.butterfly);
  assert.equal(schemeFor(byId['eq-22']), SCHEMES['lever-row']);
  assert.equal(schemeFor(byId['eq-26']), SCHEMES['low-row']);
  assert.equal(schemeFor({ ...byId['eq-01'], schemeId: null }), null, 'без schemeId — заглушка');
  assert.equal(schemeFor({ ...byId['eq-01'], schemeId: 'немає-такої' }), null);
});

test('кожна схема: мітка (data-adj) для кожного регулювання тренажера', () => {
  for (const eqId of ['eq-03', 'eq-22', 'eq-26']) {
    const eq = byId[eqId];
    const svg = schemeSvg(schemeFor(eq), eq, eq.exercises[0].id, {});
    assert.match(svg, /^<svg[\s>]/, eqId);
    assert.match(svg, /<\/svg>$/, eqId);
    for (const a of active(eq)) {
      assert.ok(svg.includes(`data-adj="${a.id}"`), `${eqId}: немає мітки ${a.id}`);
    }
  }
});

test('«Метелик»: передані значення підсвічують мітки; позиції 1…5 з поясненням — у вікні вибору', () => {
  const eq = byId['eq-03'];
  const sc = SCHEMES.butterfly;
  const svg = schemeSvg(sc, eq, 'eq-03-a', { seat: 4, 'handles-pos': 2 });
  assert.equal(markerValue(svg, 'seat'), '4');
  assert.equal(markerValue(svg, 'handles-pos'), '2');
  for (const adj of ['seat', 'handles-pos']) {
    const p = pickerArt(sc, eq.adjustments.find((a) => a.id === adj), 3);
    for (let n = 1; n <= 5; n++) assert.ok(p.includes(`data-pick="${n}"`), `немає позиції ${adj}:${n}`);
  }
  const seatPick = pickerArt(sc, eq.adjustments.find((a) => a.id === 'seat'), 1);
  assert.ok(seatPick.includes('найнижче') && seatPick.includes('найвище'));
  const hpPick = pickerArt(sc, eq.adjustments.find((a) => a.id === 'handles-pos'), 1);
  assert.ok(hpPick.includes('ближче до грудей') && hpPick.includes('найширше розведені'));
  // інша пара значень — інші мітки (значення справді з аргументу)
  const svg2 = schemeSvg(sc, eq, 'eq-03-a', { seat: 1 });
  assert.equal(markerValue(svg2, 'seat'), '1');
  assert.equal(markerValue(svg2, 'handles-pos'), '');
});

test('горизонтальна тяга (№22): мітки сидіння й хвату, три зони хвату у вікні вибору, вибрана підсвічена, «збоку» немає', () => {
  const eq = byId['eq-22'];
  const sc = SCHEMES['lever-row'];
  const svg = schemeSvg(sc, eq, 'eq-22-a', { seat: 3, grip: 'red' });
  assert.equal(markerValue(svg, 'seat'), '3');
  assert.equal(markerValue(svg, 'grip'), 'red');
  const seatPick = pickerArt(sc, eq.adjustments.find((a) => a.id === 'seat'), 3);
  for (let n = 1; n <= 5; n++) assert.ok(seatPick.includes(`data-pick="${n}"`));
  const p = pickerArt(sc, eq.adjustments.find((a) => a.id === 'grip'), 'red');
  for (const opt of ['green', 'red', 'orange']) assert.ok(p.includes(`data-pick="${opt}"`), opt);
  assert.match(p, /data-pick="red"[^>]*class="[^"]*is-on/);
  assert.doesNotMatch(p, /data-pick="green"[^>]*class="[^"]*is-on/);
  assert.ok(p.includes('Вигин'), 'назва вибраної позиції хвату');
  assert.ok(!/збоку/i.test(svg + p));
});

test('перейменована позиція хвату — нова назва у вікні вибору, текст екранується', () => {
  const eq = byId['eq-22'];
  const renamed = renameOption(eq, 'grip', 'red', 'Вигин <угору>');
  const p = pickerArt(SCHEMES['lever-row'], renamed.adjustments.find((a) => a.id === 'grip'), 'red');
  assert.ok(p.includes('Вигин &lt;угору&gt;'));
  assert.ok(!p.includes('<угору>'));
});

test('тяга нижнього блоку: мітка ручки зі значенням; у вікні вибору — малюнок і назва ручки', () => {
  const eq = byId['eq-26'];
  const sc = SCHEMES['low-row'];
  assert.equal(markerValue(schemeSvg(sc, eq, 'eq-26-a', { handle: 'rope' }), 'handle'), 'rope');
  assert.equal(markerValue(schemeSvg(sc, eq, 'eq-26-a', {}), 'handle'), '');
  const p = pickerArt(sc, eq.adjustments.find((a) => a.id === 'handle'), 'rope');
  assert.ok(p.includes('Канат'));
  assert.ok(p.includes('data-handle="rope"'));
  assert.match(p, /data-pick="rope"[^>]*class="[^"]*is-on/);
});

test('6 малюнків ручок: різні, кожен SVG; манжети немає', () => {
  assert.equal(HANDLES.length, 6);
  const icons = HANDLES.map((x) => handleIcon(x.id));
  for (const s of icons) assert.match(s, /^<svg[\s>][\s\S]*<\/svg>$/);
  assert.equal(new Set(icons).size, 6);
  assert.equal(handleIcon('cuff'), '');
});

test('значення клієнта: лише його + цієї вправи, пізніше перемагає, видалені ігноруються', () => {
  const s = (o) => ({ equipmentId: 'eq-03', updatedAt: 1, by: 'trainer', ...o });
  const settings = [
    s({ id: 'c1|eq-03-a|seat', clientId: 'c1', exerciseId: 'eq-03-a', adjustmentId: 'seat', value: 2 }),
    s({ id: 'c1|eq-03-b|seat', clientId: 'c1', exerciseId: 'eq-03-b', adjustmentId: 'seat', value: 5 }),
    s({ id: 'c2|eq-03-a|seat', clientId: 'c2', exerciseId: 'eq-03-a', adjustmentId: 'seat', value: 1 }),
    s({ id: 'c1|eq-03-a|handles-pos', clientId: 'c1', exerciseId: 'eq-03-a', adjustmentId: 'handles-pos', value: 3, deleted: true }),
  ];
  assert.deepEqual(valuesFor(settings, 'c1', 'eq-03-a'), { seat: 2 });
  assert.deepEqual(valuesFor(settings, 'c1', 'eq-03-b'), { seat: 5 });
});

test('makeSetting: id клієнт|вправа|регулювання, by = роль', () => {
  const st = makeSetting({ clientId: 'c1', equipmentId: 'eq-21', exerciseId: 'eq-21-a', adjustmentId: 'grip', value: 'green', by: 'client' });
  assert.equal(st.id, 'c1|eq-21-a|grip');
  assert.equal(st.value, 'green');
  assert.equal(st.by, 'client');
  assert.equal(st.equipmentId, 'eq-21');
  assert.equal(typeof st.updatedAt, 'number');
});

test('пояснення позицій: перша й остання підписані', () => {
  const seat = byId['eq-03'].adjustments.find((a) => a.id === 'seat');
  assert.equal(positionHint(seat, 1, SCHEMES.butterfly.HINTS), '1 — найнижче');
  assert.equal(positionHint(seat, 5, SCHEMES.butterfly.HINTS), '5 — найвище');
  assert.equal(positionHint(seat, 3, SCHEMES.butterfly.HINTS), '3');
});

test('редагування тренажера: назва, вправи, регулювання, варіанти — без мутації оригіналу', () => {
  const eq = byId['eq-01'];
  const r = renameEquipment(eq, '  Жим  блок ');
  assert.equal(r.name, 'Жим блок');
  assert.equal(r.siteName, 'Жим у блоці');
  assert.equal(eq.name, 'Жим у блоці');

  const withEx = addExercise(eq, 'Жим однією');
  assert.equal(withEx.exercises.length, 2);
  const newEx = withEx.exercises[1];
  assert.equal(renameExercise(withEx, newEx.id, 'Жим лівою').exercises[1].name, 'Жим лівою');
  assert.equal(removeExercise(withEx, newEx.id).exercises.filter((x) => !x.deleted).length, 1);
  assert.throws(() => removeExercise(eq, eq.exercises[0].id), /останню вправу/);

  const pos = addAdjustment(eq, { label: 'Валик', kind: 'positions', count: 7 });
  const valik = pos.adjustments.at(-1);
  assert.equal(valik.kind, 'positions');
  assert.equal(valik.count, 7);
  const opt = addAdjustment(eq, { label: 'Спинка', kind: 'options', options: parseOptions('Пряма\nНахил, \n') });
  assert.deepEqual(opt.adjustments.at(-1).options.map((o) => o.label), ['Пряма', 'Нахил']);
  const handle = addAdjustment(eq, { kind: 'handle' });
  assert.equal(handle.adjustments.at(-1).id, 'handle');
  assert.equal(handle.adjustments.at(-1).options.length, 6);
  assert.throws(() => addAdjustment(handle, { kind: 'handle' }), /вже є/);
  assert.equal(renameAdjustment(pos, valik.id, 'Валик ніг').adjustments.at(-1).label, 'Валик ніг');
  assert.equal(removeAdjustment(pos, valik.id).adjustments.at(-1).deleted, true);

  const seat = setPositionCount(byId['eq-03'], 'seat', 8).adjustments.find((a) => a.id === 'seat');
  assert.equal(seat.count, 8);
  assert.equal(seat.approx, false, 'уточнена кількість знімає ⚠');
});

test('новий тренажер: свій, без схеми, з першою вправою', () => {
  const eq = addEquipment({ name: 'Смітт', group: 'legs', weightMode: 'single', exerciseName: '' });
  assert.equal(eq.name, 'Смітт');
  assert.equal(eq.custom, true);
  assert.equal(eq.schemeId, null);
  assert.equal(eq.siteName, null);
  assert.deepEqual(eq.exercises.map((x) => x.name), ['Смітт']);
  assert.ok(eq.id && eq.exercises[0].id);
  assert.throws(() => addEquipment({ name: ' ', group: 'legs', weightMode: 'single' }), /назву/);
});

// --- новий контракт модуля схеми: art + MARKERS + PICKERS (spec «Правки, друга черга» Q1, Q4) ---
import { schemeSvg, schemeMarkers, equipmentIcon, pickerArt, adjustmentRows, markerColor, positionLayout } from '../src/schemes/index.js';
import { isSchemeModule } from '../src/schemes/registry.js';

/** Тестовий модуль нового контракту: запам'ятовує, з чим його викликали. */
function testModule() {
  const calls = [];
  return {
    calls,
    id: 'test-art',
    HINTS: { seat: { first: 'найнижче', last: 'найвище' } },
    art: (opts) => {
      calls.push(opts);
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240"><g id="machine-${opts.mini ? 'mini' : 'full'}-${opts.exerciseId}"/></svg>`;
    },
    MARKERS: { seat: { x: 120, y: 150 }, grip: { x: 250, y: 80 } },
    PICKERS: {
      seat: (value, adj) => `<svg viewBox="0 0 100 100"><g data-pick="1"/><text>${adj.label}:${value ?? '-'}</text></svg>`,
    },
  };
}
const testEq = {
  id: 'eq-t', name: 'Тест', group: 'chest', weightMode: 'single', schemeId: 'test-art',
  exercises: [{ id: 'eq-t-a', name: 'Вправа' }],
  adjustments: [
    { id: 'seat', label: 'Сидіння', kind: 'positions', count: 5, approx: true },
    { id: 'grip', label: 'Хват', kind: 'options', options: [{ id: 'green', label: 'Верх', color: '#2e9d4f' }, { id: 'red', label: 'Вигин' }] },
    { id: 'mine', label: 'Своє тренера', kind: 'positions', count: 3 },
    { id: 'gone', label: 'Видалене', kind: 'positions', count: 3, deleted: true },
  ],
};
const markerOf = (svg, adjId) => new RegExp(`<g[^>]*data-marker="${adjId}"[^>]*>`).exec(svg)?.[0] || null;

test('новий контракт: малюнок art без бейджів і шкал, мітки на координатах MARKERS', () => {
  const mod = testModule();
  const svg = schemeSvg(mod, testEq, 'eq-t-a', {});
  assert.deepEqual(mod.calls, [{ exerciseId: 'eq-t-a', mini: false, values: {} }]);
  assert.match(svg, /^<svg[\s>][\s\S]*<\/svg>$/);
  assert.ok(svg.includes('id="machine-full-eq-t-a"'), 'малюнок тренажера на місці');
  assert.ok(!svg.includes('data-badge') && !svg.includes('data-pos='), 'без бейджів і шкал');
  assert.ok(markerOf(svg, 'seat') && markerOf(svg, 'grip'));
  assert.match(svg, /data-marker="seat"[\s\S]*?<circle[^>]*cx="120"[^>]*cy="150"/);
  assert.match(svg, /data-marker="grip"[\s\S]*?<circle[^>]*cx="250"[^>]*cy="80"/);
  assert.equal(markerOf(svg, 'mine'), null, 'регулювання без координат — лише в списку');
  assert.equal(markerOf(svg, 'gone'), null, 'видалене — без мітки');
  assert.ok(markerOf(svg, 'seat').includes('data-adj="seat"'), 'мітка — кнопка регулювання');
  // мітка — маленька: радіус від ширини viewBox (360 → 9)
  assert.match(svg, /data-marker="seat"[\s\S]*?<circle[^>]*class="sc-marker-dot"[^>]*r="9"/);
});

test('вибране значення підсвічує мітку; невибране — порожня мітка; без цифр на малюнку', () => {
  const mod = testModule();
  const svg = schemeSvg(mod, testEq, 'eq-t-a', { seat: 3 });
  assert.match(markerOf(svg, 'seat'), /class="[^"]*is-set/);
  assert.match(markerOf(svg, 'seat'), /data-value="3"/);
  assert.match(markerOf(svg, 'grip'), /class="[^"]*is-empty/);
  assert.match(markerOf(svg, 'grip'), /data-value=""/);
  assert.ok(!/<text[^>]*>3<\/text>/.test(svg), 'значення не пишеться цифрою на малюнку');
  const svg2 = schemeSvg(mod, testEq, 'eq-t-a', { grip: 'red', seat: 99 });
  assert.match(markerOf(svg2, 'grip'), /is-set/);
  assert.match(markerOf(svg2, 'seat'), /is-empty/, 'позиція поза 1…N — не вибрано');
});

test('MARKERS може залежати від вправи (функція exerciseId → координати)', () => {
  const mod = { ...testModule(), MARKERS: (exId) => (exId === 'eq-t-b' ? { seat: { x: 10, y: 20 } } : {}) };
  assert.equal(markerOf(schemeSvg(mod, testEq, 'eq-t-a', {}), 'seat'), null);
  assert.match(schemeSvg(mod, testEq, 'eq-t-b', {}), /data-marker="seat"[\s\S]*?cx="10"[^>]*cy="20"/);
});

// F6 (S1, G48): малюнок може стояти на вибраному значенні клієнта (каретка кросовера на своїй висоті).
test('art і MARKERS отримують вибрані значення клієнта (values) — лише дійсні; модулі, що їх не беруть, — як раніше', () => {
  const calls = [];
  const mod = {
    ...testModule(),
    art: (opts) => { calls.push(opts); return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240"><g/></svg>'; },
    MARKERS: (exId, values = {}) => ({ seat: { x: 100, y: values.seat ? 200 - values.seat * 10 : 150 } }),
  };
  const svg = schemeSvg(mod, testEq, 'eq-t-a', { seat: 3, grip: 'red', mine: 9, gone: 1, extra: 5 });
  assert.deepEqual(calls, [{ exerciseId: 'eq-t-a', mini: false, values: { seat: 3, grip: 'red' } }],
    'лише дійсні значення активних регулювань (9 поза 1…3, видалене й чуже — ні)');
  assert.match(svg, /data-marker="seat"[\s\S]*?<circle[^>]*cx="100"[^>]*cy="170"/, 'мітка — там, куди її ставить значення');
  assert.match(markerOf(svg, 'seat'), /is-set/);
  // без вибору — типове місце, мітка порожня, значення не показується
  const none = schemeSvg(mod, testEq, 'eq-t-a', {});
  assert.deepEqual(calls[1].values, {});
  assert.match(none, /data-marker="seat"[\s\S]*?<circle[^>]*cx="100"[^>]*cy="150"/);
  assert.match(markerOf(none, 'seat'), /is-empty/);
  assert.match(markerOf(none, 'seat'), /data-value=""/);
  assert.match(schemeSvg(mod, testEq, 'eq-t-a', { seat: 7 }), /data-marker="seat"[\s\S]*?cy="150"/, 'поза 1…5 — типове місце');
  assert.equal(schemeMarkers(mod, 'eq-t-a', { seat: 2 }).seat.y, 180);
  assert.equal(schemeMarkers(mod, 'eq-t-a').seat.y, 150, 'без values — як раніше');
  // старі модулі: MARKERS-об'єкт і MARKERS(exerciseId) про значення не знають — малюються як були
  const plain = schemeSvg(testModule(), testEq, 'eq-t-a', { seat: 3 });
  assert.ok(plain.includes('id="machine-full-eq-t-a"'));
  assert.match(plain, /data-marker="seat"[\s\S]*?<circle[^>]*cx="120"[^>]*cy="150"/);
  assert.match(markerOf(plain, 'seat'), /data-value="3"/);
  const byEx = { ...testModule(), MARKERS: (exId) => (exId === 'eq-t-b' ? { seat: { x: 10, y: 20 } } : {}) };
  assert.match(schemeSvg(byEx, testEq, 'eq-t-b', { seat: 4 }), /data-marker="seat"[\s\S]*?cx="10"[^>]*cy="20"/);
});

// F6 (S1): 23 кнопки висоти кросовера не тягнуться стовпчиком на два екрани.
test('кнопки позицій у вікні вибору: до 8 — стовпчиком N…1, як було; більше — сіткою по 5, угорі найвищі', () => {
  for (const n of [2, 5, 7, 8]) {
    const lay = positionLayout(n);
    assert.equal(lay.grid, false, `${n}: стовпчиком`);
    assert.deepEqual(lay.order, Array.from({ length: n }, (_, i) => n - i), `${n}: згори найвища`);
  }
  const lay = positionLayout(23);
  assert.equal(lay.grid, true);
  assert.equal(lay.cols, 5);
  // ряди згори вниз; у ряду — за зростанням; неповний ряд — унизу (1 — ліворуч унизу, 23 — праворуч угорі)
  assert.deepEqual(lay.order, [19, 20, 21, 22, 23, 14, 15, 16, 17, 18, 9, 10, 11, 12, 13, 4, 5, 6, 7, 8, 1, 2, 3]);
  for (const n of [9, 10, 12, 16, 40]) {
    const { grid, order } = positionLayout(n);
    assert.ok(grid, `${n}: сіткою`);
    assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1), `${n}: кожна позиція рівно раз`);
  }
  assert.deepEqual(positionLayout(10).order, [6, 7, 8, 9, 10, 1, 2, 3, 4, 5]);
  assert.deepEqual(positionLayout(0).order, []);
});

test('старий модуль (draw) малюється як раніше', () => {
  const eq = byId['eq-db-curl'];
  const svg = schemeSvg(SCHEMES['db-curl'], eq, 'eq-db-curl-a', {});
  assert.equal(svg, SCHEMES['db-curl'].draw({}, eq.adjustments.filter((a) => !a.deleted)));
});

test('список під малюнком: усі активні регулювання з поточним значенням, ⚠ біля приблизних, колір мітки', () => {
  const rows = adjustmentRows(testEq, { seat: 3, grip: 'green' }, testModule(), 'eq-t-a');
  assert.deepEqual(rows.map((r) => [r.id, r.label, r.value, r.set, r.approx]), [
    ['seat', 'Сидіння', '3', true, true],
    ['grip', 'Хват', 'Верх', true, false],
    ['mine', 'Своє тренера', 'не вибрано', false, false],
  ]);
  const outside = adjustmentRows(testEq, { seat: 31 }, testModule(), 'eq-t-a')[0];
  assert.equal(outside.value, '31 · поза шкалою');
  assert.equal(outside.set, false);
  assert.equal(rows[0].marker, markerColor(0));
  assert.equal(rows[1].marker, markerColor(1));
  assert.equal(rows[2].marker, null, 'без мітки на малюнку — без кольору');
  assert.notEqual(markerColor(0), markerColor(1));
  // колір у списку = колір мітки на малюнку
  const svg = schemeSvg(testModule(), testEq, 'eq-t-a', {});
  assert.ok(markerOf(svg, 'grip').includes(`--mk:${markerColor(1)}`) || svg.includes(`stroke="${markerColor(1)}"`));
});

test('PICKERS: наочність у вікні вибору отримує поточне значення; без PICKERS — порожньо', () => {
  const mod = testModule();
  const seat = testEq.adjustments[0];
  assert.match(pickerArt(mod, seat, 4), /Сидіння:4/);
  assert.match(pickerArt(mod, seat, undefined), /Сидіння:-/);
  assert.equal(pickerArt(mod, testEq.adjustments[1], 'red'), '');
  assert.equal(pickerArt(SCHEMES['db-curl'], seat, 1), '', 'старі модулі PICKERS не мають');
});

test('значок у меню: силует art({mini:true}), власні рендери гантелей, нейтральний без схеми', () => {
  const mod = testModule();
  const icon = equipmentIcon(testEq, mod);
  assert.deepEqual(mod.calls, [{ exerciseId: 'eq-t-a', mini: true }]);
  assert.ok(icon.includes('id="machine-mini-eq-t-a"'));
  assert.ok(!icon.includes('data-marker'), 'у значку без міток');
  const db = seedEquipment().filter((e) => e.group === 'dumbbells');
  assert.equal(db.length, 13);
  for (const eq of db) {
    const icon = equipmentIcon(eq);
    const src = 'images/schemes/' + eq.schemeId + '.webp';
    assert.ok(icon.includes(src) && schemeFor(eq).draw().includes(src));
    assert.ok(!icon.includes('data-marker'));
  }
  const dumbbell = equipmentIcon({ ...db[0], schemeId: null });
  assert.ok(dumbbell.includes('data-icon="dumbbell"'));
  const neutral = equipmentIcon({ ...byId['eq-01'], schemeId: null });
  assert.ok(neutral.includes('data-icon="machine"'));
  assert.notEqual(neutral, dumbbell);
  assert.equal(equipmentIcon(byId['eq-03'], { draw: () => '' }), neutral, 'старий модуль без art — нейтральний значок');
  // зламаний art не валить меню
  assert.equal(equipmentIcon(testEq, { id: 'x', art: () => { throw new Error('x'); } }), neutral);
  // для списку «Сьогодні» / «Календар» можна передати конкретну вправу тренажера
  assert.ok(equipmentIcon(byId['eq-03'], undefined, 'eq-03-b').includes('butterfly-b.webp'));
  assert.ok(equipmentIcon(byId['eq-cardio'], undefined, 'eq-cardio-b').includes('cardio-bike.webp'));
});

// P3 (G46): у меню «Штанга» — значок штанги, як гантеля в «Гантелях»; і для своєї вправи тренера в цій групі.
test('значок у меню: штанга для групи «Штанга», окремий від гантелі й нейтрального', () => {
  const own = { id: 'eq-x', name: 'Тяга Пендлея', group: 'barbell', weightMode: 'single', schemeId: null, exercises: [{ id: 'eq-x-a', name: 'Тяга Пендлея' }], adjustments: [] };
  const icon = equipmentIcon(own);
  assert.match(icon, /^<svg[\s>][\s\S]*<\/svg>$/);
  assert.ok(icon.includes('data-icon="barbell"'));
  assert.match(equipmentIcon({ ...own, id: 'eq-bb-bench', schemeId: 'bb-bench' }), /bb-bench\.webp/);
  const dumbbell = equipmentIcon(seedEquipment().find((e) => e.group === 'dumbbells'));
  assert.notEqual(icon, dumbbell);
  assert.notEqual(icon, equipmentIcon({ ...byId['eq-01'], schemeId: null }));
});

test('реєстр приймає модулі обох контрактів', () => {
  assert.equal(isSchemeModule(testModule()), true);
  assert.equal(isSchemeModule(SCHEMES.butterfly), true);
  assert.equal(isSchemeModule({ id: 'x' }), false);
  assert.equal(isSchemeModule({ art: () => '' }), false);
});

// F2 (R12, історії 30–31): на кардіо під схемою не пишемо «лише вага».
import { noAdjustmentsText } from '../src/schemes/index.js';

test('підпис без регулювань відповідає полям кардіо, вправ із власною вагою та тренажерів', () => {
  const cardio = byId['eq-cardio'];
  assert.equal(cardio.weightMode, 'cardio');
  assert.equal(noAdjustmentsText(cardio), 'Регулювань немає');
  assert.ok(!noAdjustmentsText(cardio).includes('лише вага'));
  assert.equal(noAdjustmentsText({ ...byId['eq-01'], adjustments: [] }), 'Регулювань немає — лише вага');
  assert.match(noAdjustmentsText(byId['eq-crunch-mat'], 'eq-crunch-mat-a'), /кількість повторень/);
  assert.match(noAdjustmentsText(byId['eq-trx-curl'], 'eq-trx-curl-a'), /до чола.*кількість повторень/);
  for (const id of ['eq-crunch-decline', 'eq-hyperextension', 'eq-dips']) {
    assert.match(noAdjustmentsText(byId[id], id + '-a'), /за бажанням додаткову вагу/);
  }
});
