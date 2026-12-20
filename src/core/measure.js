// Заміри клієнта: склад тіла (звіт аналізатора Accuniq у залі) й обхвати сантиметровою стрічкою.
// Чистий модуль: без DOM, IndexedDB, window, navigator.
//
// Measurement { id: measurementId(clientId, date), clientId, date:'YYYY-MM-DD',
//               values: {[metricId]: число}, fieldAt?, clearedAt?, updatedAt, deleted? }
// Один замір на клієнта й дату: id детермінований, тож той самий день з двох телефонів — один запис
// (час правки окремий для кожного показника). Порожніх замірів немає — без жодного значення не зберігається.
//
// Показники «Склад тіла» звірено з листопадовими PDF Accuniq.
// Нові показники додаються в кінець групи, id не міняти.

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
  if (!validMeasureDate(x.date, x.date) || !Number.isSafeInteger(x.updatedAt) || x.updatedAt < 0) return false;
  if (x.id !== measurementId(x.clientId, x.date)) return false;
  const keyOK = k => /^[a-z][a-z0-9-]{0,31}$/.test(k) && k !== 'constructor';
  const timeOK = t => Number.isSafeInteger(t) && t >= 0 && t <= x.updatedAt;
  if (x.deleted !== undefined && typeof x.deleted !== 'boolean') return false;
  if (x.clearedAt !== undefined && (!timeOK(x.clearedAt) || !x.fieldAt)) return false;
  if (x.fieldAt !== undefined && (!isObj(x.fieldAt) ||
      !Object.entries(x.fieldAt).every(([k, t]) => keyOK(k) && timeOK(t) && t > (x.clearedAt ?? -1)))) return false;
  if (x.seenAt !== undefined && (!isObj(x.seenAt) || !x.fieldAt ||
      !Object.entries(x.seenAt).every(([k, times]) => keyOK(k) && Array.isArray(times)
        && times.every(t => timeOK(t) && t < (x.fieldAt[k] ?? x.clearedAt))))) return false;
  if (x.fieldAt && x.deleted && (x.values && Object.keys(x.values).length ||
      x.clearedAt === undefined && !Object.keys(x.fieldAt).length)) return false;
  if (x.deleted && x.values === undefined) return true;
  if (!isObj(x.values)) return false;
  return Object.entries(x.values).every(([k, v]) => keyOK(k) && isNum(v) && v > 0 && v < 100000
    && (!x.fieldAt || Object.hasOwn(x.fieldAt, k)));
}

// У файлах до v3 відсутність поля не свідчить про видалення. У v3 тільки
// позначка часу без значення означає очищене поле. clearedAt захищає весь
// видалений день від «оживлення» старих значень після повторного запису.
function revision(row) {
  if (row.deleted && !row.fieldAt) return { values: {}, fieldAt: {}, clearedAt: row.updatedAt };
  const values = row.deleted ? {} : row.values;
  return { values, fieldAt: row.fieldAt || Object.fromEntries(Object.keys(values).map(k => [k, row.updatedAt])),
    clearedAt: row.clearedAt ?? -1 };
}

// Час попередніх правок (без самих значень) показує, чи на одному
// телефоні вже бачили зміну з іншого. Пропуск поля не є правкою.
const stamp = (r, k) => r.fieldAt[k] ?? r.clearedAt;
const ordered = list => [...new Set(list)].sort((a, b) => a - b);

export function measurementConflicts(local, incoming) {
  // Старі записи не містять історії окремих показників.
  if (!local.fieldAt && !incoming.fieldAt) return [];
  const a = revision(local), b = revision(incoming);
  return measurementDiff(local, incoming).filter(({ key }) => {
    const ta = stamp(a, key), tb = stamp(b, key);
    return ta >= 0 && tb >= 0 && !local.seenAt?.[key]?.includes(tb) && !incoming.seenAt?.[key]?.includes(ta);
  });
}

