// Оновлення каталогу на вже встановлених телефонах (spec «Правки» П9).
// Старі записи — літерально так, як їх засівала версія 1 каталогу (src/core/catalog.js до правок).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedEquipment, upgradeEquipment, CATALOG_VERSION } from '../src/core/catalog.js';
import { mergeEntities } from '../src/core/sync.js';

const HANDLE_V1 = {
  id: 'handle', label: 'Ручка', kind: 'options',
  options: [
    { id: 'v-bar', label: 'V-подібна' }, { id: 'rope', label: 'Канат' },
    { id: 'd-handle', label: 'Одинарна D-ручка' }, { id: 'short-bar', label: 'Коротка пряма' },
    { id: 'long-bar', label: 'Довга пряма' },
  ],
};
const site = (no, name, group, weightMode, more = {}) => {
  const id = `eq-${String(no).padStart(2, '0')}`;
  return {
    id, name, siteName: name, siteNo: no, group, weightMode,
    exercises: [{ id: `${id}-a`, name }], adjustments: [], schemeId: null, updatedAt: 0, ...more,
  };
};
const V1 = () => [
  site(1, 'Жим у блоці', 'chest', 'single'),
  {
    ...site(3, 'Зведення рук у тренажері', 'chest', 'single'),
    name: 'Метелик', schemeId: 'butterfly',
    exercises: [{ id: 'eq-03-a', name: 'Зведення рук' }, { id: 'eq-03-b', name: 'Відведення рук назад' }],
    adjustments: [
      { id: 'handles-pos', label: 'Позиція ручок', kind: 'positions', count: 5, approx: true },
      { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5, approx: true },
    ],
  },
  site(4, 'Жим ногами лежачи', 'legs', 'perHand'),
  site(13, 'Жим у блоці', 'shoulders', 'single'),
  site(15, 'Ротація на прес', 'abs', 'single'),
  site(16, 'Скручування на прес', 'abs', 'single'),
  site(18, 'Жим на трицепс', 'arms', 'single', { adjustments: [HANDLE_V1] }),
  site(21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand', {
    schemeId: 'lever-pulldown',
    adjustments: [
      { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5, approx: true, unknown: true },
      {
        id: 'grip', label: 'Хват', kind: 'options', options: [
          { id: 'green', label: 'Верх', color: '#2e9d4f' },
          { id: 'red', label: 'Вигин', color: '#d63b3b' },
          { id: 'orange', label: 'Низ', color: '#f08a1c' },
        ],
      },
    ],
  }),
  site(22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand'),
  site(26, 'Тяга горизонтального блоку', 'back', 'single', { schemeId: 'low-row', adjustments: [HANDLE_V1] }),
  {
    id: 'eq-dumbbells', name: 'Гантелі', siteName: null, siteNo: null, group: 'dumbbells', weightMode: 'perHand',
    exercises: [{ id: 'eq-dumbbells-a', name: 'Вправа з гантелями' }], adjustments: [], schemeId: null, updatedAt: 0,
  },
];

const SEED = Object.fromEntries(seedEquipment().map((e) => [e.id, e]));
const NONE = { sessions: [], settings: [] };
/** Стан після оновлення: старі записи + змінене функцією. */
function apply(list, data = NONE) {
  const changed = upgradeEquipment(list, data);
  const map = new Map(list.map((e) => [e.id, e]));
  for (const e of changed) map.set(e.id, e);
  return { changed, byId: Object.fromEntries(map) };
}
const replace = (list, id, patch) => list.map((e) => (e.id === id ? { ...e, ...patch } : e));
const setting = (equipmentId, exerciseId, adjustmentId, value) => ({
  id: `c1|${exerciseId}|${adjustmentId}`, clientId: 'c1', equipmentId, exerciseId, adjustmentId, value, updatedAt: 100,
});

test('незмінені тренером тренажери замінюються новою версією каталогу', () => {
  const { byId } = apply(V1());
  for (const id of ['eq-01', 'eq-03', 'eq-04', 'eq-13', 'eq-15', 'eq-18', 'eq-21', 'eq-22', 'eq-26']) {
    assert.deepEqual(byId[id], SEED[id], id);
  }
  assert.equal(byId['eq-01'].hidden, true);
  assert.deepEqual(byId['eq-15'].exercises.map((x) => x.name), ['Ротація на прес', 'Скручування на прес']);
});

test('нові тренажери каталогу (гантелі, решта №) доповнюються', () => {
  const { byId } = apply(V1());
  for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], id);
});

test('№16 і старі «Гантелі» не зникають з бази — позначені прибраними, вправи й id ті самі', () => {
  const { byId } = apply(V1());
  for (const id of ['eq-16', 'eq-dumbbells']) {
    const eq = byId[id];
    assert.ok(eq && !eq.deleted, id);
    assert.equal(eq.retired, true, id);
    assert.equal(eq.catalogVersion, CATALOG_VERSION);
    assert.equal(eq.exercises[0].id, `${id}-a`);
  }
});

test('зміни тренера зберігаються: назва, вправи, «сховати», «показати»; схема й рідкісність доповнюються', () => {
  let list = V1();
  list = replace(list, 'eq-01', { name: 'Жим (мій)', updatedAt: 500 });
  list = replace(list, 'eq-04', { hidden: true, exercises: [{ id: 'eq-04-a', name: 'Жим ногами' }], updatedAt: 600 });
  list = replace(list, 'eq-13', { hidden: false, updatedAt: 700 });
  list = replace(list, 'eq-15', { exercises: [{ id: 'eq-15-a', name: 'Ротація на прес' }, { id: 'eq-15-x', name: 'Своя' }], updatedAt: 800 });
  const { byId } = apply(list);
  assert.equal(byId['eq-01'].name, 'Жим (мій)');
  assert.equal(byId['eq-01'].hidden, true, 'тренер не чіпав «сховати» — бере каталог');
  assert.equal(byId['eq-01'].schemeId, SEED['eq-01'].schemeId);
  assert.equal(byId['eq-01'].updatedAt, 500, 'час правки тренера не міняється');
  assert.equal(byId['eq-04'].hidden, true);
  assert.deepEqual(byId['eq-04'].exercises, [{ id: 'eq-04-a', name: 'Жим ногами' }]);
  assert.equal(byId['eq-13'].hidden, false, 'тренер повернув у меню — не ховаємо');
  assert.deepEqual(byId['eq-15'].exercises.map((x) => x.id), ['eq-15-a', 'eq-15-b', 'eq-15-x']);
  assert.equal(byId['eq-15'].name, 'Прес');
});

