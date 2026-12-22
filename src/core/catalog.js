// Стартовий каталог тренажерів залу APOLLO NEXT 023 (джерело: gym/equipment.md, gym/adjustments.md).
// Чистий модуль. id детерміновані, щоб у тренера й клієнта збігались.
// Версія 2 — за правками автора (spec «Правки» П1–П9); версія 1 лишається як база для оновлення.
// Кількість позицій без джерела позначена approx/unknown — цифр не вигадуємо.

import { GROUPS } from './model.js';

/** Набір ручок для блокових тяг (кріпляться на карабін). №6 «манжета» поки не включено. */
export const HANDLES = Object.freeze([
  Object.freeze({ id: 'v-bar', label: 'V-подібна' }),
  Object.freeze({ id: 'rope', label: 'Канат' }),
  Object.freeze({ id: 'd-handle', label: 'Одинарна D-ручка' }),
  Object.freeze({ id: 'short-bar', label: 'Коротка пряма' }),
  Object.freeze({ id: 'long-bar', label: 'Довга пряма' }),
  Object.freeze({ id: 'mag-narrow', label: 'MAG вузька' }),
]);

/** Готове регулювання «Ручка» (вибір з HANDLES). */
export const HANDLE_ADJUSTMENT = Object.freeze({
  id: 'handle',
  label: 'Ручка',
  kind: 'options',
  options: HANDLES,
});

/** Версія стартового каталогу; запис із меншою catalogVersion оновлює upgradeEquipment. */
// 1 — перший засів; 2 — правки (П1–П9); 3 — кардіо отримує схему «cardio» (Q8);
// 4 — третя черга: №4/№8 «дві ноги / одна нога» (W2), №7 важіль + валік (W1), ручки-Г на №14/№21 (W4),
//     турнік — схема й хват (W6);
// 5 — п'ята черга: розділ «Штанга» (P3) і «Кросовер» (P4); решта тренажерів — без змін;
// 6 — шоста черга: уточнено в залі за фото — висота блока кросовера 23 позиції (S1), на №7 валік 6
//     і важіль 7 (S2), точно, без ⚠; решта тренажерів — без змін.
// 7 — додано тренажер для ікр «Підйом на носки сидячи (ікри)» (eq-calf-seated, диски, крок 2,5 кг).
// 8 — №2 «Жим у тренажері» переведено на загальну вагу в сумі за обидві руки (single, крок 2,5 кг);
//     у набір ручок додано вузьку MAG-ручку (mag-narrow).
// 9 — у «Штангу» додано «Тяга штанги до підборіддя» (eq-bb-upright-row); решта — без змін.
// 10 — чотири вправи у Сміті, два варіанти преса, підйом диска й гіперекстензія.
// 11 — підйом обох гантелей зі зведенням має власну історію.
// 12 — віджимання на брусах без противаги та згинання рук у петлях TRX.
export const CATALOG_VERSION = 12;

const pad2 = (n) => String(n).padStart(2, '0');

const handleAdjustment = () => ({
  id: HANDLE_ADJUSTMENT.id,
  label: HANDLE_ADJUSTMENT.label,
  kind: HANDLE_ADJUSTMENT.kind,
  options: HANDLES.map((h) => ({ ...h })),
});

// Кількість позицій — 5 «⚠ приблизно», поки не уточнено в залі (spec «Правки» П6).
const positions = (id, label) => ({ id, label, kind: 'positions', count: 5, approx: true });
// Кількість, перерахована в залі (фото в gym/my-photos/) — точно, без ⚠; 1 — найнижча позиція.
const exact = (id, label, count) => ({ id, label, kind: 'positions', count });
const seat = () => positions('seat', 'Висота сидіння');
// Ручки буквою Г (W4): за горизонтальну частину — «Прямий», за вертикальну — «Під 90°».
// id варіантів ті самі, що в «Позиції ручки» версій 2–3 (pos-1 / pos-2) — збережені значення не губляться.
const lGrips = () => ({
  id: 'grip-pos',
  label: 'Хват',
  kind: 'options',
  options: [{ id: 'pos-1', label: 'Прямий' }, { id: 'pos-2', label: 'Під 90°' }],
});
// Турнік (W6): хват на перекладині.
const barGrips = () => ({
  id: 'grip',
  label: 'Хват',
  kind: 'options',
  options: [
    { id: 'normal', label: 'Звичайний' },
    { id: 'wide', label: 'Широкий' },
    { id: 'reverse', label: 'Обратний' },
  ],
});
// Три позиції хвату (зелена / червона / помаранчева) — з №21 версії 1, тепер на №22 (П2).
const threeGrips = () => ({
  id: 'grip',
  label: 'Хват',
  kind: 'options',
  // Назви умовні — тренер перейменовує.
  options: [
    { id: 'green', label: 'Верх', color: '#2e9d4f' },
    { id: 'red', label: 'Вигин', color: '#d63b3b' },
    { id: 'orange', label: 'Низ', color: '#f08a1c' },
  ],
});