function measurement(row, values, fieldAt, clearedAt, updatedAt, seenAt) {
  const out = { id: row.id, clientId: row.clientId, date: row.date, values, fieldAt, updatedAt };
  if (clearedAt >= 0) out.clearedAt = clearedAt;
  if (Object.keys(seenAt).length) out.seenAt = seenAt;
  if (!Object.keys(values).length) out.deleted = true;
  return out;
}

/** Запис повної форми. Час незмінених значень залишається попереднім. */
export function changeMeasurement(prev, next, now = Date.now(), resolved = []) {
  const at = Math.max(now, (prev?.updatedAt ?? -1) + 1);
  const before = prev ? revision(prev) : { values: {}, fieldAt: {}, clearedAt: -1 };
  const times = { ...before.fieldAt };
  const seenAt = { ...prev?.seenAt };
  const values = next.deleted ? {} : next.values;
  for (const k of new Set([...Object.keys(values), ...Object.keys(before.fieldAt), ...resolved])) {
    if (!next.deleted && values[k] === before.values[k] && !resolved.includes(k)) continue;
    const prior = stamp(before, k);
    if (prior >= 0) seenAt[k] = ordered([...(seenAt[k] || []), prior]);
    times[k] = at;
  }
  if (next.deleted) return measurement(next, {}, {}, at, at, seenAt);
  if (prev && !prev.deleted && JSON.stringify(times) === JSON.stringify(before.fieldAt)) return prev;
  return measurement(next, { ...values }, times, before.clearedAt, at, seenAt);
}

/** Однаковий результат у двох напрямках. У разі нічиєї очищення має пріоритет. */
export function mergeMeasurement(local, incoming) {
  const a = revision(local), b = revision(incoming);
  const clearedAt = Math.max(a.clearedAt, b.clearedAt);
  const keys = new Set([...Object.keys(a.fieldAt), ...Object.keys(b.fieldAt),
    ...Object.keys(local.seenAt || {}), ...Object.keys(incoming.seenAt || {})]);
  const values = {}, fieldAt = {}, seenAt = {};
  for (const key of [...keys].sort()) {
    const ta = a.fieldAt[key] ?? -1, tb = b.fieldAt[key] ?? -1;
    const t = Math.max(ta, tb);
    const prior = ordered([...(local.seenAt?.[key] || []), ...(incoming.seenAt?.[key] || []),
      stamp(a, key), stamp(b, key)]).filter(v => v >= 0 && v < Math.max(t, clearedAt));
    if (prior.length) seenAt[key] = prior;
    if (t <= clearedAt) continue;
    const x = a.values[key], y = b.values[key];
    const v = ta > tb ? x : tb > ta ? y
      : x === undefined || y === undefined ? undefined : Math.max(x, y);
    if (v !== undefined) values[key] = v;
    fieldAt[key] = t;
  }
  const updatedAt = Math.max(local.updatedAt, incoming.updatedAt);
  if (updatedAt === local.updatedAt && clearedAt === a.clearedAt &&
      Object.keys(local.seenAt || {}).length === Object.keys(seenAt).length &&
      Object.keys(seenAt).every(k => JSON.stringify(seenAt[k]) === JSON.stringify(local.seenAt[k])) &&
      Object.keys(a.fieldAt).length === Object.keys(fieldAt).length &&
      Object.keys(fieldAt).every(k => fieldAt[k] === a.fieldAt[k] && values[k] === a.values[k])) return local;
  return measurement(local, values, fieldAt, clearedAt, updatedAt, seenAt);
}

export function measurementDiff(before, after) {
  const old = before && !before.deleted ? before.values : {};
  const next = after && !after.deleted ? after.values : {};
  return [...new Set([...Object.keys(old), ...Object.keys(next)])]
    .filter(key => old[key] !== next[key])
    .map(key => ({ key, before: old[key], after: next[key] }));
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
