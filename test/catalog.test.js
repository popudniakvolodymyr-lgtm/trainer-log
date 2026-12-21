import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HANDLES, HANDLE_ADJUSTMENT, CATALOG_VERSION, seedEquipment, menuEquipment, isOffMenu, matchesSearch,
} from '../src/core/catalog.js';
import { GROUPS, WEIGHT_MODES, weightStep, exerciseWeightMode } from '../src/core/model.js';

// Очікування — з gym/equipment.md, gym/adjustments.md і spec.md «Правки» П1–П9 (не з коду під тестом).
const SITE = {
  1: ['Жим у блоці', 'chest'],
  2: ['Жим у тренажері', 'chest'],
  3: ['Зведення рук у тренажері', 'chest'],
  4: ['Жим ногами лежачи', 'legs'],
  5: ['Жим ногами сидячи', 'legs'],
  6: ['Зведення ніг у тренажері', 'legs'],
  7: ['Згинання ніг лежачи на тренажері', 'legs'],
  8: ['Присідання в тренажері «Гак-машина»', 'legs'],
  9: ['Розведення ніг у тренажері', 'legs'],
  10: ['Розгинання ніг у тренажері', 'legs'],
  12: ['Відведення рук у тренажері сидячи', 'shoulders'],
  13: ['Жим у блоці', 'shoulders'],
  14: ['Жим у тренажері сидячи', 'shoulders'],
  15: ['Ротація на прес', 'abs'],
  17: ['Віджимання в гравітроні', 'arms'],
  18: ['Жим на трицепс', 'arms'],
  19: ['Згинання рук у блоці', 'arms'],
  20: ['Підтягування в гравітроні', 'arms'],
  21: ['Вертикальна тяга в силовому тренажері', 'back'],
  22: ['Горизонтальна тяга у силовому тренажері', 'back'],
  23: ['Розгинання в блоці', 'back'],
  24: ['Тяга в блоці', 'back'],
  25: ['Тяга вертикального блоку', 'back'],
  26: ['Тяга горизонтального блоку', 'back'],
};
const DISCS = [14, 21, 22];
const DUMBBELLS = [
  'Біцепс стоячи', 'Біцепс сидячи на лаві', 'Молотки', 'Махи в сторони', 'Підйом перед собою',
  'Підйом гантелей зі зведенням',
  'Жим гантелей лежачи', 'Розведення гантелей лежачи', 'Жим гантелей сидячи', 'Тяга гантелі в нахилі',
  'Розгинання з-за голови', 'Випади з гантелями', 'Присідання з гантеллю',
];
const eqId = (no) => `eq-${String(no).padStart(2, '0')}`;
const byId = (list) => Object.fromEntries(list.map((e) => [e.id, e]));
const seed = () => byId(seedEquipment());
const adjOf = (no) => byId(seed()[eqId(no)].adjustments);

test('HANDLES — 6 ручок у заданому порядку', () => {
  assert.deepEqual(HANDLES.map((h) => [h.id, h.label]), [
    ['v-bar', 'V-подібна'],
    ['rope', 'Канат'],
    ['d-handle', 'Одинарна D-ручка'],
    ['short-bar', 'Коротка пряма'],
    ['long-bar', 'Довга пряма'],
    ['mag-narrow', 'MAG вузька'],
  ]);
});

test('HANDLE_ADJUSTMENT — регулювання «Ручка» з шістьма варіантами', () => {
  assert.equal(HANDLE_ADJUSTMENT.id, 'handle');
  assert.equal(HANDLE_ADJUSTMENT.kind, 'options');
  assert.equal(HANDLE_ADJUSTMENT.label, 'Ручка');
  assert.deepEqual(HANDLE_ADJUSTMENT.options.map((o) => o.id),
    ['v-bar', 'rope', 'd-handle', 'short-bar', 'long-bar', 'mag-narrow']);
});

test('CATALOG_VERSION — 11, кожен запис позначено версією', () => {
  assert.equal(CATALOG_VERSION, 11);
  for (const eq of seedEquipment()) assert.equal(eq.catalogVersion, CATALOG_VERSION, eq.id);
});