// Тренажери залу (gym/equipment.md): [№, назва з сайту, група, тип ваги, особливе].
// №11 злито в «Метелик» (№3), №16 — у «Прес» (№15).
const SITE = [
  [1, 'Жим у блоці', 'chest', 'single', { schemeId: 'cable-chest-press', hidden: true }],
  [2, 'Жим у тренажері', 'chest', 'single', { schemeId: 'plate-chest-press', step: 2.5, adjustments: () => [seat()] }],
  [3, 'Зведення рук у тренажері', 'chest', 'single', {
    name: 'Метелик',
    schemeId: 'butterfly',
    exercises: [
      { id: 'eq-03-a', name: 'Зведення рук' },
      { id: 'eq-03-b', name: 'Відведення рук назад' },
    ],
    adjustments: () => [positions('handles-pos', 'Позиція ручок'), seat()],
  }],
  [4, 'Жим ногами лежачи', 'legs', 'legs', { schemeId: 'leg-press' }],
  [5, 'Жим ногами сидячи', 'legs', 'single', { schemeId: 'seated-leg-press', hidden: true }],
  [6, 'Зведення ніг у тренажері', 'legs', 'single', { schemeId: 'hip-adduction' }],
  // Диски за фото zhynannya-nih-dysk-2 (важіль, 7 отворів) і zhynannya-nih-dysk-1 (валік, 6 отворів).
  [7, 'Згинання ніг лежачи на тренажері', 'legs', 'single', {
    schemeId: 'leg-curl', adjustments: () => [exact('lever', 'Важіль', 7), exact('roller', 'Валік', 6)],
  }],
  [8, 'Присідання в тренажері «Гак-машина»', 'legs', 'legs', { schemeId: 'hack-squat' }],
  [9, 'Розведення ніг у тренажері', 'legs', 'single', { schemeId: 'hip-abduction' }],
  [10, 'Розгинання ніг у тренажері', 'legs', 'single', {
    schemeId: 'leg-extension',
    adjustments: () => [
      positions('roller', 'Валік'),
      positions('tilt', 'Нахил'),
      positions('backrest', 'Спинка (вперед-назад)'),
    ],
  }],
  [12, 'Відведення рук у тренажері сидячи', 'shoulders', 'single', {
    schemeId: 'lateral-raise', adjustments: () => [seat()],
  }],
  [13, 'Жим у блоці', 'shoulders', 'single', { schemeId: 'cable-shoulder-press', hidden: true }],
  [14, 'Жим у тренажері сидячи', 'shoulders', 'perHand', {
    schemeId: 'plate-shoulder-press', adjustments: () => [lGrips(), seat()],
  }],
  [15, 'Ротація на прес', 'abs', 'single', {
    name: 'Прес',
    schemeId: 'ab-station',
    exercises: [
      { id: 'eq-15-a', name: 'Ротація на прес' },
      { id: 'eq-15-b', name: 'Скручування на прес' },
    ],
  }],
  [17, 'Віджимання в гравітроні', 'arms', 'single', { schemeId: 'assisted-dip', rare: true }],
  [18, 'Жим на трицепс', 'arms', 'single', { schemeId: 'triceps-press' }],
  [19, 'Згинання рук у блоці', 'arms', 'single', { schemeId: 'cable-curl', rare: true }],
  [20, 'Підтягування в гравітроні', 'arms', 'single', { schemeId: 'assisted-pullup', rare: true }],
  [21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand', {
    schemeId: 'lever-pulldown',
    adjustments: () => [lGrips(), positions('roller', 'Притискний валік')],
  }],
  [22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand', {
    schemeId: 'lever-row', adjustments: () => [seat(), threeGrips()],
  }],
  [23, 'Розгинання в блоці', 'back', 'single', { schemeId: 'cable-extension', hidden: true }],
  [24, 'Тяга в блоці', 'back', 'single', { schemeId: 'cable-pull' }],
  [25, 'Тяга вертикального блоку', 'back', 'single', {
    schemeId: 'lat-pulldown', adjustments: () => [handleAdjustment(), positions('roller', 'Притискний валік')],
  }],
  [26, 'Тяга горизонтального блоку', 'back', 'single', {
    schemeId: 'low-row', adjustments: () => [handleAdjustment()],
  }],
];

// «Кросовер» (P4): один тренажер, шість вправ з перемикачем; у кожної вправи свій тип ваги — у зведеннях
// і «Тязі одною рукою» окремо ліва і права, в інших одна вага. Крок 5 кг для всіх (блок зі шпилькою).
// Висота блока — 23 позиції за фото стійки krosover-vysota-23 (1 — найнижча, S1); ручки — ті самі,
// що на блокових тягах.
const CROSSOVER_STEP = 5;
const CROSSOVER_EXERCISES = [
  ['Зведення рук у кросовері', 'perHand'],
  ['Зведення рук знизу вгору', 'perHand'],
  ['Тяга каната до обличчя', 'single'],
  ['Розгинання на трицепс', 'single'],
  ['Згинання на біцепс', 'single'],
  ['Тяга одною рукою', 'perHand'],
];

function crossover() {
  const id = 'eq-crossover';
  return {
    id,
    name: 'Кросовер',
    siteName: null,
    siteNo: null,
    group: 'chest',
    weightMode: 'single',
    exercises: CROSSOVER_EXERCISES.map(([name, weightMode], i) => ({ id: `${id}-${'abcdefgh'[i]}`, name, weightMode })),
    adjustments: [exact('height', 'Висота блока', 23), handleAdjustment()],
    schemeId: 'crossover',
    step: CROSSOVER_STEP,
    catalogVersion: CATALOG_VERSION,
    updatedAt: 0,
  };
}

// «Штанга» (P3) — кожна вправа окремим пунктом, як «Гантелі». Вага одна — загальна на штанзі разом
// з грифом, крок 2,5 кг. Хват — на жимах лежачи; «Стійка» на становій (автор погодив її як «хват»).
const BARBELL_STEP = 2.5;
const barbellGrips = () => ({
  id: 'grip',
  label: 'Хват',
  kind: 'options',
  options: [
    { id: 'narrow', label: 'Вузький' },
    { id: 'normal', label: 'Звичайний' },
    { id: 'wide', label: 'Широкий' },
  ],
});
const stance = () => ({
  id: 'stance',
  label: 'Стійка',
  kind: 'options',
  options: [{ id: 'classic', label: 'Класична' }, { id: 'sumo', label: 'Сумо' }],
});
// [слово для id `eq-bb-<слово>` і schemeId `bb-<слово>`, назва, регулювання?]
const BARBELL = [
  ['bench', 'Жим штанги лежачи', barbellGrips],
  ['incline', 'Жим штанги на похилій лаві', barbellGrips],
  ['deadlift', 'Станова тяга', stance],
  ['romanian', 'Румунська тяга'],
  ['squat', 'Присідання зі штангою'],
  ['row', 'Тяга штанги в нахилі'],
  ['upright-row', 'Тяга штанги до підборіддя'],
  ['ohp', 'Жим штанги стоячи'],
  ['curl', 'Біцепс зі штангою'],
  ['skull', 'Французький жим лежачи'],
  ['hip-thrust', 'Ягідний міст зі штангою'],
];

// Окремі id зберігають незалежні історії, налаштування хвату й місця у програмі.
// Перелік версії 10 спільний зі знімком для міграції. Наступні вправи додаємо окремо.
// [назва схеми, назва вправи, розділ, тип ваги, регулювання?]
const strengthV10 = (version, grips) => [
  ['smith-squat', 'Присідання у вертикальному Сміті', 'legs', 'single'],
  ['smith-squat-angled', 'Присідання у похилому Сміті', 'legs', 'single'],
  ['smith-bench', 'Жим у Сміті на горизонтальній лаві', 'chest', 'single', grips],
  ['smith-incline', 'Жим у Сміті на похилій лаві', 'chest', 'single', grips],
  ['crunch-mat', 'Прес на килимку', 'abs', 'bodyweight'],
  ['crunch-decline', 'Прес на похилій лаві', 'abs', 'bodyweight'],
  ['plate-front', 'Підйом диска перед собою на прямих руках', 'shoulders', 'single'],
  ['hyperextension', 'Гіперекстензія', 'back', 'bodyweight'],
].map(([slug, name, group, mode, adjustment]) =>
  extra(`eq-${slug}`, name, group, mode, [name], slug, version,
    adjustment ? [adjustment()] : [], mode === 'single' ? 2.5 : null));

