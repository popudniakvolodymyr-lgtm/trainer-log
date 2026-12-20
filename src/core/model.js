// Модель даних: форма сутностей, перевірка і форматування підходів.
// Чистий модуль: без DOM, IndexedDB, window, navigator.
//
// Усі сутності мають: id (uuid рядок), updatedAt (мс), deleted (bool, опц.)
// Client     { id, name, updatedAt, deleted? }
// Equipment  { id, name, siteName|null, siteNo|null, group, weightMode, exercises: Exercise[],
//              adjustments: Adjustment[], schemeId|null, step?, hidden?, rare?, retired?, custom?,
//              catalogVersion?, updatedAt, deleted? }
//   rare — у меню в кінці групи, сірим; retired — прибраний з каталогу (у меню лише з записами);
//   catalogVersion — до якої версії каталогу запис уже оновлено (catalog.upgradeEquipment).
//   step — явний крок ваги тренажера (кг; штанга 2,5, кросовер 5), інакше weightStep визначає за типом.
// Exercise   { id, name, weightMode?, deleted? } — weightMode вправи (кросовер: Л/П і одна вага на одному
//            тренажері); немає — тип тренажера (exerciseWeightMode).
// Adjustment { id, label, kind: 'positions'|'options', count?, options?: [{id,label,color?}],
//              approx?: bool, unknown?: bool, deleted? }
// Session    { id, clientId, equipmentId, exerciseId, date:'YYYY-MM-DD', sets: Set[], createdAt?, updatedAt, deleted? }
//            createdAt (мс) — час першого підходу: порядок вправ дня у «Сьогодні» й «Календарі»; у старих
//            записів його немає, поки їх не поправлять.
// Set        single: { reps, weight } · perHand: { reps, left, right }
//            legs: { reps, weight, leg: null|'left'|'right' } (null — дві ноги, загальна вага на платформі;
//                  старі записи цих тренажерів у вигляді perHand { reps, left, right } читаються як були)
//            bodyweight: { reps, extra|null } · cardio: { minutes, km|null, kcal|null }
//            + необов'язково для всіх: adj: {[adjustmentId]: optionId} — вибір регулювань-варіантів
//              (ручка, хват, стійка) на момент підходу; feel: 1..5 — як пройшов (FEELS).
// Setting    { id: `${clientId}|${exerciseId}|${adjustmentId}`, clientId, equipmentId, exerciseId,
//              adjustmentId, value, updatedAt, by:'trainer'|'client' }
// Measurement { id, clientId, date, values } — заміри клієнта, див. src/core/measure.js.
// Meta       { role, deviceId, clientId, trainerName, lastBackupAt, aliases, catalogVersion? }