test('тренажери сайту без №11 і №16; турнік і кардіо на місці; старого «Гантелі» немає', () => {
  const m = seed();
  assert.equal(m['eq-11'], undefined);
  assert.equal(m['eq-16'], undefined, '№16 злито з №15');
  assert.equal(m['eq-dumbbells'], undefined, 'гантелі — окремими пунктами');
  for (const [no, [siteName, group]] of Object.entries(SITE)) {
    const eq = m[eqId(no)];
    assert.ok(eq, `немає ${eqId(no)}`);
    assert.equal(eq.siteName, siteName, `назва з сайту ${no}`);
    assert.equal(eq.siteNo, Number(no));
    assert.equal(eq.group, group, `група ${no}`);
    if (![3, 15].includes(Number(no))) assert.equal(eq.name, siteName);
  }
  assert.equal(m['eq-bar'].weightMode, 'bodyweight');
  assert.equal(m['eq-cardio'].weightMode, 'cardio');
  assert.deepEqual(m['eq-cardio'].exercises.map((x) => x.name), ['Бігова доріжка', 'Велотренажер', 'Еліпс']);
  assert.deepEqual(m['eq-cardio'].exercises.map((x) => x.id), ['eq-cardio-a', 'eq-cardio-b', 'eq-cardio-c']);
  assert.equal(m['eq-cardio'].schemeId, 'cardio', 'Q8: кардіо отримує схему');
  assert.deepEqual(m['eq-cardio'].adjustments, [], 'кардіо без регулювань');
});

test('id детерміновані й унікальні; виклики незалежні; поля моделі на місці', () => {
  const a = seedEquipment();
  assert.deepEqual(a, seedEquipment());
  const ids = a.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  const exIds = a.flatMap((e) => e.exercises.map((x) => x.id));
  assert.equal(new Set(exIds).size, exIds.length);
  a[0].name = 'змінено';
  a[0].adjustments.push({ id: 'x' });
  assert.notEqual(seedEquipment()[0].name, 'змінено');
  for (const eq of seedEquipment()) {
    assert.ok(eq.group in GROUPS, eq.id);
    assert.ok(eq.weightMode in WEIGHT_MODES, eq.id);
    assert.ok(eq.exercises.length >= 1, eq.id);
    assert.equal(eq.updatedAt, 0, eq.id);
    for (const ex of eq.exercises) assert.ok(ex.id.startsWith(`${eq.id}-`), ex.id);
  }
});

test('тип ваги: диски — №14, 21, 22 (руки), №2 — загальна вага в сумі з кроком 2,5 кг, №4, 8 — дві ноги / одна нога (W2); решта — блок', () => {
  const m = seed();
  for (const no of Object.keys(SITE).map(Number)) {
    const want = [4, 8].includes(no) ? 'legs' : DISCS.includes(no) ? 'perHand' : 'single';
    assert.equal(m[eqId(no)].weightMode, want, `№${no}`);
  }
  assert.equal(m['eq-02'].step, 2.5);
  assert.equal(weightStep(m['eq-02']), 2.5);
});

test('сховано №1, 13, 23, 5; рідкісні №19, 17, 20; решта — видимі', () => {
  const list = seedEquipment();
  const hidden = list.filter((e) => e.hidden).map((e) => e.siteNo).sort((x, y) => x - y);
  const rare = list.filter((e) => e.rare).map((e) => e.siteNo).sort((x, y) => x - y);
  assert.deepEqual(hidden, [1, 5, 13, 23]);
  assert.deepEqual(rare, [17, 19, 20]);
});

test('№15 «Прес» — один тренажер з двома вправами', () => {
  const eq = seed()['eq-15'];
  assert.equal(eq.name, 'Прес');
  assert.deepEqual(eq.exercises.map((x) => x.name), ['Ротація на прес', 'Скручування на прес']);
  assert.equal(eq.exercises[0].id, 'eq-15-a', 'стара вправа — той самий id');
});

test('№3 «Метелик» — без змін', () => {
  const eq = seed()['eq-03'];
  assert.equal(eq.name, 'Метелик');
  assert.equal(eq.schemeId, 'butterfly');
  assert.deepEqual(eq.exercises, [
    { id: 'eq-03-a', name: 'Зведення рук' },
    { id: 'eq-03-b', name: 'Відведення рук назад' },
  ]);
  assert.deepEqual(eq.adjustments.map((a) => [a.id, a.kind, a.count, a.approx]),
    [['handles-pos', 'positions', 5, true], ['seat', 'positions', 5, true]]);
});