test('регулювання тренера зберігаються; старе регулювання з налаштуваннями не зникає', () => {
  let list = V1();
  list = replace(list, 'eq-26', {
    adjustments: [HANDLE_V1, { id: 'adj-mine', label: 'Своє', kind: 'positions', count: 3 }], updatedAt: 900,
  });
  const data = {
    sessions: [],
    settings: [setting('eq-21', 'eq-21-a', 'grip', 'red'), setting('eq-18', 'eq-18-a', 'handle', 'rope')],
  };
  const { byId } = apply(list, data);
  assert.deepEqual(byId['eq-26'].adjustments.map((a) => a.id), ['handle', 'adj-mine']);
  const a21 = byId['eq-21'].adjustments.map((a) => a.id);
  for (const a of SEED['eq-21'].adjustments) assert.ok(a21.includes(a.id), a.id);
  assert.ok(a21.includes('grip'), 'хват клієнта на №21 не губиться');
  assert.ok(!a21.includes('seat'), 'сидіння без налаштувань — прибрано за каталогом');
  assert.deepEqual(byId['eq-18'].adjustments.map((a) => a.id), ['handle']);
  // без налаштувань — як у каталозі
  const clean = apply(V1()).byId;
  assert.deepEqual(clean['eq-18'].adjustments, []);
});

test('повторне оновлення нічого не змінює; «показати» тренера після оновлення не перекривається', () => {
  const first = apply(V1());
  const list = Object.values(first.byId);
  assert.deepEqual(upgradeEquipment(list, NONE), []);
  const shown = list.map((e) => (e.id === 'eq-01' ? { ...e, hidden: false, updatedAt: 1000 } : e));
  assert.deepEqual(upgradeEquipment(shown, NONE), []);
});

test('видалене не воскресає; записи й налаштування функція не чіпає', () => {
  const list = replace(V1(), 'eq-04', { deleted: true, updatedAt: 50 });
  const data = { sessions: [{ id: 's1', clientId: 'c1', equipmentId: 'eq-16', exerciseId: 'eq-16-a', sets: [] }], settings: [] };
  const before = JSON.stringify(data);
  const { changed } = apply(list, data);
  assert.ok(!changed.some((e) => e.id === 'eq-04'));
  assert.equal(JSON.stringify(data), before);
  assert.ok(changed.every((e) => Array.isArray(e.exercises)), 'повертає лише тренажери');
});

test('обмін зі старим телефоном: файл зі старим каталогом не відкочує оновлене і сам оновлюється', () => {
  const migrated = Object.values(apply(V1()).byId);
  // старий телефон шле незмінений каталог (updatedAt 0) — рівний час, лишається оновлене
  const r = mergeEntities(migrated, V1());
  assert.equal(r.changed.length, 0);
  // старий телефон тренера перейменував №21 (новіший запис без позначки версії) — береться й оновлюється
  const renamed = { ...V1().find((e) => e.id === 'eq-21'), name: 'Тяга (тренер)', updatedAt: 2000 };
  const merged = mergeEntities(migrated, [renamed]).merged;
  const after = apply(merged).byId['eq-21'];
  assert.equal(after.name, 'Тяга (тренер)');
  assert.equal(after.catalogVersion, CATALOG_VERSION);
  assert.deepEqual(after.adjustments, SEED['eq-21'].adjustments);
  // новий телефон шле оновлений каталог старому — для старого це просто записи з невідомими полями
  const old = mergeEntities(V1(), migrated);
  assert.ok(old.merged.some((e) => e.id === 'eq-db-curl' || e.group === 'dumbbells'));
});

test('змінені тренером №16 і старі «Гантелі» не позначаються прибраними', () => {
  let list = V1();
  list = replace(list, 'eq-16', { name: 'Скручування (моє)', updatedAt: 300 });
  list = replace(list, 'eq-dumbbells', { exercises: [{ id: 'eq-dumbbells-a', name: 'Вправа з гантелями' }, { id: 'eq-dumbbells-x', name: 'Своя' }], updatedAt: 310 });
  const { byId } = apply(list);
  for (const id of ['eq-16', 'eq-dumbbells']) {
    assert.ok(!byId[id].retired, `${id}: зміни тренера лишаються в меню`);
    assert.equal(byId[id].catalogVersion, CATALOG_VERSION);
    assert.equal(byId[id].updatedAt, list.find((e) => e.id === id).updatedAt);
  }
  assert.equal(byId['eq-16'].name, 'Скручування (моє)');
});

// --- версія 3: заморожена копія (як її засівала версія 3 каталогу; не з коду під тестом) ------
const pos5 = (id, label) => ({ id, label, kind: 'positions', count: 5, approx: true });
const SEAT3 = () => pos5('seat', 'Висота сидіння');
const GRIPPOS3 = (a, b) => ({
  id: 'grip-pos', label: 'Позиція ручки', kind: 'options', approx: true,
  options: [{ id: 'pos-1', label: a }, { id: 'pos-2', label: b }],
});
const GRIP3 = () => ({
  id: 'grip', label: 'Хват', kind: 'options', options: [
    { id: 'green', label: 'Верх', color: '#2e9d4f' },
    { id: 'red', label: 'Вигин', color: '#d63b3b' },
    { id: 'orange', label: 'Низ', color: '#f08a1c' },
  ],
});
const m3 = (no, name, group, weightMode, schemeId, more = {}) => {
  const id = `eq-${String(no).padStart(2, '0')}`;
  const { adjustments = [], exercises = [{ id: `${id}-a`, name }], display = name, hidden, rare } = more;
  return {
    id, name: display, siteName: name, siteNo: no, group, weightMode, exercises, adjustments, schemeId,
    ...(hidden ? { hidden: true } : {}), ...(rare ? { rare: true } : {}), catalogVersion: 3, updatedAt: 0,
  };
};
const x3 = (id, name, group, weightMode, exercises, schemeId) => ({
  id, name, siteName: null, siteNo: null, group, weightMode,
  exercises: exercises.map((n, i) => ({ id: `${id}-${'abc'[i]}`, name: n })), adjustments: [], schemeId,
  catalogVersion: 3, updatedAt: 0,
});
const DB3 = [['curl', 'Біцепс стоячи'], ['bench-curl', 'Біцепс сидячи на лаві'], ['hammer', 'Молотки'],
  ['lateral', 'Махи в сторони'], ['front', 'Підйом перед собою'], ['press', 'Жим гантелей лежачи'],
  ['fly', 'Розведення гантелей лежачи'], ['seated-press', 'Жим гантелей сидячи'], ['row', 'Тяга гантелі в нахилі'],
  ['overhead', 'Розгинання з-за голови'], ['lunge', 'Випади з гантелями'], ['squat', 'Присідання з гантеллю']];