// «Гантелі» — кожна вправа окремим пунктом, вага на кожну руку (П8).
// [слово для id `eq-db-<слово>` і schemeId `db-<слово>`, назва]
const DUMBBELLS = [
  ['curl', 'Біцепс стоячи'],
  ['bench-curl', 'Біцепс сидячи на лаві'],
  ['hammer', 'Молотки'],
  ['lateral', 'Махи в сторони'],
  ['front', 'Підйом перед собою'],
  ['front-fly', 'Підйом гантелей зі зведенням'],
  ['press', 'Жим гантелей лежачи'],
  ['fly', 'Розведення гантелей лежачи'],
  ['seated-press', 'Жим гантелей сидячи'],
  ['row', 'Тяга гантелі в нахилі'],
  ['overhead', 'Розгинання з-за голови'],
  ['lunge', 'Випади з гантелями'],
  ['squat', 'Присідання з гантеллю'],
];

const extra = (id, name, group, weightMode, exercises, schemeId, version, adjustments = [], step = null) => ({
  id,
  name,
  siteName: null,
  siteNo: null,
  group,
  weightMode,
  exercises: exercises.map((exName, i) => ({ id: `${id}-${'abcdefgh'[i]}`, name: exName })),
  adjustments,
  schemeId,
  ...(step ? { step } : {}),
  ...(version ? { catalogVersion: version } : {}),
  updatedAt: 0,
});

/** Новий екземпляр стартового каталогу. updatedAt = 0: будь-яка правка новіша. */
export function seedEquipment() {
  const list = SITE.map(([no, siteName, group, weightMode, sp]) => {
    const id = `eq-${pad2(no)}`;
    return {
      id,
      name: sp.name || siteName,
      siteName,
      siteNo: no,
      group,
      weightMode,
      exercises: sp.exercises ? sp.exercises.map((x) => ({ ...x })) : [{ id: `${id}-a`, name: siteName }],
      adjustments: sp.adjustments ? sp.adjustments() : [],
      schemeId: sp.schemeId || null,
      ...(sp.step ? { step: sp.step } : {}),
      ...(sp.hidden ? { hidden: true } : {}),
      ...(sp.rare ? { rare: true } : {}),
      catalogVersion: CATALOG_VERSION,
      updatedAt: 0,
    };
  });
  list.push(crossover());
  list.push(extra('eq-calf-seated', 'Підйом на носки сидячи (ікри)', 'legs', 'single', ['Підйом на носки сидячи'], 'seated-calf', CATALOG_VERSION, [], 2.5));
  list.push(...strengthV10(CATALOG_VERSION, barbellGrips));
  for (const [slug, name] of [
    ['dips', 'Віджимання на брусах'],
    ['trx-curl', 'Згинання рук на біцепс у петлях TRX'],
  ]) {
    list.push(extra(`eq-${slug}`, name, 'arms', 'bodyweight', [name], slug, CATALOG_VERSION));
  }
  for (const [slug, name] of DUMBBELLS) {
    list.push(extra(`eq-db-${slug}`, name, 'dumbbells', 'perHand', [name], `db-${slug}`, CATALOG_VERSION));
  }
  for (const [slug, name, adjustment] of BARBELL) {
    list.push(extra(`eq-bb-${slug}`, name, 'barbell', 'single', [name], `bb-${slug}`, CATALOG_VERSION,
      adjustment ? [adjustment()] : [], BARBELL_STEP));
  }
  list.push(
    extra('eq-bar', 'Турнік', 'bar', 'bodyweight', ['Підтягування'], 'pullup-bar', CATALOG_VERSION, [barGrips()]),
    extra('eq-cardio', 'Кардіо', 'cardio', 'cardio', ['Бігова доріжка', 'Велотренажер', 'Еліпс'], 'cardio', CATALOG_VERSION),
  );
  return list;
}

// --- меню картки клієнта ----------------------------------------------------------

// Розмовні назви для пошуку. Нічого з цього не додаємо до файлу обміну.
const INCLINE = 'похила нахил під нахилом наклонна наклонній лава лавка лавці лавкі';
const ALIASES = {
  'eq-dips': 'бруси бруса брусья відтискання паралельні трицепс груди власна вага dips',
  'eq-trx-curl': 'петлі ремені ременях трх трікс trx-петлі biceps curl',
  'eq-db-front-fly': 'махи з гантелями перед собою стоячи двома руками одночасно долонями догори знизу вгору нижнім хватом',
  'eq-smith-squat': 'присід в сміті рівний рівному прямий smith',
  'eq-smith-squat-angled': 'присід в сміті під нахилом похилий нахилений наклонний smith',
  'eq-smith-bench': 'жим в сміті від грудей груді лежачи горизонтальна рівна рівній лава лавка лавці smith',
  'eq-smith-incline': 'жим в сміті від грудей груді лежачи smith ' + INCLINE,
  'eq-bb-bench': 'жим штанги від грудей груді горизонтальна горизонтальній рівна рівній лава лавка лавці лаві',
  'eq-bb-incline': 'жим штанги від грудей груді лежачи ' + INCLINE,
  'eq-crunch-mat': 'скручування підлога на підлозі килимок коврик коврику',
  'eq-crunch-decline': 'скручування ' + INCLINE,
  'eq-plate-front': 'піднімання бліна блін млинець витягнутих витянутих руках',
  'eq-hyperextension': 'гіперекстензії розгинання спини hyperextension',
};

/** Вправа з власною вагою, в якій записують лише повторення. */
export const repsOnly = exerciseId => exerciseId === 'eq-crunch-mat-a' || exerciseId === 'eq-trx-curl-a';

const BENCH_TABS = ['Рівна лава', 'Похила лава'];
const VARIANTS = [
  [['eq-db-front', 'eq-db-front-fly'], ['По черзі', 'Зі зведенням']],
  [['eq-bb-bench', 'eq-bb-incline'], BENCH_TABS],
  [['eq-smith-bench', 'eq-smith-incline'], BENCH_TABS],
  [['eq-smith-squat', 'eq-smith-squat-angled'], ['Рівний Сміт', 'Похилий Сміт']],
  [['eq-crunch-mat', 'eq-crunch-decline'], ['На килимку', 'На похилій лаві']],
];

/** Короткі переходи між варіантами. Не підмінюємо власні вкладки й не відкриваємо сховані вправи. */
export function exerciseTabs(catalog, equipment) {
  const own = eq => eq.exercises.filter(ex => !ex.deleted);
  const tabs = own(equipment).map(ex => ({ id: ex.id, name: ex.name, equipmentId: equipment.id }));
  const pair = VARIANTS.find(([ids]) => ids.includes(equipment.id));
  if (!pair || tabs.length !== 1) return tabs;
  const [ids, labels] = pair;
  const variants = [];
  for (const [i, id] of ids.entries()) {
    const eq = catalog.find(e => e.id === id);
    if (!eq || eq.deleted || isOffMenu(eq)) return tabs;
    const exercises = own(eq);
    if (exercises.length !== 1 || exercises[0].id !== id + '-a') return tabs;
    variants.push({ id: exercises[0].id, equipmentId: id, name: labels[i] });
  }
  return variants;
}

