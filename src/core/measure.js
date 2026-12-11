// Заміри клієнта: склад тіла (звіт аналізатора Accuniq у залі) й обхвати сантиметровою стрічкою.
// Чистий модуль: без DOM, IndexedDB, window, navigator.
//
// Measurement { id: measurementId(clientId, date), clientId, date:'YYYY-MM-DD',
//               values: {[metricId]: число}, updatedAt, deleted? }
// Один замір на клієнта й дату: id детермінований, тож той самий день з двох телефонів — один запис
// (перемагає пізніша правка, як і всюди). Порожніх замірів немає — без жодного значення не зберігається.
//
// Набір показників «Склад тіла» — попередній: рядки, які є у звітах Accuniq за описом виробника.
// Звірити з аркушем із залу й поправити тут; нові показники додаються в кінець групи, id не міняти.

import { formatNumber } from './model.js';
import { COLORS, dateToT } from './chartdata.js';

export const MEASURE_GROUPS = Object.freeze({
  body: 'Склад тіла',
  girth: 'Обхвати',
});

/** max — межа здорового глузду для перевірки введення (одруківка на кшталт 824 замість 82,4). */
export const METRICS = Object.freeze([
  Object.freeze({ id: 'weight', label: 'Вага', unit: 'кг', group: 'body', max: 400 }),
  Object.freeze({ id: 'fat-pct', label: 'Жир', unit: '%', group: 'body', max: 80 }),
  Object.freeze({ id: 'fat-mass', label: 'Жирова маса', unit: 'кг', group: 'body', max: 300 }),
  Object.freeze({ id: 'muscle', label: 'Скелетні м\'язи', unit: 'кг', group: 'body', max: 150 }),
  Object.freeze({ id: 'water', label: 'Вода', unit: 'л', group: 'body', max: 150 }),
  Object.freeze({ id: 'protein', label: 'Білок', unit: 'кг', group: 'body', max: 60 }),
  Object.freeze({ id: 'mineral', label: 'Мінерали', unit: 'кг', group: 'body', max: 20 }),
  Object.freeze({ id: 'bmi', label: 'ІМТ', unit: '', group: 'body', max: 100 }),
  Object.freeze({ id: 'chest', label: 'Груди', unit: 'см', group: 'girth', max: 300 }),
  Object.freeze({ id: 'waist', label: 'Талія', unit: 'см', group: 'girth', max: 300 }),
  Object.freeze({ id: 'hips', label: 'Сідниці', unit: 'см', group: 'girth', max: 300 }),
  Object.freeze({ id: 'thigh', label: 'Стегно', unit: 'см', group: 'girth', max: 200 }),
  Object.freeze({ id: 'arm', label: 'Біцепс', unit: 'см', group: 'girth', max: 100 }),
]);

const BY_ID = new Map(METRICS.map((m) => [m.id, m]));
export const metricOf = (id) => BY_ID.get(id) || null;

const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** id заміру клієнта на дату. */
export function measurementId(clientId, date) {
  return `m-${clientId}-${date}`;
}