const V3 = () => [
  m3(1, 'Жим у блоці', 'chest', 'single', 'cable-chest-press', { hidden: true }),
  m3(2, 'Жим у тренажері', 'chest', 'perHand', 'plate-chest-press', { adjustments: [SEAT3()] }),
  m3(3, 'Зведення рук у тренажері', 'chest', 'single', 'butterfly', {
    display: 'Метелик',
    exercises: [{ id: 'eq-03-a', name: 'Зведення рук' }, { id: 'eq-03-b', name: 'Відведення рук назад' }],
    adjustments: [pos5('handles-pos', 'Позиція ручок'), SEAT3()],
  }),
  m3(4, 'Жим ногами лежачи', 'legs', 'perHand', 'leg-press'),
  m3(5, 'Жим ногами сидячи', 'legs', 'single', 'seated-leg-press', { hidden: true }),
  m3(6, 'Зведення ніг у тренажері', 'legs', 'single', 'hip-adduction'),
  m3(7, 'Згинання ніг лежачи на тренажері', 'legs', 'single', 'leg-curl', { adjustments: [pos5('roller', 'Позиція валика')] }),
  m3(8, 'Присідання в тренажері «Гак-машина»', 'legs', 'perHand', 'hack-squat'),
  m3(9, 'Розведення ніг у тренажері', 'legs', 'single', 'hip-abduction'),
  m3(10, 'Розгинання ніг у тренажері', 'legs', 'single', 'leg-extension', {
    adjustments: [pos5('roller', 'Валік'), pos5('tilt', 'Нахил'), pos5('backrest', 'Спинка (вперед-назад)')],
  }),
  m3(12, 'Відведення рук у тренажері сидячи', 'shoulders', 'single', 'lateral-raise', { adjustments: [SEAT3()] }),
  m3(13, 'Жим у блоці', 'shoulders', 'single', 'cable-shoulder-press', { hidden: true }),
  m3(14, 'Жим у тренажері сидячи', 'shoulders', 'perHand', 'plate-shoulder-press', {
    adjustments: [GRIPPOS3('Позиція 1', 'Позиція 2'), SEAT3()],
  }),
  m3(15, 'Ротація на прес', 'abs', 'single', 'ab-station', {
    display: 'Прес',
    exercises: [{ id: 'eq-15-a', name: 'Ротація на прес' }, { id: 'eq-15-b', name: 'Скручування на прес' }],
  }),
  m3(17, 'Віджимання в гравітроні', 'arms', 'single', 'assisted-dip', { rare: true }),
  m3(18, 'Жим на трицепс', 'arms', 'single', 'triceps-press'),
  m3(19, 'Згинання рук у блоці', 'arms', 'single', 'cable-curl', { rare: true }),
  m3(20, 'Підтягування в гравітроні', 'arms', 'single', 'assisted-pullup', { rare: true }),
  m3(21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand', 'lever-pulldown', {
    adjustments: [GRIPPOS3('Ширше', 'Вужче'), pos5('roller', 'Притискний валік')],
  }),
  m3(22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand', 'lever-row', { adjustments: [SEAT3(), GRIP3()] }),
  m3(23, 'Розгинання в блоці', 'back', 'single', 'cable-extension', { hidden: true }),
  m3(24, 'Тяга в блоці', 'back', 'single', 'cable-pull'),
  m3(25, 'Тяга вертикального блоку', 'back', 'single', 'lat-pulldown', {
    adjustments: [HANDLE_V1, pos5('roller', 'Притискний валік')],
  }),
  m3(26, 'Тяга горизонтального блоку', 'back', 'single', 'low-row', { adjustments: [HANDLE_V1] }),
  ...DB3.map(([slug, name]) => x3(`eq-db-${slug}`, name, 'dumbbells', 'perHand', [name], `db-${slug}`)),
  x3('eq-bar', 'Турнік', 'bar', 'bodyweight', ['Підтягування'], null),
  x3('eq-cardio', 'Кардіо', 'cardio', 'cardio', ['Бігова доріжка', 'Велотренажер', 'Еліпс'], 'cardio'),
].map((e) => JSON.parse(JSON.stringify(e)));

// --- версія 2 → 4: кардіо отримує схему (spec «Правки, друга черга» Q8) ---------------------
// Запис v2 — як його засівала версія 2 каталогу: як версія 3, лише кардіо без схеми.
const V2 = () => V3().map((e) => (e.id === 'eq-cardio'
  ? { ...e, schemeId: null, catalogVersion: 2 }
  : { ...e, catalogVersion: 2 }));

test('v2 → v4: незмінене кардіо отримує schemeId «cardio», решта лише позначається версією', () => {
  const { byId } = apply(V2());
  assert.deepEqual(byId['eq-cardio'], SEED['eq-cardio']);
  assert.equal(byId['eq-cardio'].schemeId, 'cardio');
  for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], id);
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

test('v2 → v4: зміни тренера в кардіо і в інших тренажерах не губляться, записи на місці', () => {
  let list = V2();
  list = replace(list, 'eq-cardio', {
    name: 'Кардіо (моє)', updatedAt: 1200,
    exercises: [...SEED['eq-cardio'].exercises, { id: 'eq-cardio-x', name: 'Гребний' }],
  });
  list = replace(list, 'eq-03', { name: 'Метелик (мій)', hidden: true, updatedAt: 1300 });
  list = replace(list, 'eq-07', {
    adjustments: V2().find((e) => e.id === 'eq-07').adjustments.map((a) => ({ ...a, count: 9, approx: false })), updatedAt: 1400,
  });
  const data = {
    sessions: [{ id: 's1', clientId: 'c1', equipmentId: 'eq-cardio', exerciseId: 'eq-cardio-b', sets: [] }],
    settings: [],
  };
  const { byId } = apply(list, data);
  const c = byId['eq-cardio'];
  assert.equal(c.schemeId, 'cardio');
  assert.equal(c.name, 'Кардіо (моє)');
  assert.deepEqual(c.exercises.map((x) => x.id), ['eq-cardio-a', 'eq-cardio-b', 'eq-cardio-c', 'eq-cardio-x']);
  assert.equal(c.updatedAt, 1200);
  assert.equal(c.catalogVersion, CATALOG_VERSION);
  assert.equal(byId['eq-03'].name, 'Метелик (мій)');
  assert.equal(byId['eq-03'].hidden, true);
  const roller = byId['eq-07'].adjustments.find((a) => a.id === 'roller');
  assert.equal(roller.count, 9, 'кількість позицій тренера лишається');
  assert.equal(roller.approx, false);
});

test('v2 → v4: прибрані №16 і старі «Гантелі» з позначкою v2 лишаються прибраними й цілими', () => {
  const v1 = apply(V1()).byId;
  const retired = ['eq-16', 'eq-dumbbells'].map((id) => ({ ...v1[id], catalogVersion: 2 }));
  const { byId } = apply([...V2(), ...retired]);
  for (const id of ['eq-16', 'eq-dumbbells']) {
    assert.equal(byId[id].retired, true, id);
    assert.ok(!byId[id].deleted, id);
    assert.equal(byId[id].exercises[0].id, `${id}-a`);
  }
});

// --- версія 3 → 4: третя черга (W1, W2, W4, W6) ------------------------------------------------
const V3_BY = () => Object.fromEntries(V3().map((e) => [e.id, e]));