export function uuid() {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const pad = (n) => String(n).padStart(2, '0');

/** Локальна дата телефона як 'YYYY-MM-DD'. */
export function today(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** id групи → українська назва; порядок ключів = порядок у меню. */
export const GROUPS = Object.freeze({
  chest: 'Груди',
  legs: 'Ноги',
  shoulders: 'Плечі',
  abs: 'Прес',
  arms: 'Руки',
  back: 'Спина',
  dumbbells: 'Гантелі',
  barbell: 'Штанга',
  bar: 'Турнік',
  cardio: 'Кардіо',
});

/** id типу ваги → українська назва. */
export const WEIGHT_MODES = Object.freeze({
  single: 'Одна вага',
  perHand: 'Окремо ліва і права рука',
  legs: 'Дві ноги / одна нога',
  bodyweight: 'Власна вага (+ додаткова)',
  cardio: 'Кардіо (час, дистанція)',
});

/** «Як пройшов підхід» (Set.feel): значення 1..5 від «Дуже легко» до «Дуже важко». */
export const FEELS = Object.freeze([
  Object.freeze({ value: 1, emoji: '🥱', label: 'Дуже легко' }),
  Object.freeze({ value: 2, emoji: '🙂', label: 'Легко' }),
  Object.freeze({ value: 3, emoji: '😐', label: 'Нормально' }),
  Object.freeze({ value: 4, emoji: '😣', label: 'Важко' }),
  Object.freeze({ value: 5, emoji: '😤', label: 'Дуже важко' }),
]);

/** Смайлик за значенням feel або null. */
export function feelOf(value) {
  return FEELS.find((f) => f.value === value) || null;
}

/**
 * Тип ваги вправи: власний weightMode вправи (кросовер: зведення — Л/П, тяга каната — одна вага),
 * інакше — тренажера. Усі місця, що працюють з підходами вправи, беруть тип звідси.
 */
export function exerciseWeightMode(equipment, exerciseId) {
  if (!equipment) return 'single';
  const ex = (equipment.exercises || []).find((x) => x && x.id === exerciseId);
  if (ex && Object.hasOwn(WEIGHT_MODES, ex.weightMode || '')) return ex.weightMode;
  return equipment.weightMode;
}

/** Регулювання тренажера, вибір яких пишеться в підхід (варіанти: ручка, хват, стійка), без прибраних. */
export function choiceAdjustments(equipment) {
  return ((equipment && equipment.adjustments) || []).filter((a) => a && a.kind === 'options' && !a.deleted);
}

// --- розбір чисел ----------------------------------------------------------

const EMPTY = Symbol('empty');
const BAD = Symbol('bad');

function parseNumber(raw) {
  if (raw === null || raw === undefined) return EMPTY;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : BAD;
  const s = String(raw).trim().replace(/\s+/g, '').replace(',', '.');
  if (s === '') return EMPTY;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(s)) return BAD;
  return Number(s);
}

// Кожна перевірка повертає [значення, текст помилки|null].
function reps(raw, emptyText = 'Вкажіть кількість повторень') {
  const n = parseNumber(raw);
  if (n === EMPTY) return [null, emptyText];
  if (n === BAD) return [null, 'Введіть число'];
  if (!Number.isInteger(n)) return [null, 'Лише ціле число'];
  if (n <= 0) return [null, 'Має бути більше 0'];
  if (n > 10000) return [null, 'Забагато — перевірте число'];
  return [n, null];
}

function amount(raw, { required, emptyText = 'Вкажіть вагу', integer = false, max = 100000 }) {
  const n = parseNumber(raw);
  if (n === EMPTY) return required ? [null, emptyText] : [null, null];
  if (n === BAD) return [null, 'Введіть число'];
  if (n < 0) return [null, 'Не може бути від\'ємним'];
  if (integer && !Number.isInteger(n)) return [null, 'Лише ціле число'];
  if (n > max) return [null, 'Забагато — перевірте число'];
  return [Math.round(n * 1000) / 1000, null];
}

function positive(raw, emptyText) {
  const [n, err] = amount(raw, { required: true, emptyText });
  if (err) return [null, err];
  if (n <= 0) return [null, 'Має бути більше 0'];
  return [n, null];
}

/** Яка нога: порожньо — дві ноги (null), інакше 'left' | 'right'. */
function legSide(raw) {
  if (raw === null || raw === undefined || raw === '') return [null, null];
  if (raw === 'left' || raw === 'right') return [raw, null];
  return [null, 'Виберіть ліву або праву ногу'];
}

/** Підхід записано до перемикача «Дві ноги / Одна нога» або переходу на загальну вагу (як «ліва/права рука»). */
export function isLegacyHandsSet(set) {
  return !!set && set.weight === undefined && (set.left !== undefined || set.right !== undefined);
}

/** Сума ваги лівої й правої сторони для старого запису «Л/П» у тренажері, що перейшов на загальну вагу. */
export function legacyHandsTotal(set) {
  return Math.round(((Number(set.left) || 0) + (Number(set.right) || 0)) * 1000) / 1000;
}

const FIELDS = {
  single: (r) => ({
    reps: reps(r.reps),
    weight: amount(r.weight, { required: true, max: 2000 }),
  }),
  perHand: (r) => ({
    reps: reps(r.reps),
    left: amount(r.left, { required: true, emptyText: 'Вкажіть вагу лівої руки', max: 1000 }),
    right: amount(r.right, { required: true, emptyText: 'Вкажіть вагу правої руки', max: 1000 }),
  }),
  legs: (r) => ({
    reps: reps(r.reps),
    weight: amount(r.weight, { required: true, max: 2000 }),
    leg: legSide(r.leg),
  }),
  bodyweight: (r) => ({
    reps: reps(r.reps),
    extra: amount(r.extra, { required: false, max: 1000 }),
  }),
  cardio: (r) => ({
    minutes: positive(r.minutes, 'Вкажіть тривалість у хвилинах'),
    km: amount(r.km, { required: false, max: 1000 }),
    kcal: amount(r.kcal, { required: false, integer: true, max: 100000 }),
  }),
};

// Поля ваги, до яких застосовується крок тренажера.
const STEP_FIELDS = { single: ['weight'], perHand: ['left', 'right'], legs: ['weight'] };

/** Текст підказки, коли вага не кратна кроку. */
export function stepText(step) {
  if (step === 5) return 'На блоці вага кроком 5 кг';
  if (step === 2.5) return 'На дисках вага кроком 2,5 кг';
  return `Вага кроком ${formatNumber(step)} кг`;
}

const isMultiple = (n, step) => Math.abs(n / step - Math.round(n / step)) < 1e-9;

/**
 * Крок ваги тренажера: явний equipment.step (штанга 2,5, кросовер 5 — і для Л/П), інакше
 * 5 — блок зі шпилькою (single), 2.5 — диски (perHand тренажер, штанга),
 * null — без обмеження (гантелі, турнік, кардіо).
 */
export function weightStep(equipment) {
  if (!equipment) return null;
  const own = Number(equipment.step);
  if (Number.isFinite(own) && own > 0) return own;
  if (equipment.group === 'dumbbells') return null;
  if (equipment.group === 'barbell') return 2.5;
  if (equipment.weightMode === 'single') return 5;
  if (equipment.weightMode === 'perHand' || equipment.weightMode === 'legs') return 2.5;
  return null;
}

// id регулювань і варіантів — як у файлі обміну (sync): латиниця, цифри, «-», «_».
const CHOICE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * Вибір регулювань-варіантів у підході. Невідоме відкидається (не помилка — підхід зберігається):
 * не id-рядок; з adjustments — не регулювання-варіант цього тренажера (позиції в підхід не пишуться)
 * або варіанта в ньому немає. Прибране тренером (deleted) лишається — правка старого підходу.
 * → { [adjustmentId]: optionId } | null (нічого не вибрано)
 */
function cleanChoices(adj, adjustments) {
  if (!isPlainObject(adj)) return null;
  const byId = Array.isArray(adjustments) ? new Map(adjustments.filter(Boolean).map((a) => [a.id, a])) : null;
  const out = {};
  for (const [id, value] of Object.entries(adj)) {
    if (!CHOICE_ID.test(id) || typeof value !== 'string' || !CHOICE_ID.test(value)) continue;
    if (byId) {
      const a = byId.get(id);
      if (!a || a.kind !== 'options' || !(a.options || []).some((o) => o && o.id === value)) continue;
    }
    out[id] = value;
  }
  return Object.keys(out).length ? out : null;
}

/** «Як пройшов підхід»: 1..5 (число або рядок з кнопки); інше — null (не зберігається). */
function cleanFeel(raw) {
  const n = typeof raw === 'string' && /^\d$/.test(raw.trim()) ? Number(raw.trim()) : raw;
  return feelOf(n) ? n : null;
}

/**
 * Перевіряє введений підхід. Приймає рядки з комою або крапкою.
 * opts.step — крок ваги тренажера (weightStep); вага не кратна кроку → підказка.
 * opts.adjustments — регулювання тренажера: raw.adj лишає лише вибір їхніх варіантів.
 * raw.adj / raw.feel необов'язкові; невідоме в них відкидається, порожнє — поля в підході немає.
 * → {ok:true, set} | {ok:false, errors:{field: 'текст'}}
 */
export function validateSet(weightMode, raw = {}, { step = null, adjustments = null } = {}) {
  const fields = FIELDS[weightMode];
  if (!fields) return { ok: false, errors: { _: 'Невідомий тип тренажера' } };
  const checked = fields(raw || {});
  if (step > 0) {
    for (const key of STEP_FIELDS[weightMode] || []) {
      const [value, err] = checked[key];
      if (!err && value !== null && !isMultiple(value, step)) checked[key] = [null, stepText(step)];
    }
  }
  const set = {};
  const errors = {};
  for (const [key, [value, err]] of Object.entries(checked)) {
    if (err) errors[key] = err;
    else set[key] = value;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const adj = cleanChoices((raw || {}).adj, adjustments);
  if (adj) set.adj = adj;
  const feel = cleanFeel((raw || {}).feel);
  if (feel) set.feel = feel;
  return { ok: true, set };
}

/** Число українською: кома замість крапки, без зайвих нулів. */
export function formatNumber(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '';
  return String(Math.round(Number(n) * 100) / 100).replace('.', ',');
}

/**
 * '10 × 40 кг' | '10 × Л 20 / П 22,5 кг' | '12 повт.' | '6 × +7,5 кг' | '30 хв · 5 км'
 * | legs: '10 × 120 кг' (дві ноги) | '10 × 60 кг · ліва нога'
 */
export function formatSet(weightMode, set) {
  if (!set) return '';
  const f = formatNumber;
  switch (weightMode) {
    case 'single':
      if (isLegacyHandsSet(set)) return `${set.reps} × ${f(legacyHandsTotal(set))} кг`;
      return `${set.reps} × ${f(set.weight)} кг`;
    case 'perHand':
      return `${set.reps} × Л ${f(set.left)} / П ${f(set.right)} кг`;
    case 'legs': {
      if (isLegacyHandsSet(set)) return formatSet('perHand', set);
      const side = set.leg === 'left' ? ' · ліва нога' : set.leg === 'right' ? ' · права нога' : '';
      return `${set.reps} × ${f(set.weight)} кг${side}`;
    }
    case 'bodyweight':
      return set.extra ? `${set.reps} × +${f(set.extra)} кг` : `${set.reps} повт.`;
    case 'cardio': {
      const parts = [`${f(set.minutes)} хв`];
      if (set.km !== null && set.km !== undefined) parts.push(`${f(set.km)} км`);
      if (set.kcal !== null && set.kcal !== undefined) parts.push(`${f(set.kcal)} ккал`);
      return parts.join(' · ');
    }
    default:
      return '';
  }
}

/**
 * Назви вибраних у підході варіантів — у порядку регулювань тренажера. Регулювання, яке тренер
 * прибрав (deleted), — з назвою (підхід так і зроблено); варіанта чи регулювання вже немає — пропуск.
 */
export function choiceLabels(equipment, adj) {
  if (!isPlainObject(adj)) return [];
  const out = [];
  for (const a of (equipment && equipment.adjustments) || []) {
    if (!a || a.kind !== 'options' || typeof adj[a.id] !== 'string') continue;
    const o = (a.options || []).find((x) => x && x.id === adj[a.id]);
    if (o && o.label) out.push(o.label);
  }
  return out;
}

/**
 * Рядок підходу для «Історії», «Сьогодні» і «Календаря» (одна функція на всі три):
 * '10 × 40 кг · Канат · 😣' — вага за типом вправи, назви вибраних варіантів, смайлик.
 * Старий підхід без вибору — як formatSet. Невідомий тренажер — як одна вага.
 */
export function formatSetLine(equipment, exerciseId, set) {
  if (!set) return '';
  const mode = equipment ? exerciseWeightMode(equipment, exerciseId) : 'single';
  const parts = [set.warmup ? 'Розминка' : null, formatSet(mode, set), ...choiceLabels(equipment, set.adj)];
  const feel = feelOf(set.feel);
  if (feel) parts.push(feel.emoji);
  return parts.filter(Boolean).join(' · ');
}

/** '2026-10-17' → '17.10.2026' */
export function formatDate(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return String(date || '');
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/**
 * Що зникне з телефона при «Змінити роль» (W7): живі клієнти (у клієнта — крім своєї картки),
 * підходи, налаштування, заміри і тренажери, змінені на цьому телефоні (updatedAt > 0).
 * state = { clients, sessions, settings, equipment, measurements }, meta = { role, clientId }
 * → { clients, sessions, settings, equipment, measurements } (кількості)
 */
export function localRecordCounts(state = {}, meta = {}) {
  const live = (list) => (list || []).filter((x) => x && !x.deleted);
  const own = meta && meta.role === 'client' ? meta.clientId : null;
  return {
    clients: live(state.clients).filter((c) => c.id !== own).length,
    sessions: live(state.sessions).length,
    settings: live(state.settings).length,
    equipment: live(state.equipment).filter((e) => (e.updatedAt || 0) > 0).length,
    measurements: live(state.measurements).length,
    programs: Object.keys(meta.programs || {}).length,
    goals: Object.values(meta.goals || {}).reduce((n, p) => n + (p?.items?.length || 0), 0),
    alternatives: Object.values(meta.alternatives || {}).reduce((n, p) => n + Object.keys(p?.rules || {}).length, 0),
    favorites: Object.values(meta.gym || {}).reduce((n, p) =>
      n + (p?.favorites?.length || 0) + (p?.favoriteExercises?.length || 0), 0),
    gym: Object.keys(meta.gym || {}).length,
  };
}

/** Чи є на телефоні записи, які «Змінити роль» прибере. */
export function hasLocalRecords(state, meta) {
  return Object.values(localRecordCounts(state, meta)).some((n) => n > 0);
}

/** id налаштування клієнта для вправи й регулювання. */
export function settingId(clientId, exerciseId, adjustmentId) {
  return `${clientId}|${exerciseId}|${adjustmentId}`;
}