/**
 * Пошук тренажера (картка клієнта, «Тренажери» тренера): назва, назва з сайту і назва групи,
 * без різниці регістру — «штанг» знаходить увесь розділ «Штанга», «крос» — «Кросовер».
 */
export function matchesSearch(eq, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if (!eq) return false;
  const text = [eq.name, eq.siteName, GROUPS[eq.group], ALIASES[eq.id]].join(' ').toLowerCase();
  return q.split(/\s+/).every(word => text.includes(word));
}

/**
 * Чи тренажер не в меню клієнтів: сховав тренер (hidden:true) або прибрано з каталогу
 * (retired) і тренер не повернув його кнопкою «Показати» (hidden:false).
 */
export function isOffMenu(eq) {
  return !!eq && (eq.hidden === true || (!!eq.retired && eq.hidden !== false));
}

let cachedSeedOrder = null;
function seedOrder() {
  if (!cachedSeedOrder) cachedSeedOrder = new Map(seedEquipment().map((e, i) => [e.id, i]));
  return cachedSeedOrder;
}

/**
 * Тренажери для меню картки клієнта: у порядку груп (GROUPS), у групі — звичайні, потім сірі,
 * кожні в порядку каталогу.
 * Сховані (hidden) і прибрані з каталогу (retired) не показуються, якщо в клієнта на них немає
 * записів; з записами — сірими в кінці групи. rare — завжди сірі в кінці групи.
 * sessions — записи цього клієнта. → [{ equipment, muted }]
 */
export function menuEquipment(equipment, sessions = []) {
  const used = new Set((sessions || []).filter((s) => !s.deleted).map((s) => s.equipmentId));
  const groups = Object.keys(GROUPS);
  const rank = (g) => (groups.includes(g) ? groups.indexOf(g) : groups.length);
  const items = [];
  (equipment || []).forEach((eq, i) => {
    if (!eq || eq.deleted) return;
    const away = isOffMenu(eq);
    if (away && !used.has(eq.id)) return;
    items.push({ equipment: eq, muted: away || !!eq.rare, i });
  });
  // У групі — порядок каталогу (а не id, як їх віддає база); власні тренера — після.
  const order = seedOrder();
  const pos = (x) => (order.has(x.equipment.id) ? order.get(x.equipment.id) : order.size + x.i);
  items.sort((a, b) => rank(a.equipment.group) - rank(b.equipment.group)
    || Number(a.muted) - Number(b.muted) || pos(a) - pos(b));
  return items.map(({ equipment: eq, muted }) => ({ equipment: eq, muted }));
}

// --- оновлення каталогу на встановлених телефонах (П9) --------------------------------

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byIdMap = (list) => new Map((list || []).map((x) => [x.id, x]));

/**
 * Регулювання, яке тренер змінив: поле за полем — чого тренер не чіпав, береться з нового
 * каталогу; варіанти — так само, кожен окремо (перейменований тренером лишається його).
 * Змінився вид регулювання (позиції ↔ варіанти) — лишається тренерове як є.
 * Кількість позицій і ⚠ (count, approx, unknown) — одне значення: «Кількість позицій» пише їх
 * разом, тож тренер змінив хоч одне (і «5 точно» при 5 ⚠ у каталозі) — лишаються всі три його.
 */
const COUNT_FIELDS = ['count', 'approx', 'unknown'];
function mergeAdjustment(c, o, s) {
  if (c.kind !== o.kind || o.kind !== s.kind) return c;
  const out = { ...c };
  const countByTrainer = COUNT_FIELDS.some((k) => !same(c[k], o[k]));
  for (const k of new Set([...Object.keys(o), ...Object.keys(s)])) {
    if (k === 'id' || k === 'options' || !same(c[k], o[k])) continue;
    if (countByTrainer && COUNT_FIELDS.includes(k)) continue;
    if (s[k] === undefined) delete out[k];
    else out[k] = s[k];
  }
  if (Array.isArray(s.options) && Array.isArray(c.options)) {
    out.options = mergeList(c.options, o.options || [], s.options, () => true);
  }
  return out;
}

/**
 * Злиття списку (вправи, регулювання, варіанти) за id: що тренер не змінював відносно старого
 * каталогу — береться з нового; змінене тренером — mergeItem(тренерове, старе, нове) (за
 * замовчуванням лишається тренерове); додане тренером — лишається; прибране каталогом —
 * зникає, якщо keep(id) не каже лишити (на нього є записи чи налаштування).
 */
function mergeList(current, oldSeed, newSeed, keep, mergeItem = (c) => c) {
  const cur = byIdMap(current);
  const old = byIdMap(oldSeed);
  const out = [];
  for (const s of newSeed) {
    const c = cur.get(s.id);
    if (c) {
      const o = old.get(s.id);
      out.push(!o ? c : same(c, o) ? s : mergeItem(c, o, s));
    }
    else if (!old.has(s.id)) out.push(s);
    // був у старому каталозі, а в тренера його немає — тренер прибрав, не повертаємо
  }
  const fresh = new Set(newSeed.map((x) => x.id));
  for (const c of current || []) {
    if (fresh.has(c.id)) continue;
    const o = old.get(c.id);
    if (o && same(c, o) && !keep(c.id)) continue;
    out.push(c);
  }
  return out;
}

/**
 * Оновлює тренажери стартового каталогу до CATALOG_VERSION. Чиста функція.
 * equipment — усі тренажери телефона (з видаленими); data = { sessions, settings } — щоб не
 * прибрати вправу чи регулювання, на які вже є записи.
 * → лише змінені й нові тренажери (записати як є). updatedAt не міняється: на всіх телефонах
 *   результат той самий, і файл обміну зі старим каталогом (рівний час) його не відкочує.
 * Уже оновлені (catalogVersion ≥ CATALOG_VERSION), видалені й власні тренажери тренера не чіпає;
 * повторний виклик → [].
 */