test('v3 → v4: незмінене тренером — точно як новий каталог; повторно — нічого', () => {
  const { byId } = apply(V3());
  for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], id);
  assert.equal(byId['eq-04'].weightMode, 'legs');
  assert.equal(byId['eq-08'].weightMode, 'legs');
  assert.deepEqual(byId['eq-07'].adjustments.map((a) => [a.id, a.label]), [['lever', 'Важіль'], ['roller', 'Валік']]);
  assert.equal(byId['eq-bar'].schemeId, 'pullup-bar');
  assert.deepEqual(byId['eq-bar'].adjustments[0].options.map((o) => o.id), ['normal', 'wide', 'reverse']);
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), []);
});

test('v3 → v4: ручки-Г — id варіантів pos-1/pos-2 ті самі, нові лише назви; налаштування клієнтів на місці', () => {
  const data = {
    sessions: [],
    settings: [setting('eq-21', 'eq-21-a', 'grip-pos', 'pos-2'), setting('eq-14', 'eq-14-a', 'grip-pos', 'pos-1'),
      setting('eq-07', 'eq-07-a', 'roller', 3)],
  };
  const before = JSON.stringify(data);
  const { byId } = apply(V3(), data);
  for (const id of ['eq-21', 'eq-14']) {
    const g = byId[id].adjustments.find((a) => a.id === 'grip-pos');
    assert.deepEqual(g.options.map((o) => [o.id, o.label]), [['pos-1', 'Прямий'], ['pos-2', 'Під 90°']], id);
  }
  assert.ok(byId['eq-07'].adjustments.some((a) => a.id === 'roller'), 'валік №7 з налаштуванням — той самий id');
  assert.equal(JSON.stringify(data), before, 'налаштування не змінено');
});

test('v3 → v4: перейменоване тренером лишається його, решта назв — нові', () => {
  const v3 = V3_BY();
  const g21 = v3['eq-21'].adjustments[0];
  const list = Object.values({
    ...v3,
    // тренер перейменував варіант pos-1 на №21
    'eq-21': { ...v3['eq-21'], updatedAt: 500,
      adjustments: [{ ...g21, options: [{ id: 'pos-1', label: 'Широко' }, g21.options[1]] }, v3['eq-21'].adjustments[1]] },
    // тренер перейменував саме регулювання на №14
    'eq-14': { ...v3['eq-14'], updatedAt: 510,
      adjustments: [{ ...v3['eq-14'].adjustments[0], label: 'Ручки (моє)' }, v3['eq-14'].adjustments[1]] },
    // тренер перейменував валік на №7
    'eq-07': { ...v3['eq-07'], updatedAt: 520, adjustments: [{ ...v3['eq-07'].adjustments[0], label: 'Мій валик' }] },
    // тренер перейменував жим ногами
    'eq-04': { ...v3['eq-04'], name: 'Жим 45°', updatedAt: 530 },
  });
  const { byId } = apply(list);
  const g = byId['eq-21'].adjustments.find((a) => a.id === 'grip-pos');
  assert.deepEqual(g.options.map((o) => [o.id, o.label]), [['pos-1', 'Широко'], ['pos-2', 'Під 90°']]);
  assert.equal(g.label, 'Хват');
  assert.equal(byId['eq-21'].updatedAt, 500);
  const g14 = byId['eq-14'].adjustments.find((a) => a.id === 'grip-pos');
  assert.equal(g14.label, 'Ручки (моє)');
  assert.deepEqual(g14.options.map((o) => o.label), ['Прямий', 'Під 90°']);
  assert.deepEqual(byId['eq-07'].adjustments.map((a) => [a.id, a.label]), [['lever', 'Важіль'], ['roller', 'Мій валик']]);
  assert.equal(byId['eq-04'].name, 'Жим 45°');
  assert.equal(byId['eq-04'].weightMode, 'legs', 'новий тип ваги — з каталогу');
  for (const e of Object.values(byId)) assert.equal(e.catalogVersion, CATALOG_VERSION, e.id);
});

test('v3 → v4: старі підходи Л/П на №4 і №8 функція не чіпає', () => {
  const data = {
    sessions: [
      { id: 's1', clientId: 'c1', equipmentId: 'eq-04', exerciseId: 'eq-04-a', date: '2026-10-15', sets: [{ reps: 10, left: 20, right: 20 }], updatedAt: 9 },
      { id: 's2', clientId: 'c1', equipmentId: 'eq-08', exerciseId: 'eq-08-a', date: '2026-10-16', sets: [{ reps: 8, left: 15, right: 17.5 }], updatedAt: 9 },
    ],
    settings: [],
  };
  const before = JSON.stringify(data);
  const { changed, byId } = apply(V3(), data);
  assert.equal(JSON.stringify(data), before);
  assert.ok(changed.every((e) => Array.isArray(e.exercises)), 'повертає лише тренажери');
  assert.deepEqual(byId['eq-04'].exercises, [{ id: 'eq-04-a', name: 'Жим ногами лежачи' }], 'та сама вправа — записи на місці');
  assert.deepEqual(byId['eq-08'].exercises, [{ id: 'eq-08-a', name: 'Присідання в тренажері «Гак-машина»' }]);
});

test('v1 → v4 і v2 → v4: одразу до нової версії', () => {
  const a = apply(V1()).byId;
  assert.equal(a['eq-04'].weightMode, 'legs');
  assert.deepEqual(a['eq-21'], SEED['eq-21']);
  const b = apply(V2()).byId;
  for (const id of Object.keys(SEED)) assert.deepEqual(b[id], SEED[id], id);
});

// --- версія 4 → 5: «Штанга» і «Кросовер» (spec «Правки, п'ята черга» P3, P4) ----------------------
// Запис v4 — як його засівала версія 4: версія 3 зі змінами третьої черги (W1, W2, W4, W6).
const LGRIP4 = () => ({
  id: 'grip-pos', label: 'Хват', kind: 'options',
  options: [{ id: 'pos-1', label: 'Прямий' }, { id: 'pos-2', label: 'Під 90°' }],
});
const V4 = () => V3().map((e) => {
  const out = { ...e, catalogVersion: 4 };
  if (e.id === 'eq-04' || e.id === 'eq-08') out.weightMode = 'legs';
  if (e.id === 'eq-07') out.adjustments = [pos5('lever', 'Важіль'), pos5('roller', 'Валік')];
  if (e.id === 'eq-14') out.adjustments = [LGRIP4(), SEAT3()];
  if (e.id === 'eq-21') out.adjustments = [LGRIP4(), pos5('roller', 'Притискний валік')];
  if (e.id === 'eq-bar') {
    out.schemeId = 'pullup-bar';
    out.adjustments = [{ id: 'grip', label: 'Хват', kind: 'options', options: [
      { id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }, { id: 'reverse', label: 'Обратний' }] }];
  }
  return out;
});
const NEW5 = ['eq-crossover', 'eq-bb-bench', 'eq-bb-incline', 'eq-bb-deadlift', 'eq-bb-romanian', 'eq-bb-squat',
  'eq-bb-row', 'eq-bb-ohp', 'eq-bb-curl', 'eq-bb-skull', 'eq-bb-hip-thrust'];