test('№22 — сидіння 5 ⚠ і хват трьома кольорами (перенесено з №21)', () => {
  const a = adjOf(22);
  assert.deepEqual(Object.keys(a).sort(), ['grip', 'seat']);
  assert.equal(a.seat.kind, 'positions');
  assert.equal(a.seat.count, 5);
  assert.equal(a.seat.approx, true);
  assert.equal(a.grip.kind, 'options');
  assert.deepEqual(a.grip.options.map((o) => o.id), ['green', 'red', 'orange']);
  for (const o of a.grip.options) assert.match(o.color, /^#[0-9a-f]{6}$/i);
});

test('№21 і №14 — хват ручки-Г «Прямий» / «Під 90°» (W4), ті самі id варіантів', () => {
  for (const no of [21, 14]) {
    const grip = adjOf(no)['grip-pos'];
    assert.equal(grip.kind, 'options', `№${no}`);
    assert.equal(grip.label, 'Хват', `№${no}`);
    assert.deepEqual(grip.options.map((o) => [o.id, o.label]), [['pos-1', 'Прямий'], ['pos-2', 'Під 90°']], `№${no}`);
  }
});

test('№7 — «Важіль» 7 і «Валік» 6 позицій, точно, без ⚠ (W1, S2: фото дисків у залі)', () => {
  assert.deepEqual(seed()['eq-07'].adjustments, [
    { id: 'lever', label: 'Важіль', kind: 'positions', count: 7 },
    { id: 'roller', label: 'Валік', kind: 'positions', count: 6 },
  ]);
});

test('Турнік — схема pullup-bar і хват «Звичайний / Широкий / Обратний» (W6)', () => {
  const bar = seed()['eq-bar'];
  assert.equal(bar.schemeId, 'pullup-bar');
  assert.equal(bar.weightMode, 'bodyweight');
  assert.deepEqual(bar.exercises, [{ id: 'eq-bar-a', name: 'Підтягування' }]);
  assert.equal(bar.adjustments.length, 1);
  const grip = bar.adjustments[0];
  assert.equal(grip.id, 'grip');
  assert.equal(grip.kind, 'options');
  assert.deepEqual(grip.options.map((o) => [o.id, o.label]),
    [['normal', 'Звичайний'], ['wide', 'Широкий'], ['reverse', 'Обратний']]);
});

test('№21 — хват (2 варіанти) + притискний валік', () => {
  const a = Object.values(adjOf(21));
  assert.equal(a.length, 2);
  const grip = a.find((x) => x.kind === 'options');
  assert.equal(grip.options.length, 2);
  const roller = a.find((x) => x.kind === 'positions');
  assert.match(roller.label, /валік/i);
  assert.equal(roller.count, 5);
  assert.equal(roller.approx, true);
});

test('регулювання за списком П3/П6: №2, 25, 26, 12, 14, 7, 10', () => {
  const kinds = (no) => Object.values(adjOf(no)).map((a) => a.kind);
  assert.deepEqual(Object.values(adjOf(2)).map((a) => [a.label, a.count, a.approx]), [['Висота сидіння', 5, true]]);
  assert.deepEqual(Object.keys(adjOf(26)), ['handle']);
  assert.deepEqual(adjOf(26).handle.options, HANDLE_ADJUSTMENT.options);
  assert.equal(adjOf(25).handle.kind, 'options');
  assert.deepEqual(kinds(25).sort(), ['options', 'positions']);
  assert.match(Object.values(adjOf(25)).find((a) => a.kind === 'positions').label, /валік/i);
  assert.deepEqual(Object.values(adjOf(12)).map((a) => a.label), ['Висота сидіння']);
  const a14 = Object.values(adjOf(14));
  assert.equal(a14.find((a) => a.kind === 'options').options.length, 2);
  assert.equal(a14.find((a) => a.kind === 'positions').label, 'Висота сидіння');
  assert.equal(a14.length, 2);
  assert.deepEqual(kinds(7), ['positions', 'positions']);
  assert.match(adjOf(7).roller.label, /валік/i);
  const a10 = Object.values(adjOf(10)).map((a) => a.label.toLowerCase());
  assert.equal(a10.length, 3);
  assert.ok(a10.some((l) => l.includes('валік')) && a10.some((l) => l.includes('нахил')) && a10.some((l) => l.includes('спинка')));
  // Уточнено в залі (spec «Правки, шоста черга» S1, S2) — точно, без ⚠; решта — 5 ⚠.
  const exact = { 'eq-crossover:height': 23, 'eq-07:lever': 7, 'eq-07:roller': 6 };
  for (const eq of seedEquipment()) {
    for (const a of eq.adjustments) {
      if (a.kind !== 'positions') continue;
      const key = `${eq.id}:${a.id}`;
      if (key in exact) {
        assert.equal(a.count, exact[key], key);
        assert.ok(!('approx' in a) && !a.unknown, `${key} — без ⚠`);
      } else {
        assert.equal(a.count, 5, key);
        assert.equal(a.approx, true, `${key} без ⚠`);
      }
    }
  }
});

test('решта тренажерів — без регулювань', () => {
  const withAdj = [2, 3, 7, 10, 12, 14, 21, 22, 25, 26];
  const other = ['eq-bar', 'eq-crossover', 'eq-bb-bench', 'eq-bb-incline', 'eq-bb-deadlift',
    'eq-smith-bench', 'eq-smith-incline'];
  for (const eq of seedEquipment()) {
    if (withAdj.includes(eq.siteNo) || other.includes(eq.id)) continue;
    assert.deepEqual(eq.adjustments, [], eq.id);
  }
});

test('кожен тренажер залу і кожна вправа з гантелями має свій schemeId', () => {
  const list = seedEquipment().filter((e) => e.siteNo || e.group === 'dumbbells');
  const ids = list.map((e) => e.schemeId);
  for (const e of list) assert.equal(typeof e.schemeId, 'string', e.id);
  assert.equal(new Set(ids).size, ids.length, 'schemeId не повторюються');
  const m = seed();
  assert.equal(m['eq-03'].schemeId, 'butterfly');
  assert.equal(m['eq-26'].schemeId, 'low-row');
  assert.notEqual(m['eq-21'].schemeId, m['eq-22'].schemeId);
});

test('«Гантелі» — 13 окремих пунктів, вага на кожну руку, без регулювань', () => {
  const db = seedEquipment().filter((e) => e.group === 'dumbbells');
  assert.deepEqual(db.map((e) => e.name), DUMBBELLS);
  for (const e of db) {
    assert.equal(e.weightMode, 'perHand', e.id);
    assert.deepEqual(e.exercises.map((x) => x.name), [e.name]);
    assert.deepEqual(e.adjustments, []);
  }
});

// --- меню картки клієнта --------------------------------------------------------

const ses = (equipmentId, extra = {}) => ({ id: `s-${equipmentId}`, clientId: 'c1', equipmentId, exerciseId: `${equipmentId}-a`, ...extra });

test('menuEquipment: сховані й прибрані — не в меню; рідкісні — в кінці групи, сірим', () => {
  const list = [
    { id: 'eq-17', group: 'arms', rare: true },
    { id: 'eq-18', group: 'arms' },
    { id: 'eq-19', group: 'arms', rare: true },
    { id: 'eq-01', group: 'chest', hidden: true },
    { id: 'eq-16', group: 'abs', retired: true },
    { id: 'eq-x', group: 'abs', deleted: true },
  ];
  const r = menuEquipment(list, []);
  assert.deepEqual(r.map((x) => [x.equipment.id, x.muted]), [['eq-18', false], ['eq-17', true], ['eq-19', true]]);
});

test('menuEquipment: тренажер з записами клієнта не зникає (сірим у кінці групи)', () => {
  const list = [
    { id: 'eq-16', group: 'abs', retired: true },
    { id: 'eq-15', group: 'abs' },
    { id: 'eq-01', group: 'chest', hidden: true },
    { id: 'eq-02', group: 'chest' },
  ];
  const r = menuEquipment(list, [ses('eq-16'), ses('eq-01'), ses('eq-02', { deleted: true })]);
  assert.deepEqual(r.map((x) => [x.equipment.id, x.muted]),
    [['eq-02', false], ['eq-01', true], ['eq-15', false], ['eq-16', true]], 'групи в порядку меню');
  // видалений запис не тримає тренажер у меню
  const r2 = menuEquipment(list, [ses('eq-01', { deleted: true })]);
  assert.ok(!r2.some((x) => x.equipment.id === 'eq-01'));
});

test('menuEquipment: у групі — порядок каталогу, а не id з бази', () => {
  const db = seedEquipment().filter((e) => e.group === 'dumbbells');
  const sorted = [...db].sort((a, b) => a.id.localeCompare(b.id));
  const r = menuEquipment(sorted, []);
  assert.deepEqual(r.map((x) => x.equipment.name), DUMBBELLS);
});

test('прибраний з каталогу: окрема позначка, «показати» тренера (hidden:false) повертає в меню', () => {
  const retired = { id: 'eq-16', group: 'abs', retired: true };
  assert.equal(isOffMenu(retired), true);
  assert.equal(isOffMenu({ ...retired, hidden: false }), false);
  assert.equal(isOffMenu({ ...retired, hidden: true }), true);
  assert.equal(isOffMenu({ id: 'eq-02', group: 'chest' }), false);
  assert.equal(isOffMenu({ id: 'eq-01', group: 'chest', hidden: true }), true);
  const r = menuEquipment([{ ...retired, hidden: false }], []);
  assert.deepEqual(r.map((x) => [x.equipment.id, x.muted]), [['eq-16', false]]);
});

// --- п'ята черга: «Штанга» і «Кросовер» (spec «Правки, п'ята черга» P3, P4; id — interfaces.md) ----

// [slug, назва] — порядок і назви з spec P3; «Тяга штанги до підборіддя» додана автором пізніше (версія 9).
const BARBELL = [
  ['bench', 'Жим штанги лежачи'], ['incline', 'Жим штанги на похилій лаві'], ['deadlift', 'Станова тяга'],
  ['romanian', 'Румунська тяга'], ['squat', 'Присідання зі штангою'], ['row', 'Тяга штанги в нахилі'],
  ['upright-row', 'Тяга штанги до підборіддя'], ['ohp', 'Жим штанги стоячи'], ['curl', 'Біцепс зі штангою'], ['skull', 'Французький жим лежачи'],
  ['hip-thrust', 'Ягідний міст зі штангою'],
];

test('«Штанга» — 11 окремих пунктів, одна вага з кроком 2,5 кг, id і схеми за interfaces', () => {
  const bb = seedEquipment().filter((e) => e.group === 'barbell');
  assert.deepEqual(bb.map((e) => [e.id, e.name, e.schemeId]),
    BARBELL.map(([slug, name]) => [`eq-bb-${slug}`, name, `bb-${slug}`]));
  for (const e of bb) {
    assert.equal(e.weightMode, 'single', e.id);
    assert.equal(e.step, 2.5, e.id);
    assert.equal(weightStep(e), 2.5, e.id);
    assert.deepEqual(e.exercises, [{ id: `${e.id}-a`, name: e.name }], e.id);
    assert.equal(e.siteNo, null);
    assert.equal(e.hidden, undefined);
  }
});

test('«Штанга»: хват на жимах лежачи і на похилій, стійка на становій, решта — без регулювань', () => {
  const m = seed();
  const grip = [['narrow', 'Вузький'], ['normal', 'Звичайний'], ['wide', 'Широкий']];
  for (const id of ['eq-bb-bench', 'eq-bb-incline']) {
    assert.equal(m[id].adjustments.length, 1, id);
    const a = m[id].adjustments[0];
    assert.deepEqual([a.id, a.label, a.kind], ['grip', 'Хват', 'options'], id);
    assert.deepEqual(a.options.map((o) => [o.id, o.label]), grip, id);
  }
  const stance = m['eq-bb-deadlift'].adjustments;
  assert.equal(stance.length, 1);
  assert.deepEqual([stance[0].id, stance[0].label, stance[0].kind], ['stance', 'Стійка', 'options']);
  assert.deepEqual(stance[0].options.map((o) => [o.id, o.label]), [['classic', 'Класична'], ['sumo', 'Сумо']]);
  for (const [slug] of BARBELL.filter(([s]) => !['bench', 'incline', 'deadlift'].includes(s))) {
    assert.deepEqual(m[`eq-bb-${slug}`].adjustments, [], slug);
  }
});

test('«Кросовер» — у «Груди», 6 вправ з власним типом ваги, крок 5 кг, висота блока 23 і ручка', () => {
  const eq = seed()['eq-crossover'];
  assert.ok(eq);
  assert.equal(eq.name, 'Кросовер');
  assert.equal(eq.group, 'chest');
  assert.equal(eq.schemeId, 'crossover');
  assert.equal(eq.step, 5);
  assert.equal(weightStep(eq), 5);
  assert.deepEqual(eq.exercises.map((x) => [x.id, x.name, exerciseWeightMode(eq, x.id)]), [
    ['eq-crossover-a', 'Зведення рук у кросовері', 'perHand'],
    ['eq-crossover-b', 'Зведення рук знизу вгору', 'perHand'],
    ['eq-crossover-c', 'Тяга каната до обличчя', 'single'],
    ['eq-crossover-d', 'Розгинання на трицепс', 'single'],
    ['eq-crossover-e', 'Згинання на біцепс', 'single'],
    ['eq-crossover-f', 'Тяга одною рукою', 'perHand'],
  ]);
  // S1: 23 позиції за фото стійки, точно (без ⚠); 1 — найнижча.
  assert.deepEqual(eq.adjustments[0], { id: 'height', label: 'Висота блока', kind: 'positions', count: 23 });
  assert.equal(eq.adjustments.length, 2);
  assert.deepEqual({ ...eq.adjustments[1], options: [...eq.adjustments[1].options] },
    { ...HANDLE_ADJUSTMENT, options: [...HANDLE_ADJUSTMENT.options] }, 'ручки — той самий набір, що на блокових тягах');
});

test('меню: «Штанга» одразу після «Гантелі», у порядку каталогу; «Кросовер» — у «Груди»', () => {
  const r = menuEquipment(seedEquipment(), []).map((x) => x.equipment);
  const groups = [...new Set(r.map((e) => e.group))];
  assert.equal(groups[groups.indexOf('dumbbells') + 1], 'barbell');
  assert.deepEqual(r.filter((e) => e.group === 'barbell').map((e) => e.name), BARBELL.map(([, n]) => n));
  assert.ok(r.filter((e) => e.group === 'chest').some((e) => e.id === 'eq-crossover'));
});

test('пошук: «штанг» знаходить усі 11 пунктів «Штанги» (і станову), «крос» — кросовер', () => {
  const all = seedEquipment();
  const find = (q) => all.filter((e) => matchesSearch(e, q)).map((e) => e.id);
  const bb = BARBELL.map(([slug]) => `eq-bb-${slug}`);
  for (const id of bb) assert.ok(find('штанг').includes(id), id);
  assert.ok(find('Штанг').includes('eq-bb-deadlift'), 'регістр не важить');
  assert.deepEqual(find('крос'), ['eq-crossover']);
  assert.ok(find('станов').includes('eq-bb-deadlift'));
  assert.ok(find('Гантелі').includes('eq-db-curl'), 'за назвою групи — як раніше');
  assert.ok(find('  метелик ').includes('eq-03'));
  assert.equal(find('').length, all.length, 'порожній запит — усе');
  assert.deepEqual(find('ракета'), []);
});

test('«Підйом на носки сидячи (ікри)» — у «Ноги», одна вага з кроком 2,5 кг, схема seated-calf, шукається за «ікр»', () => {
  const eq = seed()['eq-calf-seated'];
  assert.ok(eq);
  assert.equal(eq.group, 'legs');
  assert.equal(eq.weightMode, 'single');
  assert.equal(eq.step, 2.5);
  assert.equal(weightStep(eq), 2.5);
  assert.equal(eq.schemeId, 'seated-calf');
  assert.deepEqual(eq.adjustments, []);
  assert.deepEqual(eq.exercises, [{ id: 'eq-calf-seated-a', name: 'Підйом на носки сидячи' }]);
  assert.ok(matchesSearch(eq, 'ікр'));
  assert.ok(matchesSearch(eq, 'носк'));
});