/** '82,4' | '82.4' | 82.4 → число; порожнє → null; не число → NaN. */
function toNumber(raw) {
  if (isNum(raw)) return raw;
  const s = String(raw ?? '').trim().replace(/\s+/g, '').replace(',', '.');
  if (!s) return null;
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

/**
 * Перевіряє введене у форму. raw = {[metricId]: 'рядок'|число}; порожні поля пропускаються.
 * → { ok:true, values:{[metricId]: число} } | { ok:false, errors:{[metricId]: 'текст'}, empty?: true }
 *   empty — не вписано жодного значення.
 */
export function validateValues(raw = {}) {
  const values = {};
  const errors = {};
  for (const m of METRICS) {
    const n = toNumber(raw[m.id]);
    if (n === null) continue;
    if (Number.isNaN(n)) errors[m.id] = 'Впишіть число, наприклад 82,4';
    else if (n <= 0) errors[m.id] = 'Має бути більше нуля';
    else if (n > m.max) errors[m.id] = `Забагато — перевірте число (до ${formatNumber(m.max)})`;
    else values[m.id] = Math.round(n * 100) / 100;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (!Object.keys(values).length) return { ok: false, errors: {}, empty: true };
  return { ok: true, values };
}

/** 'YYYY-MM-DD' — справжня дата не пізніше todayStr → вона сама, інакше null. */
export function validMeasureDate(raw, todayStr) {
  if (typeof raw !== 'string' || !DATE_RE.test(raw)) return null;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return null;
  return raw <= todayStr ? raw : null;
}

/** Чи придатний запис заміру (для файлу обміну): дата, клієнт, id і числові значення. */
export function isMeasurement(x) {
  if (!isObj(x) || typeof x.clientId !== 'string' || !x.clientId) return false;
  if (typeof x.date !== 'string' || !DATE_RE.test(x.date)) return false;
  if (x.id !== measurementId(x.clientId, x.date)) return false;
  if (x.deleted && x.values === undefined) return true;
  if (!isObj(x.values)) return false;
  return Object.entries(x.values).every(([k, v]) => /^[a-z][a-z0-9-]{0,31}$/.test(k) && isNum(v) && v > 0 && v < 100000);
}

/** '82,4 кг' | '24,1' (ІМТ без одиниці). */
export function formatValue(metricId, value) {
  const m = metricOf(metricId);
  const n = formatNumber(value);
  return m && m.unit ? `${n} ${m.unit}` : n;
}

/** '−0,6' | '+1,2' | '' (без змін або немає з чим порівняти). */
export function formatDelta(delta) {
  if (!isNum(delta) || Math.abs(delta) < 0.005) return '';
  return `${delta > 0 ? '+' : '−'}${formatNumber(Math.abs(delta))}`;
}

const live = (list) => (list || []).filter((m) => m && !m.deleted && isObj(m.values) && DATE_RE.test(String(m.date || '')));

/** Живі заміри від нових до старих. */
export function sortMeasurements(measurements) {
  return live(measurements).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.updatedAt || 0) - (a.updatedAt || 0)));
}

/** Показники, для яких є хоч одне значення, — у порядку METRICS. */
export function metricsWithData(measurements) {
  const seen = new Set();
  for (const m of live(measurements)) for (const [k, v] of Object.entries(m.values)) if (isNum(v)) seen.add(k);
  return METRICS.filter((m) => seen.has(m.id)).map((m) => m.id);
}

/**
 * Рядки заміру для списку: показники зі значенням (у порядку METRICS) і зміна проти попереднього заміру,
 * де цей показник був. → [{ id, label, group, text, delta: число|null, deltaText }]
 */
export function measureRows(measurement, measurements) {
  const older = sortMeasurements(measurements).filter((m) => m.date < measurement.date);
  return METRICS.filter((m) => isNum(measurement.values[m.id])).map((m) => {
    const prev = older.find((o) => isNum(o.values[m.id]));
    const delta = prev ? Math.round((measurement.values[m.id] - prev.values[m.id]) * 100) / 100 : null;
    return {
      id: m.id, label: m.label, group: m.group, text: formatValue(m.id, measurement.values[m.id]),
      delta, deltaText: formatDelta(delta),
    };
  });
}

/** Дані графіка одного показника в форматі chartSeries: точка на кожен замір, де він є. */
export function measureSeries(metricId, measurements) {
  const m = metricOf(metricId);
  if (!m) return { series: [], yUnit: '' };
  const points = live(measurements)
    .filter((x) => isNum(x.values[metricId]) && dateToT(x.date) !== null)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((x) => ({ t: dateToT(x.date), y: x.values[metricId], label: formatNumber(x.values[metricId]), n: 1 }));
  const label = m.unit ? `${m.label}, ${m.unit}` : m.label;
  return { series: points.length ? [{ key: metricId, label, unit: m.unit, color: COLORS.primary, points }] : [], yUnit: m.unit };
}