test('v4 → v5: телефон з v4 отримує «Штангу» і «Кросовер»; незмінене — точно як новий каталог', () => {
  const { changed, byId } = apply(V4());
  for (const id of NEW5) assert.deepEqual(byId[id], SEED[id], id);
  for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], id);
  assert.equal(changed.length, Object.keys(SEED).length, 'нові + позначка версії на решті');
  assert.equal(byId['eq-crossover'].group, 'chest');
  assert.equal(byId['eq-bb-deadlift'].adjustments[0].id, 'stance');
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

test('v4 → v5: змінене тренером, його власні тренажери і записи не зникають', () => {
  const v4 = Object.fromEntries(V4().map((e) => [e.id, e]));
  const own = {
    id: '3f2a9c1e-0000-4000-8000-000000000001', name: 'Смітт', siteName: null, siteNo: null, group: 'legs',
    weightMode: 'single', exercises: [{ id: 'own-a', name: 'Присідання в Сміті' }], adjustments: [], schemeId: null,
    custom: true, updatedAt: 3000,
  };
  const list = [
    ...Object.values({
      ...v4,
      // тренер перейменував ручку «Канат» на №26 і додав своє регулювання на №25
      'eq-26': { ...v4['eq-26'], updatedAt: 2100, adjustments: [{ ...v4['eq-26'].adjustments[0],
        options: v4['eq-26'].adjustments[0].options.map((o) => (o.id === 'rope' ? { ...o, label: 'Мотузка' } : o)) }] },
      'eq-25': { ...v4['eq-25'], updatedAt: 2200,
        adjustments: [...v4['eq-25'].adjustments, { id: 'adj-mine', label: 'Своє', kind: 'positions', count: 3 }] },
      // тренер сховав метелика і додав вправу
      'eq-03': { ...v4['eq-03'], hidden: true, updatedAt: 2300,
        exercises: [...v4['eq-03'].exercises, { id: 'eq-03-x', name: 'Своя' }] },
    }),
    own,
  ];
  const data = {
    sessions: [{ id: 's1', clientId: 'c1', equipmentId: 'eq-26', exerciseId: 'eq-26-a', date: '2026-10-20',
      sets: [{ reps: 10, weight: 40, adj: { handle: 'rope' }, feel: 4 }], updatedAt: 9 }],
    settings: [setting('eq-26', 'eq-26-a', 'handle', 'rope')],
  };
  const before = JSON.stringify(data);
  const { changed, byId } = apply(list, data);
  assert.equal(JSON.stringify(data), before, 'записи й налаштування функція не чіпає');
  assert.ok(!changed.some((e) => e.id === own.id), 'свій тренажер тренера не чіпається');
  assert.deepEqual(byId[own.id], own);
  const rope = byId['eq-26'].adjustments[0].options.find((o) => o.id === 'rope');
  assert.equal(rope.label, 'Мотузка');
  assert.equal(byId['eq-26'].updatedAt, 2100);
  assert.deepEqual(byId['eq-25'].adjustments.map((a) => a.id), ['handle', 'roller', 'adj-mine']);
  assert.equal(byId['eq-03'].hidden, true);
  assert.deepEqual(byId['eq-03'].exercises.map((x) => x.id), ['eq-03-a', 'eq-03-b', 'eq-03-x']);
  for (const id of NEW5) assert.ok(byId[id] && byId[id].catalogVersion === CATALOG_VERSION, `${id} додано і в телефон зі змінами тренера`);
  for (const id of NEW5) assert.deepEqual(byId[id], SEED[id], id);
  for (const e of Object.values(byId)) if (!e.custom) assert.equal(e.catalogVersion, CATALOG_VERSION, e.id);
});

test('v4 → v5: обмін з телефоном на v4 не відкочує нове й не губить «Штангу»', () => {
  const migrated = Object.values(apply(V4()).byId);
  // старий телефон шле незмінений каталог v4 (updatedAt 0) — рівний час, лишається оновлене
  assert.equal(mergeEntities(migrated, V4()).changed.length, 0);
  // новий телефон шле каталог старому: для нього «Штанга» і «Кросовер» — просто нові записи
  const old = mergeEntities(V4(), migrated);
  for (const id of NEW5) assert.ok(old.merged.some((e) => e.id === id), id);
});

// --- версія 5 → 6: 23 позиції кросовера, 6 і 7 на №7 (spec «Правки, шоста черга» S1, S2) ---------
// Запис v5 — як його засівала версія 5: версія 4 + «Кросовер» і «Штанга» (не з коду під тестом).
const CROSS_EX5 = [['Зведення рук у кросовері', 'perHand'], ['Зведення рук знизу вгору', 'perHand'],
  ['Тяга каната до обличчя', 'single'], ['Розгинання на трицепс', 'single'], ['Згинання на біцепс', 'single'],
  ['Тяга одною рукою', 'perHand']];
const GRIP5 = { id: 'grip', label: 'Хват', kind: 'options',
  options: [{ id: 'narrow', label: 'Вузький' }, { id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }] };
const STANCE5 = { id: 'stance', label: 'Стійка', kind: 'options',
  options: [{ id: 'classic', label: 'Класична' }, { id: 'sumo', label: 'Сумо' }] };
const BB5 = [['bench', 'Жим штанги лежачи', GRIP5], ['incline', 'Жим штанги на похилій лаві', GRIP5],
  ['deadlift', 'Станова тяга', STANCE5], ['romanian', 'Румунська тяга'], ['squat', 'Присідання зі штангою'],
  ['row', 'Тяга штанги в нахилі'], ['ohp', 'Жим штанги стоячи'], ['curl', 'Біцепс зі штангою'],
  ['skull', 'Французький жим лежачи'], ['hip-thrust', 'Ягідний міст зі штангою']];
const free5 = (id, name, group, weightMode, exercises, adjustments, schemeId, step) => ({
  id, name, siteName: null, siteNo: null, group, weightMode, exercises, adjustments, schemeId, step,
  catalogVersion: 5, updatedAt: 0,
});
const V5 = () => [
  ...V4().map((e) => ({ ...e, catalogVersion: 5 })),
  free5('eq-crossover', 'Кросовер', 'chest', 'single',
    CROSS_EX5.map(([name, weightMode], i) => ({ id: `eq-crossover-${'abcdef'[i]}`, name, weightMode })),
    [pos5('height', 'Висота блока'), HANDLE_V1], 'crossover', 5),
  ...BB5.map(([slug, name, adj]) => free5(`eq-bb-${slug}`, name, 'barbell', 'single',
    [{ id: `eq-bb-${slug}-a`, name }], adj ? [adj] : [], `bb-${slug}`, 2.5)),
].map((e) => JSON.parse(JSON.stringify(e)));
// Очікування — зі spec S1, S2: 1 — найнижча позиція, точно, без ⚠.
const HEIGHT6 = { id: 'height', label: 'Висота блока', kind: 'positions', count: 23 };
const LEG_CURL6 = [
  { id: 'lever', label: 'Важіль', kind: 'positions', count: 7 },
  { id: 'roller', label: 'Валік', kind: 'positions', count: 6 },
];