export function upgradeEquipment(equipment, { sessions = [], settings = [] } = {}) {
  const cur = byIdMap(equipment);
  const seedsV1 = byIdMap(seedV1());
  const seedsV2 = byIdMap(seedV2());
  const seedsV3 = byIdMap(seedV3());
  const seedsV4 = byIdMap(seedV4());
  const seedsV5 = byIdMap(seedV5());
  const seedsV6 = byIdMap(seedV6());
  const seedsV7 = byIdMap(seedV7());
  const seedsV8 = byIdMap(seedV8());
  const seedsV9 = byIdMap(seedV9());
  const seedsV10 = byIdMap(seedV10());
  const seedsV11 = byIdMap(seedV11());
  // База «що тренер не змінював» — каталог тієї версії, з якої запис прийшов.
  const baseOf = (e) => {
    const v = e.catalogVersion || 0;
    if (v >= 11) return seedsV11;
    if (v === 10) return seedsV10;
    if (v === 9) return seedsV9;
    if (v === 8) return seedsV8;
    if (v === 7) return seedsV7;
    if (v === 6) return seedsV6;
    if (v === 5) return seedsV5;
    if (v === 4) return seedsV4;
    if (v === 3) return seedsV3;
    return v === 2 ? seedsV2 : seedsV1;
  };
  const live = (list) => (list || []).filter((x) => !x.deleted);
  const liveSessions = live(sessions);
  const liveSettings = live(settings);
  const usedEx = new Set([...liveSessions, ...liveSettings].map((s) => s.exerciseId));
  const usedAdj = new Set(liveSettings.map((s) => `${s.equipmentId}|${s.adjustmentId}`));
  for (const s of liveSessions) {
    for (const set of s.sets || []) {
      if (!set || !set.adj || typeof set.adj !== 'object') continue;
      for (const adjId of Object.keys(set.adj)) usedAdj.add(`${s.equipmentId}|${adjId}`);
    }
  }
  const upToDate = (e) => (e.catalogVersion || 0) >= CATALOG_VERSION;
  const seed = seedEquipment();
  const changed = [];

  for (const s of seed) {
    const c = cur.get(s.id);
    if (!c) { changed.push(s); continue; }
    if (c.deleted || upToDate(c)) continue;
    const o = baseOf(c).get(s.id);
    if (!o) { changed.push({ ...c, catalogVersion: CATALOG_VERSION }); continue; }
    const next = {
      ...c,
      name: c.name === o.name ? s.name : c.name,
      siteName: s.siteName,
      siteNo: s.siteNo,
      group: s.group,
      weightMode: s.weightMode,
      schemeId: s.schemeId,
      exercises: mergeList(c.exercises, o.exercises, s.exercises, (id) => usedEx.has(id)),
      adjustments: mergeList(c.adjustments, o.adjustments, s.adjustments,
        (id) => usedAdj.has(`${c.id}|${id}`), mergeAdjustment),
      catalogVersion: CATALOG_VERSION,
    };
    // Крок ваги тренер не міняє — завжди з каталогу.
    if (s.step) next.step = s.step;
    else delete next.step;
    // «Сховати» тренер ставить явно (hidden: true/false); поля немає — бере каталог.
    if (!('hidden' in c)) {
      if (s.hidden) next.hidden = true;
      else delete next.hidden;
    }
    if (s.rare) next.rare = true;
    else delete next.rare;
    changed.push(next);
  }

  // Прибрані з каталогу (№16, старі «Гантелі»): не видаляємо — у меню лише з записами.
  // Змінені тренером лишаються як є (його зміни не зникають з меню).
  const inSeed = new Set(seed.map((e) => e.id));
  for (const c of equipment || []) {
    const oldSeed = baseOf(c);
    if (inSeed.has(c.id) || c.deleted || upToDate(c) || !oldSeed.has(c.id)) continue;
    const untouched = same(c, oldSeed.get(c.id));
    changed.push({ ...c, ...(untouched ? { retired: true } : {}), catalogVersion: CATALOG_VERSION });
  }
  return changed;
}

// --- каталоги версій 6 і 7: база для оновлення 6/7 → 8 ---------------------------------
// Не міняти: точні копії того, що засівали версії 6 (уточнені позиції №7 і кросовера) та 7 (+ ікри).
function seedV6() {
  return seedV5().map((e) => {
    if (e.id === 'eq-07') {
      return { ...e, adjustments: [exact('lever', 'Важіль', 7), exact('roller', 'Валік', 6)], catalogVersion: 6 };
    }
    if (e.id === 'eq-crossover') {
      return { ...e, adjustments: [exact('height', 'Висота блока', 23), V3_HANDLE()], catalogVersion: 6 };
    }
    return { ...e, catalogVersion: 6 };
  });
}

function seedV7() {
  const list = seedV6().map((e) => ({ ...e, catalogVersion: 7 }));
  const calf = extra('eq-calf-seated', 'Підйом на носки сидячи (ікри)', 'legs', 'single',
    ['Підйом на носки сидячи'], 'seated-calf', 7, [], 2.5);
  const idx = list.findIndex((e) => e.id === 'eq-crossover');
  list.splice(idx + 1, 0, calf);
  return list;
}

// --- каталог версії 8: база для оновлення 8 → 9 ----------------------------------------
// Не міняти: те, що засівала версія 8, — версія 7 + №2 на загальній вазі (single, крок 2,5 кг)
// і вузька MAG-ручка в кожному наборі ручок.
function seedV8() {
  return seedV7().map((e) => {
    const out = { ...e, catalogVersion: 8 };
    if (e.id === 'eq-02') {
      out.weightMode = 'single';
      out.step = 2.5;
    }
    out.adjustments = (e.adjustments || []).map((a) => (a.id === 'handle'
      ? { ...a, options: [...a.options.map((o) => ({ ...o })), { id: 'mag-narrow', label: 'MAG вузька' }] }
      : a));
    return out;
  });
}

// Версія 9 — версія 8 + «Тяга штанги до підборіддя» після тяги в нахилі.
function seedV9() {
  const list = seedV8().map(e => ({ ...e, catalogVersion: 9 }));
  const name = 'Тяга штанги до підборіддя';
  const row = extra('eq-bb-upright-row', name, 'barbell', 'single', [name], 'bb-upright-row', 9, [], 2.5);
  list.splice(list.findIndex(e => e.id === 'eq-bb-row') + 1, 0, row);
  return list;
}

// Версія 10 — після ікр додали вісім вправ. У жимів у Сміті той самий хват, що в жимів версії 5.
function seedV10() {
  const list = seedV9().map(e => ({ ...e, catalogVersion: 10 }));
  list.splice(list.findIndex(e => e.id === 'eq-calf-seated') + 1, 0, ...strengthV10(10, V5_BARBELL_GRIPS));
  return list;
}

// Версія 11 — одночасний підйом додано одразу після почергового.
function seedV11() {
  const list = seedV10().map(e => ({ ...e, catalogVersion: 11 }));
  const name = 'Підйом гантелей зі зведенням';
  list.splice(list.findIndex(e => e.id === 'eq-db-front') + 1, 0,
    extra('eq-db-front-fly', name, 'dumbbells', 'perHand', [name], 'db-front-fly', 11));
  return list;
}