test('v5 → v6: незмінене тренером — точно як новий каталог (23 висоти, валік 6, важіль 7 без ⚠); повторно — нічого', () => {
  const { changed, byId } = apply(V5());
  assert.ok(CATALOG_VERSION >= 6);
  assert.deepEqual(byId['eq-crossover'].adjustments[0], HEIGHT6);
  assert.deepEqual(byId['eq-crossover'].adjustments[1], SEED['eq-crossover'].adjustments[1], 'ручка кросовера — з актуального каталогу');
  assert.deepEqual(byId['eq-07'].adjustments, LEG_CURL6);
  for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], id);
  assert.equal(changed.length, Object.keys(SEED).length, 'усі тренажери каталогу позначено новою версією');
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

test('v5 → v6: змінене тренером лишається, його власне — не чіпається; записи й налаштування на місці', () => {
  const v5 = Object.fromEntries(V5().map((e) => [e.id, e]));
  const [lever, roller] = v5['eq-07'].adjustments;
  const [height, handle] = v5['eq-crossover'].adjustments;
  const own = {
    id: '3f2a9c1e-0000-4000-8000-000000000002', name: 'Смітт', siteName: null, siteNo: null, group: 'legs',
    weightMode: 'single', exercises: [{ id: 'own-a', name: 'Присідання в Сміті' }],
    adjustments: [{ id: 'adj-own', label: 'Гриф', kind: 'positions', count: 5, approx: true }], schemeId: null,
    custom: true, updatedAt: 4000,
  };
  const list = [
    ...Object.values({
      ...v5,
      // тренер сам уточнив важіль (8, без ⚠) і перейменував валік на №7
      'eq-07': { ...v5['eq-07'], updatedAt: 3100,
        adjustments: [{ ...lever, count: 8, approx: false }, { ...roller, label: 'Мій валик' }] },
      // тренер перейменував кросовер, висоту блока і додав своє регулювання
      'eq-crossover': { ...v5['eq-crossover'], name: 'Кросовер (мій)', updatedAt: 3200,
        adjustments: [{ ...height, label: 'Висота' }, handle, { id: 'adj-mine', label: 'Лава', kind: 'positions', count: 3 }] },
    }),
    own,
  ];
  const data = {
    sessions: [
      { id: 's1', clientId: 'c1', equipmentId: 'eq-crossover', exerciseId: 'eq-crossover-a', date: '2026-10-25',
        sets: [{ reps: 12, left: 10, right: 10, adj: { handle: 'd-handle' }, feel: 3 }], updatedAt: 9 },
      { id: 's2', clientId: 'c1', equipmentId: 'eq-07', exerciseId: 'eq-07-a', date: '2026-10-26',
        sets: [{ reps: 10, weight: 35 }], updatedAt: 9 },
    ],
    settings: [setting('eq-crossover', 'eq-crossover-a', 'height', 5), setting('eq-07', 'eq-07-a', 'roller', 5),
      setting('eq-07', 'eq-07-a', 'lever', 2)],
  };
  const before = JSON.stringify(data);
  const { changed, byId } = apply(list, data);
  assert.equal(JSON.stringify(data), before, 'записи й налаштування функція не чіпає');
  assert.ok(!changed.some((e) => e.id === own.id), 'свій тренажер тренера не чіпається');
  assert.deepEqual(byId[own.id], own);

  const a7 = Object.fromEntries(byId['eq-07'].adjustments.map((a) => [a.id, a]));
  assert.deepEqual(Object.keys(a7), ['lever', 'roller']);
  assert.equal(a7.lever.count, 8, 'кількість, уточнена тренером, лишається');
  assert.equal(a7.lever.approx, false);
  assert.equal(a7.roller.label, 'Мій валик', 'назва тренера лишається');
  assert.equal(a7.roller.count, 6, 'кількість, якої тренер не чіпав, — з каталогу');
  assert.ok(!a7.roller.approx, 'позначка ⚠ знята каталогом');
  assert.equal(byId['eq-07'].updatedAt, 3100);

  const c = byId['eq-crossover'];
  assert.equal(c.name, 'Кросовер (мій)');
  assert.equal(c.updatedAt, 3200);
  assert.deepEqual(c.adjustments.map((a) => a.id), ['height', 'handle', 'adj-mine']);
  assert.deepEqual(c.adjustments[0], { ...HEIGHT6, label: 'Висота' });
  assert.deepEqual(c.exercises, SEED['eq-crossover'].exercises);

  // збережені значення 1…5 лишаються в межах нових позицій
  for (const s of data.settings) {
    const adj = byId[s.equipmentId].adjustments.find((a) => a.id === s.adjustmentId);
    assert.ok(adj && s.value >= 1 && s.value <= adj.count, s.id);
  }
  for (const e of Object.values(byId)) if (!e.custom) assert.equal(e.catalogVersion, CATALOG_VERSION, e.id);
  assert.deepEqual(upgradeEquipment(Object.values(byId), data), [], 'повторно — нічого');
});

test('v5 → v6: кількість, підтверджену тренером («5 точно» — approx:false, unknown:false), каталог не перекриває', () => {
  const v5 = Object.fromEntries(V5().map((e) => [e.id, e]));
  const [lever, roller] = v5['eq-07'].adjustments;
  const [height, handle] = v5['eq-crossover'].adjustments;
  // так записує «Кількість позицій» на екрані тренажера: count разом з approx:false, unknown:false
  const confirmed = (a) => ({ ...a, count: 5, approx: false, unknown: false });
  const list = Object.values({
    ...v5,
    'eq-07': { ...v5['eq-07'], updatedAt: 3300, adjustments: [confirmed(lever), roller] },
    'eq-crossover': { ...v5['eq-crossover'], updatedAt: 3400, adjustments: [confirmed(height), handle] },
  });
  const data = { sessions: [], settings: [setting('eq-07', 'eq-07-a', 'lever', 5)] };
  const { byId } = apply(list, data);
  const a7 = Object.fromEntries(byId['eq-07'].adjustments.map((a) => [a.id, a]));
  assert.deepEqual(a7.lever, { id: 'lever', label: 'Важіль', kind: 'positions', count: 5, approx: false, unknown: false });
  assert.deepEqual(a7.roller, LEG_CURL6[1], 'валік, якого тренер не чіпав, — з каталогу');
  assert.deepEqual(byId['eq-crossover'].adjustments[0],
    { id: 'height', label: 'Висота блока', kind: 'positions', count: 5, approx: false, unknown: false });
  assert.deepEqual(upgradeEquipment(Object.values(byId), data), [], 'повторно — нічого');
});

test('v5 → v6: обмін з телефоном на v5 не відкочує уточнені позиції', () => {
  const migrated = Object.values(apply(V5()).byId);
  const r = mergeEntities(migrated, V5());
  assert.equal(r.changed.length, 0, 'рівний час — лишається оновлене');
  const after = Object.fromEntries(r.merged.map((e) => [e.id, e]));
  assert.deepEqual(after['eq-crossover'].adjustments[0], HEIGHT6);
  assert.deepEqual(after['eq-07'].adjustments, LEG_CURL6);
  const old = mergeEntities(V5(), migrated);
  assert.ok(old.merged.some((e) => e.id === 'eq-crossover'));
});

test('v1…v4 → v6: старі телефони одразу доходять до нової версії', () => {
  for (const [name, list] of [['v2', V2()], ['v3', V3()], ['v4', V4()]]) {
    const { byId } = apply(list);
    assert.deepEqual(byId['eq-crossover'].adjustments[0], HEIGHT6, name);
    assert.deepEqual(byId['eq-07'].adjustments, LEG_CURL6, name);
    for (const id of Object.keys(SEED)) assert.deepEqual(byId[id], SEED[id], `${name} ${id}`);
    assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], `${name}: повторно — нічого`);
  }
  const v1 = apply(V1()).byId;
  assert.deepEqual(v1['eq-crossover'], SEED['eq-crossover']);
  assert.deepEqual(v1['eq-07'].adjustments, LEG_CURL6);
});

test('usedAdj: регулювання, використане в set.adj живої сесії, не прибирається каталогом навіть без settings', () => {
  const data = {
    sessions: [
      { id: 's1', clientId: 'c1', equipmentId: 'eq-18', exerciseId: 'eq-18-a', date: '2026-10-18',
        sets: [{ reps: 10, weight: 30, adj: { handle: 'rope' } }], updatedAt: 100 },
      { id: 's2', clientId: 'c1', equipmentId: 'eq-21', exerciseId: 'eq-21-a', date: '2026-10-18',
        sets: [{ reps: 10, left: 20, right: 20, adj: { grip: 'red' } }], deleted: true, updatedAt: 100 },
    ],
    settings: [],
  };
  const { byId } = apply(V1(), data);
  assert.deepEqual(byId['eq-18'].adjustments.map((a) => a.id), ['handle'], 'ручка з живої сесії лишилась');
  assert.ok(!byId['eq-21'].adjustments.some((a) => a.id === 'grip'), 'видалена сесія не тримає старе регулювання');
});

test('v6 → v7: на встановлених телефонах додається «Підйом на носки сидячи (ікри)», старе не губиться', () => {
  const v6 = seedEquipment()
    .filter((e) => e.id !== 'eq-calf-seated')
    .map((e) => ({ ...e, catalogVersion: 6 }));
  const { byId } = apply(v6);
  assert.ok(CATALOG_VERSION >= 7);
  assert.deepEqual(byId['eq-calf-seated'], SEED['eq-calf-seated']);
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

test('v7 → v8: №2 «Жим у тренажері» стає single (крок 2,5 кг), а в ручках додається MAG вузька', () => {
  const v7 = seedEquipment().map((e) => {
    const copy = JSON.parse(JSON.stringify(e));
    copy.catalogVersion = 7;
    if (copy.id === 'eq-02') {
      copy.weightMode = 'perHand';
      delete copy.step;
    }
    const h = (copy.adjustments || []).find((a) => a.id === 'handle');
    if (h) h.options = h.options.filter((o) => o.id !== 'mag-narrow');
    return copy;
  });
  // тренер перейменував V-подібну на №25 — його назва лишається, а нова MAG-ручка додається
  const eq25 = v7.find((e) => e.id === 'eq-25');
  eq25.adjustments.find((a) => a.id === 'handle').options[0].label = 'Моя V-ручка';

  const { byId } = apply(v7);
  assert.ok(CATALOG_VERSION >= 8);
  assert.equal(byId['eq-02'].weightMode, 'single');
  assert.equal(byId['eq-02'].step, 2.5);
  for (const id of ['eq-25', 'eq-26', 'eq-crossover']) {
    const opts = byId[id].adjustments.find((a) => a.id === 'handle').options;
    assert.ok(opts.some((o) => o.id === 'mag-narrow' && o.label === 'MAG вузька'), id);
  }
  assert.equal(byId['eq-25'].adjustments.find((a) => a.id === 'handle').options[0].label, 'Моя V-ручка');
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

const NEW10 = ['eq-smith-squat', 'eq-smith-squat-angled', 'eq-smith-bench', 'eq-smith-incline',
  'eq-crunch-mat', 'eq-crunch-decline', 'eq-plate-front', 'eq-hyperextension'];
const NEW12 = ['eq-dips', 'eq-trx-curl'];
const V11 = () => seedEquipment().filter(e => !NEW12.includes(e.id)).map(e => ({ ...e, catalogVersion: 11 }));
const V10 = () => V11().filter(e => e.id !== 'eq-db-front-fly').map(e => ({ ...e, catalogVersion: 10 }));
const V9 = () => V10().filter(e => !NEW10.includes(e.id)).map(e => ({ ...e, catalogVersion: 9 }));
const V8 = () => V9()
  .filter((e) => e.id !== 'eq-bb-upright-row')
  .map((e) => ({ ...e, catalogVersion: 8 }));

test('з v8: на встановлених телефонах додається «Тяга штанги до підборіддя»; незмінене — точно як новий каталог', () => {
  const { changed, byId } = apply(V8());
  assert.ok(CATALOG_VERSION >= 9);
  assert.deepEqual(byId['eq-bb-upright-row'], SEED['eq-bb-upright-row']);
  assert.deepEqual(byId['eq-bb-upright-row'].exercises, [{ id: 'eq-bb-upright-row-a', name: 'Тяга штанги до підборіддя' }]);
  for (const s of seedEquipment()) assert.deepEqual(byId[s.id], s, s.id);
  assert.equal(changed.length, seedEquipment().length, 'усі записи отримали поточну версію');
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), [], 'повторно — нічого');
});

test('з v8: правки тренера на версії 8 лишаються — прибрана MAG-ручка не повертається, назви й сховане на місці', () => {
  const v8 = V8();
  const eq25 = v8.find((e) => e.id === 'eq-25');
  const handle = eq25.adjustments.find((a) => a.id === 'handle');
  handle.options = handle.options.filter((o) => o.id !== 'mag-narrow');
  handle.options[0].label = 'Моя V-ручка';
  const row = v8.find((e) => e.id === 'eq-bb-row');
  row.name = 'Тяга в нахилі (моя)';
  row.hidden = true;
  row.updatedAt = 500;
  const eq02 = v8.find((e) => e.id === 'eq-02');

  const { byId } = apply(v8);
  const opts = byId['eq-25'].adjustments.find((a) => a.id === 'handle').options;
  assert.ok(!opts.some((o) => o.id === 'mag-narrow'), 'тренер прибрав MAG-ручку — не повертаємо');
  assert.equal(opts[0].label, 'Моя V-ручка');
  assert.equal(byId['eq-bb-row'].name, 'Тяга в нахилі (моя)');
  assert.equal(byId['eq-bb-row'].hidden, true);
  assert.equal(byId['eq-bb-row'].updatedAt, 500);
  assert.equal(byId['eq-02'].weightMode, eq02.weightMode);
  assert.equal(byId['eq-02'].step, 2.5);
  assert.ok(byId['eq-bb-upright-row'], 'нова вправа додана й на телефон з правками тренера');
});

test('з v8: записи клієнтів на вправах зі штангою нікуди не діваються', () => {
  const sessions = [{ id: 's1', clientId: 'c1', equipmentId: 'eq-bb-row', exerciseId: 'eq-bb-row-a', date: '2026-12-01', sets: [{ reps: 8, weight: 60 }], updatedAt: 10 }];
  const v8 = V8();
  const merged = new Map(v8.map((e) => [e.id, e]));
  for (const e of upgradeEquipment(v8, { sessions, settings: [] })) merged.set(e.id, e);
  assert.deepEqual(merged.get('eq-bb-row').exercises, [{ id: 'eq-bb-row-a', name: 'Тяга штанги в нахилі' }]);
  assert.ok(!merged.get('eq-bb-row').retired && !merged.get('eq-bb-row').deleted);
});

test('з v9: додаються всі нові вправи, похилий жим штанги не дублюється', () => {
  const v9 = V9();
  const existing = new Set(v9.map(e => e.id));
  const { changed, byId } = apply(v9);
  assert.deepEqual(changed.filter(e => !existing.has(e.id)).map(e => e.id).sort(), [...NEW10, 'eq-db-front-fly', ...NEW12].sort());
  assert.deepEqual(byId, SEED);
  assert.equal(Object.values(byId).filter(e => e.schemeId === 'bb-incline').length, 1);
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), []);
});