// --- каталог версії 5: база для оновлення 5 → 6 ----------------------------------------
// Не міняти: точна копія того, що засівала версія 5 (а не похідна від seedEquipment) —
// версія 4 + «Кросовер» (висота 5 ⚠) і «Штанга»; №7 — важіль і валік по 5 ⚠.
// Наступна версія каталогу — так само зафіксуй тут копію версії 6.

const CROSSOVER_V5_EXERCISES = [
  ['Зведення рук у кросовері', 'perHand'], ['Зведення рук знизу вгору', 'perHand'],
  ['Тяга каната до обличчя', 'single'], ['Розгинання на трицепс', 'single'],
  ['Згинання на біцепс', 'single'], ['Тяга одною рукою', 'perHand'],
];
const V5_BARBELL_GRIPS = () => ({
  id: 'grip', label: 'Хват', kind: 'options',
  options: [{ id: 'narrow', label: 'Вузький' }, { id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }],
});
const V5_STANCE = () => ({
  id: 'stance', label: 'Стійка', kind: 'options',
  options: [{ id: 'classic', label: 'Класична' }, { id: 'sumo', label: 'Сумо' }],
});
const BARBELL_V5 = [
  ['bench', 'Жим штанги лежачи', V5_BARBELL_GRIPS], ['incline', 'Жим штанги на похилій лаві', V5_BARBELL_GRIPS],
  ['deadlift', 'Станова тяга', V5_STANCE], ['romanian', 'Румунська тяга'], ['squat', 'Присідання зі штангою'],
  ['row', 'Тяга штанги в нахилі'], ['ohp', 'Жим штанги стоячи'], ['curl', 'Біцепс зі штангою'],
  ['skull', 'Французький жим лежачи'], ['hip-thrust', 'Ягідний міст зі штангою'],
];

function seedV5() {
  const v4 = seedV4().map((e) => ({ ...e, catalogVersion: 5 }));
  const crossoverV5 = {
    id: 'eq-crossover',
    name: 'Кросовер',
    siteName: null,
    siteNo: null,
    group: 'chest',
    weightMode: 'single',
    exercises: CROSSOVER_V5_EXERCISES.map(([name, weightMode], i) => ({ id: `eq-crossover-${'abcdef'[i]}`, name, weightMode })),
    adjustments: [V3_POS('height', 'Висота блока'), V3_HANDLE()],
    schemeId: 'crossover',
    step: 5,
    catalogVersion: 5,
    updatedAt: 0,
  };
  const barbell = BARBELL_V5.map(([slug, name, adjustment]) => extra(`eq-bb-${slug}`, name, 'barbell', 'single',
    [name], `bb-${slug}`, 5, adjustment ? [adjustment()] : [], 2.5));
  // Порядок версії 5: тренажери сайту, кросовер, гантелі, штанга, турнік і кардіо.
  const site = v4.filter((e) => e.siteNo !== null);
  const dumbbells = v4.filter((e) => e.group === 'dumbbells');
  const rest = v4.filter((e) => e.siteNo === null && e.group !== 'dumbbells');
  return [...site, crossoverV5, ...dumbbells, ...barbell, ...rest];
}

// --- каталог версії 4: база для оновлення 4 → 6 ----------------------------------------
// Не міняти: точна копія того, що засівала версія 4 (а не похідна від seedEquipment).

const V4_L_GRIPS = () => ({
  id: 'grip-pos', label: 'Хват', kind: 'options',
  options: [{ id: 'pos-1', label: 'Прямий' }, { id: 'pos-2', label: 'Під 90°' }],
});
const V4_BAR_GRIPS = () => ({
  id: 'grip', label: 'Хват', kind: 'options',
  options: [{ id: 'normal', label: 'Звичайний' }, { id: 'wide', label: 'Широкий' }, { id: 'reverse', label: 'Обратний' }],
});

// [№, назва з сайту, група, тип ваги, schemeId, особливе {name, exercises, adjustments, hidden, rare}]
const SITE_V4 = [
  [1, 'Жим у блоці', 'chest', 'single', 'cable-chest-press', { hidden: true }],
  [2, 'Жим у тренажері', 'chest', 'perHand', 'plate-chest-press', { adjustments: () => [V3_SEAT()] }],
  [3, 'Зведення рук у тренажері', 'chest', 'single', 'butterfly', {
    name: 'Метелик',
    exercises: [{ id: 'eq-03-a', name: 'Зведення рук' }, { id: 'eq-03-b', name: 'Відведення рук назад' }],
    adjustments: () => [V3_POS('handles-pos', 'Позиція ручок'), V3_SEAT()],
  }],
  [4, 'Жим ногами лежачи', 'legs', 'legs', 'leg-press', {}],
  [5, 'Жим ногами сидячи', 'legs', 'single', 'seated-leg-press', { hidden: true }],
  [6, 'Зведення ніг у тренажері', 'legs', 'single', 'hip-adduction', {}],
  [7, 'Згинання ніг лежачи на тренажері', 'legs', 'single', 'leg-curl', {
    adjustments: () => [V3_POS('lever', 'Важіль'), V3_POS('roller', 'Валік')],
  }],
  [8, 'Присідання в тренажері «Гак-машина»', 'legs', 'legs', 'hack-squat', {}],
  [9, 'Розведення ніг у тренажері', 'legs', 'single', 'hip-abduction', {}],
  [10, 'Розгинання ніг у тренажері', 'legs', 'single', 'leg-extension', {
    adjustments: () => [V3_POS('roller', 'Валік'), V3_POS('tilt', 'Нахил'), V3_POS('backrest', 'Спинка (вперед-назад)')],
  }],
  [12, 'Відведення рук у тренажері сидячи', 'shoulders', 'single', 'lateral-raise', { adjustments: () => [V3_SEAT()] }],
  [13, 'Жим у блоці', 'shoulders', 'single', 'cable-shoulder-press', { hidden: true }],
  [14, 'Жим у тренажері сидячи', 'shoulders', 'perHand', 'plate-shoulder-press', {
    adjustments: () => [V4_L_GRIPS(), V3_SEAT()],
  }],
  [15, 'Ротація на прес', 'abs', 'single', 'ab-station', {
    name: 'Прес',
    exercises: [{ id: 'eq-15-a', name: 'Ротація на прес' }, { id: 'eq-15-b', name: 'Скручування на прес' }],
  }],
  [17, 'Віджимання в гравітроні', 'arms', 'single', 'assisted-dip', { rare: true }],
  [18, 'Жим на трицепс', 'arms', 'single', 'triceps-press', {}],
  [19, 'Згинання рук у блоці', 'arms', 'single', 'cable-curl', { rare: true }],
  [20, 'Підтягування в гравітроні', 'arms', 'single', 'assisted-pullup', { rare: true }],
  [21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand', 'lever-pulldown', {
    adjustments: () => [V4_L_GRIPS(), V3_POS('roller', 'Притискний валік')],
  }],
  [22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand', 'lever-row', {
    adjustments: () => [V3_SEAT(), V3_THREE_GRIPS()],
  }],
  [23, 'Розгинання в блоці', 'back', 'single', 'cable-extension', { hidden: true }],
  [24, 'Тяга в блоці', 'back', 'single', 'cable-pull', {}],
  [25, 'Тяга вертикального блоку', 'back', 'single', 'lat-pulldown', {
    adjustments: () => [V3_HANDLE(), V3_POS('roller', 'Притискний валік')],
  }],
  [26, 'Тяга горизонтального блоку', 'back', 'single', 'low-row', { adjustments: () => [V3_HANDLE()] }],
];

function seedV4() {
  const list = SITE_V4.map(([no, siteName, group, weightMode, schemeId, sp]) => {
    const id = `eq-${pad2(no)}`;
    return {
      id,
      name: sp.name || siteName,
      siteName,
      siteNo: no,
      group,
      weightMode,
      exercises: sp.exercises ? sp.exercises.map((x) => ({ ...x })) : [{ id: `${id}-a`, name: siteName }],
      adjustments: sp.adjustments ? sp.adjustments() : [],
      schemeId,
      ...(sp.hidden ? { hidden: true } : {}),
      ...(sp.rare ? { rare: true } : {}),
      catalogVersion: 4,
      updatedAt: 0,
    };
  });
  for (const [slug, name] of DUMBBELLS_V3) {
    list.push(extra(`eq-db-${slug}`, name, 'dumbbells', 'perHand', [name], `db-${slug}`, 4));
  }
  list.push(
    extra('eq-bar', 'Турнік', 'bar', 'bodyweight', ['Підтягування'], 'pullup-bar', 4, [V4_BAR_GRIPS()]),
    extra('eq-cardio', 'Кардіо', 'cardio', 'cardio', ['Бігова доріжка', 'Велотренажер', 'Еліпс'], 'cardio', 4),
  );
  return list;
}

// --- каталог версії 3: база для оновлення 3 → 6 ----------------------------------------
// Не міняти: точна копія того, що засівала версія 3 (а не похідна від seedEquipment).

const V3_POS = (id, label) => ({ id, label, kind: 'positions', count: 5, approx: true });
const V3_SEAT = () => V3_POS('seat', 'Висота сидіння');
const V3_TWO_GRIPS = (a, b) => ({
  id: 'grip-pos', label: 'Позиція ручки', kind: 'options', approx: true,
  options: [{ id: 'pos-1', label: a }, { id: 'pos-2', label: b }],
});
const V3_THREE_GRIPS = () => ({
  id: 'grip', label: 'Хват', kind: 'options',
  options: [
    { id: 'green', label: 'Верх', color: '#2e9d4f' },
    { id: 'red', label: 'Вигин', color: '#d63b3b' },
    { id: 'orange', label: 'Низ', color: '#f08a1c' },
  ],
});
const V3_HANDLE = () => ({
  id: 'handle', label: 'Ручка', kind: 'options',
  options: [
    { id: 'v-bar', label: 'V-подібна' }, { id: 'rope', label: 'Канат' },
    { id: 'd-handle', label: 'Одинарна D-ручка' }, { id: 'short-bar', label: 'Коротка пряма' },
    { id: 'long-bar', label: 'Довга пряма' },
  ],
});

// [№, назва з сайту, група, тип ваги, schemeId, особливе {name, exercises, adjustments, hidden, rare}]
const SITE_V3 = [
  [1, 'Жим у блоці', 'chest', 'single', 'cable-chest-press', { hidden: true }],
  [2, 'Жим у тренажері', 'chest', 'perHand', 'plate-chest-press', { adjustments: () => [V3_SEAT()] }],
  [3, 'Зведення рук у тренажері', 'chest', 'single', 'butterfly', {
    name: 'Метелик',
    exercises: [{ id: 'eq-03-a', name: 'Зведення рук' }, { id: 'eq-03-b', name: 'Відведення рук назад' }],
    adjustments: () => [V3_POS('handles-pos', 'Позиція ручок'), V3_SEAT()],
  }],
  [4, 'Жим ногами лежачи', 'legs', 'perHand', 'leg-press', {}],
  [5, 'Жим ногами сидячи', 'legs', 'single', 'seated-leg-press', { hidden: true }],
  [6, 'Зведення ніг у тренажері', 'legs', 'single', 'hip-adduction', {}],
  [7, 'Згинання ніг лежачи на тренажері', 'legs', 'single', 'leg-curl', {
    adjustments: () => [V3_POS('roller', 'Позиція валика')],
  }],
  [8, 'Присідання в тренажері «Гак-машина»', 'legs', 'perHand', 'hack-squat', {}],
  [9, 'Розведення ніг у тренажері', 'legs', 'single', 'hip-abduction', {}],
  [10, 'Розгинання ніг у тренажері', 'legs', 'single', 'leg-extension', {
    adjustments: () => [V3_POS('roller', 'Валік'), V3_POS('tilt', 'Нахил'), V3_POS('backrest', 'Спинка (вперед-назад)')],
  }],
  [12, 'Відведення рук у тренажері сидячи', 'shoulders', 'single', 'lateral-raise', { adjustments: () => [V3_SEAT()] }],
  [13, 'Жим у блоці', 'shoulders', 'single', 'cable-shoulder-press', { hidden: true }],
  [14, 'Жим у тренажері сидячи', 'shoulders', 'perHand', 'plate-shoulder-press', {
    adjustments: () => [V3_TWO_GRIPS('Позиція 1', 'Позиція 2'), V3_SEAT()],
  }],
  [15, 'Ротація на прес', 'abs', 'single', 'ab-station', {
    name: 'Прес',
    exercises: [{ id: 'eq-15-a', name: 'Ротація на прес' }, { id: 'eq-15-b', name: 'Скручування на прес' }],
  }],
  [17, 'Віджимання в гравітроні', 'arms', 'single', 'assisted-dip', { rare: true }],
  [18, 'Жим на трицепс', 'arms', 'single', 'triceps-press', {}],
  [19, 'Згинання рук у блоці', 'arms', 'single', 'cable-curl', { rare: true }],
  [20, 'Підтягування в гравітроні', 'arms', 'single', 'assisted-pullup', { rare: true }],
  [21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand', 'lever-pulldown', {
    adjustments: () => [V3_TWO_GRIPS('Ширше', 'Вужче'), V3_POS('roller', 'Притискний валік')],
  }],
  [22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand', 'lever-row', {
    adjustments: () => [V3_SEAT(), V3_THREE_GRIPS()],
  }],
  [23, 'Розгинання в блоці', 'back', 'single', 'cable-extension', { hidden: true }],
  [24, 'Тяга в блоці', 'back', 'single', 'cable-pull', {}],
  [25, 'Тяга вертикального блоку', 'back', 'single', 'lat-pulldown', {
    adjustments: () => [V3_HANDLE(), V3_POS('roller', 'Притискний валік')],
  }],
  [26, 'Тяга горизонтального блоку', 'back', 'single', 'low-row', { adjustments: () => [V3_HANDLE()] }],
];