test('з v9: зберігаються назви, приховані вправи, хват, записи й налаштування', () => {
  const v9 = V9();
  const press = v9.find(e => e.id === 'eq-bb-incline');
  press.name = 'Мій похилий жим';
  press.adjustments[0].options[1].label = 'Середній';
  press.updatedAt = 500;
  const row = v9.find(e => e.id === 'eq-bb-upright-row');
  row.hidden = true;
  row.exercises[0].name = 'До підборіддя';
  const exerciseId = 'eq-bb-incline-a';
  const data = {
    sessions: [{ clientId: 'c1', exerciseId, equipmentId: press.id, date: '2026-12-15',
      sets: [{ reps: 8, weight: 42.5, adj: { grip: 'normal' } }] }],
    settings: [setting(press.id, exerciseId, 'grip', 'normal')],
  };
  const before = structuredClone(data);
  const { byId } = apply(v9, data);
  assert.deepEqual(data, before);
  for (const old of v9) assert.deepEqual(byId[old.id], { ...old, catalogVersion: CATALOG_VERSION });
  for (const id of NEW10) assert.deepEqual(byId[id], SEED[id]);
  assert.deepEqual(upgradeEquipment(Object.values(byId), data), []);
});

test('з v10: підйом зі зведенням додається рівно раз, попередні вправи не змінюються', () => {
  const v10 = V10();
  const { byId } = apply(v10);
  assert.equal(Object.keys(byId).length, v10.length + 1 + NEW12.length);
  for (const eq of v10) assert.deepEqual(byId[eq.id], { ...eq, catalogVersion: CATALOG_VERSION }, eq.id);
  const added = byId['eq-db-front-fly'];
  assert.deepEqual(added.exercises, [{ id: 'eq-db-front-fly-a', name: 'Підйом гантелей зі зведенням' }]);
  assert.equal(added.schemeId, 'db-front-fly');
  assert.equal(added.weightMode, 'perHand');
  assert.equal(added.step, undefined);
  assert.deepEqual(upgradeEquipment(Object.values(byId), NONE), []);
});

test('з v10: старий підйом з історією та правками тренера лишається окремо', () => {
  const old = V10();
  const front = old.find(e => e.id === 'eq-db-front');
  Object.assign(front, { name: 'Махи по черзі', hidden: true, updatedAt: 123 });
  front.exercises[0].name = 'По одній руці';
  const session = { id: 's1', clientId: 'c1', date: '2026-12-20', equipmentId: front.id,
    exerciseId: 'eq-db-front-a', sets: [{ reps: 10, left: 5, right: 5 }], updatedAt: 125 };
  const { byId } = apply(old, { sessions: [session], settings: [] });
  assert.deepEqual(byId[session.equipmentId], { ...front, catalogVersion: CATALOG_VERSION });
  assert.equal(byId[session.equipmentId].exercises[0].id, session.exerciseId);
  assert.ok(!byId['eq-db-front-fly'].hidden);
  assert.deepEqual(byId['eq-db-front-fly'], SEED['eq-db-front-fly']);
});

test('з v11: бруси і петлі додаються один раз, гравітрон з противагою зберігає свою історію', () => {
  const old = V11();
  const assisted = old.find(e => e.id === 'eq-17');
  Object.assign(assisted, { name: 'Гравітрон з опорою', hidden: true, updatedAt: 42 });
  const fly = old.find(e => e.id === 'eq-db-front-fly');
  fly.exercises[0].name = 'Долонями вгору';
  const data = { sessions: [{ clientId: 'c1', equipmentId: assisted.id, exerciseId: 'eq-17-a',
    date: '2026-12-21', sets: [{ weight: 20, reps: 6 }] }], settings: [] };
  const before = structuredClone({ old, data });
  const { changed, byId } = apply(old, data);
  assert.deepEqual({ old, data }, before);
  const existing = new Set(old.map(e => e.id));
  assert.deepEqual(changed.filter(e => !existing.has(e.id)).map(e => e.id).sort(), NEW12);
  for (const eq of old) assert.deepEqual(byId[eq.id], { ...eq, catalogVersion: CATALOG_VERSION }, eq.id);
  for (const id of NEW12) {
    assert.deepEqual(byId[id], SEED[id]);
    assert.equal(byId[id].weightMode, 'bodyweight');
    assert.ok(!byId[id].hidden && !byId[id].rare);
  }
  assert.equal(byId['eq-17'].weightMode, 'single');
  assert.deepEqual(upgradeEquipment(Object.values(byId), data), []);
});