const DUMBBELLS_V3 = [
  ['curl', 'Біцепс стоячи'], ['bench-curl', 'Біцепс сидячи на лаві'], ['hammer', 'Молотки'],
  ['lateral', 'Махи в сторони'], ['front', 'Підйом перед собою'], ['press', 'Жим гантелей лежачи'],
  ['fly', 'Розведення гантелей лежачи'], ['seated-press', 'Жим гантелей сидячи'],
  ['row', 'Тяга гантелі в нахилі'], ['overhead', 'Розгинання з-за голови'],
  ['lunge', 'Випади з гантелями'], ['squat', 'Присідання з гантеллю'],
];

function seedV3() {
  const list = SITE_V3.map(([no, siteName, group, weightMode, schemeId, sp]) => {
    const id = `eq-${pad2(no)}`;
    return {
      id,
      name: sp.name || siteName,
      siteName,
      siteNo: no,
      group,
      weightMode,
      exercises: sp.exercises ? sp.exercises.map((x) => ({ ...x })) : [{ id: `${id}-a`, name: siteName }],
      adjustments: sp.adjustments ? sp.adjustments() : [],
      schemeId,
      ...(sp.hidden ? { hidden: true } : {}),
      ...(sp.rare ? { rare: true } : {}),
      catalogVersion: 3,
      updatedAt: 0,
    };
  });
  for (const [slug, name] of DUMBBELLS_V3) {
    list.push(extra(`eq-db-${slug}`, name, 'dumbbells', 'perHand', [name], `db-${slug}`, 3));
  }
  list.push(
    extra('eq-bar', 'Турнік', 'bar', 'bodyweight', ['Підтягування'], null, 3),
    extra('eq-cardio', 'Кардіо', 'cardio', 'cardio', ['Бігова доріжка', 'Велотренажер', 'Еліпс'], 'cardio', 3),
  );
  return list;
}

// --- каталог версії 2: база для оновлення 2 → 6 ----------------------------------------
// Версія 2 = версія 3, але кардіо ще без схеми.
function seedV2() {
  return seedV3().map((e) => (e.id === 'eq-cardio'
    ? { ...e, schemeId: null, catalogVersion: 2 }
    : { ...e, catalogVersion: 2 }));
}

// --- каталог версії 1: база для оновлення («що тренер не змінював») ----------------------
// Не міняти: це точна копія того, що засівала перша версія програми.

const SITE_V1 = [
  [1, 'Жим у блоці', 'chest', 'single'],
  [2, 'Жим у тренажері', 'chest', 'perHand'],
  [3, 'Зведення рук у тренажері', 'chest', 'single'],
  [4, 'Жим ногами лежачи', 'legs', 'perHand'],
  [5, 'Жим ногами сидячи', 'legs', 'single'],
  [6, 'Зведення ніг у тренажері', 'legs', 'single'],
  [7, 'Згинання ніг лежачи на тренажері', 'legs', 'single'],
  [8, 'Присідання в тренажері «Гак-машина»', 'legs', 'perHand'],
  [9, 'Розведення ніг у тренажері', 'legs', 'single'],
  [10, 'Розгинання ніг у тренажері', 'legs', 'single'],
  [12, 'Відведення рук у тренажері сидячи', 'shoulders', 'single'],
  [13, 'Жим у блоці', 'shoulders', 'single'],
  [14, 'Жим у тренажері сидячи', 'shoulders', 'perHand'],
  [15, 'Ротація на прес', 'abs', 'single'],
  [16, 'Скручування на прес', 'abs', 'single'],
  [17, 'Віджимання в гравітроні', 'arms', 'single'],
  [18, 'Жим на трицепс', 'arms', 'single'],
  [19, 'Згинання рук у блоці', 'arms', 'single'],
  [20, 'Підтягування в гравітроні', 'arms', 'single'],
  [21, 'Вертикальна тяга в силовому тренажері', 'back', 'perHand'],
  [22, 'Горизонтальна тяга у силовому тренажері', 'back', 'perHand'],
  [23, 'Розгинання в блоці', 'back', 'single'],
  [24, 'Тяга в блоці', 'back', 'single'],
  [25, 'Тяга вертикального блоку', 'back', 'single'],
  [26, 'Тяга горизонтального блоку', 'back', 'single'],
];

const WITH_HANDLE_V1 = new Set([18, 19, 23, 24, 25, 26]);

const SPECIAL_V1 = {
  3: {
    name: 'Метелик',
    schemeId: 'butterfly',
    exercises: [
      { id: 'eq-03-a', name: 'Зведення рук' },
      { id: 'eq-03-b', name: 'Відведення рук назад' },
    ],
    adjustments: () => [
      { id: 'handles-pos', label: 'Позиція ручок', kind: 'positions', count: 5, approx: true },
      { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5, approx: true },
    ],
  },
  21: {
    schemeId: 'lever-pulldown',
    adjustments: () => [
      { id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5, approx: true, unknown: true },
      threeGrips(),
    ],
  },
  26: { schemeId: 'low-row' },
};

function seedV1() {
  const list = SITE_V1.map(([no, siteName, group, weightMode]) => {
    const id = `eq-${pad2(no)}`;
    const sp = SPECIAL_V1[no] || {};
    const adjustments = sp.adjustments ? sp.adjustments() : [];
    if (WITH_HANDLE_V1.has(no)) adjustments.push(V3_HANDLE());
    return {
      id,
      name: sp.name || siteName,
      siteName,
      siteNo: no,
      group,
      weightMode,
      exercises: sp.exercises ? sp.exercises.map((x) => ({ ...x })) : [{ id: `${id}-a`, name: siteName }],
      adjustments,
      schemeId: sp.schemeId || null,
      updatedAt: 0,
    };
  });
  list.push(
    extra('eq-dumbbells', 'Гантелі', 'dumbbells', 'perHand', ['Вправа з гантелями'], null),
    extra('eq-bar', 'Турнік', 'bar', 'bodyweight', ['Підтягування'], null),
    extra('eq-cardio', 'Кардіо', 'cardio', 'cardio', ['Бігова доріжка', 'Велотренажер', 'Еліпс'], null),
  );
  return list;
}
