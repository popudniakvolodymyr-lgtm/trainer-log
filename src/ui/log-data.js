// Операції журналу над сховищем: сесії, підходи, налаштування, каскадне видалення клієнта.
// Без DOM. На екрані одна група на клієнта, вправу та дату. У базі можуть бути сесії з кількох телефонів.

import { uuid, today, settingId, choiceAdjustments } from '../core/model.js';
import { changeSet, dropSession, tracked, settingEvents } from '../core/revisions.js';
import { measurementId, changeMeasurement } from '../core/measure.js';

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.updatedAt || 0) - (b.updatedAt || 0));

/** Записи клієнта за індексом clientId (якщо сховище має byClient), інакше фільтр по all(). */
async function forClient(store, kind, clientId, opts) {
  if (typeof store.byClient === 'function') return store.byClient(kind, clientId, opts);
  return (await store.all(kind, opts)).filter((x) => x.clientId === clientId);
}

/** Живі сесії клієнта (за вправою або тренажером), від старих до нових. */
export async function listSessions(store, clientId, { exerciseId = null, equipmentId = null } = {}) {
  const all = await forClient(store, 'sessions', clientId);
  const groups = new Map();
  const rows = all
    .filter((s) => (!exerciseId || s.exerciseId === exerciseId)
      && (!equipmentId || s.equipmentId === equipmentId))
    .sort((a, b) => sessionOrder(a) - sessionOrder(b) || a.id.localeCompare(b.id));
  // Групуємо лише для показу. Кожна правка йде до вихідної сесії.
  for (const row of rows) {
    const key = [row.date, row.equipmentId, row.exerciseId].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(parts => parts.length === 1 ? parts[0] : {
    ...parts[0], parts, sets: parts.flatMap(p => p.sets),
    updatedAt: Math.max(...parts.map(p => p.updatedAt || 0)),
  }).sort(byDate);
}

/**
 * Останній записаний підхід (за найпізнішою датою) або null.
 * upTo: 'YYYY-MM-DD' — лише сесії не пізніше цієї дати (запис на минулу дату підставляє тодішнє).
 */
export function lastSet(sessions, { upTo = null } = {}) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (upTo && sessions[i].date > upTo) continue;
    const sets = sessions[i].sets || [];
    if (sets.length) return sets[sets.length - 1];
  }
  return null;
}

/** 'YYYY-MM-DD' — справжня дата не пізніше todayStr (на майбутнє не записуємо) → та сама дата, інакше null. */
export function validLogDate(raw, todayStr = today()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof raw === 'string' ? raw : '');
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() + 1 !== Number(m[2]) || d.getUTCDate() !== Number(m[3])) return null;
  return raw <= todayStr ? raw : null;
}

/**
 * Час першого підходу сесії — за ним «Сьогодні» й «Календар» тримають порядок вправ дня (sessionOrder).
 * Сесія, записана до появи createdAt, при першій правці закріплює своє теперішнє місце (updatedAt до правки).
 */
const createdAtOf = (session) => (typeof session.createdAt === 'number' ? session.createdAt
  : typeof session.updatedAt === 'number' ? session.updatedAt : Date.now());

const finite = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Місце сесії в дні: час першого підходу, для старих записів — час останньої правки. */
export const sessionOrder = (s) => finite(s.createdAt) ?? finite(s.updatedAt) ?? 0;

/**
 * Переставляє вправу дня з місця from на місце to. sessions — сесії одного дня в порядку показу
 * (daySessions). Місця дня (часи першого підходу) лишаються ті самі — міняється, хто на якому стоїть,
 * тож сесії поза відрізком from…to не чіпаються. → лише сесії, яким треба записати новий createdAt
 */
export function moveInDay(sessions, from, to) {
  const list = [...(sessions || [])];
  const n = list.length;
  const ok = (i) => Number.isInteger(i) && i >= 0 && i < n;
  if (!ok(from) || !ok(to) || from === to) return [];
  const slots = list.map(sessionOrder);
  for (let i = 1; i < n; i++) if (slots[i] <= slots[i - 1]) slots[i] = slots[i - 1] + 1;
  const [moved] = list.splice(from, 1);
  list.splice(to, 0, moved);
  return list
    .map((s, i) => (sessionOrder(s) === slots[i] ? null : { ...s, createdAt: slots[i] }))
    .filter(Boolean);
}

/**
 * Записує новий порядок вправ дня (перетягування у «Сьогодні» й «Календарі») однією транзакцією.
 * Бере свіжі записи зі сховища, міняє лише createdAt; updatedAt росте — порядок їде у файлі обміну.
 * → скільки сесій записано
 */
export async function reorderDay(store, sessions, from, to) {
  const moved = moveInDay(sessions, from, to);
  if (!moved.length) return 0;
  const now = Date.now();
  const parts = moved.flatMap(m => (m.parts || [m]).map(p => ({ ...p, createdAt: m.createdAt })));
  const fresh = (await Promise.all(parts.map(async (m) => {
    const cur = typeof store.get === 'function' ? await store.get('sessions', m.id) : m;
    if (!cur || cur.deleted) return null;
    return { ...tracked(cur), createdAt: m.createdAt, updatedAt: Math.max(now, (cur.updatedAt || 0) + 1) };
  }))).filter(Boolean);
  if (typeof store.applyChanges === 'function') await store.applyChanges({ sessions: fresh });
  else for (const s of fresh) await store.put('sessions', s);
  return fresh.length;
}

/** Додає підхід у сесію дня date (за замовчуванням сьогодні) (створює або «оживляє» видалену). → сесія */
export async function addSet(store, { clientId, equipmentId, exerciseId, set, date = today() }) {
  const all = await forClient(store, 'sessions', clientId, { withDeleted: true });
  const rows = all.filter(s => s.exerciseId === exerciseId && s.equipmentId === equipmentId && s.date === date)
    .sort((a, b) => sessionOrder(a) - sessionOrder(b) || a.id.localeCompare(b.id));
  const found = rows.reverse().find(s => !s.deleted) || rows[0];
  const source = found || { id: uuid(), clientId, equipmentId, exerciseId, date, createdAt: Date.now(), sets: [] };
  return store.put('sessions', changeSet(source, null, set), { keepUpdatedAt: true, undoBefore: found || null });
}

async function saveSet(store, session, index, set) {
  for (const part of session.parts || [session]) {
    if (index < part.sets.length) {
      const fresh = store.get ? await store.get('sessions', part.id) : part;
      const id = tracked(part).setMeta[index]?.id;
      const pos = fresh ? tracked(fresh).setMeta.findIndex(m => m.id === id) : -1;
      if (pos < 0) break;
      return store.put('sessions', changeSet(fresh, pos, set), { keepUpdatedAt: true, undoBefore: fresh });
    }
    index -= part.sets.length;
  }
  throw new Error('Підхід уже змінено. Відкрийте вправу знову.');
}

export const updateSet = (store, session, index, set) => saveSet(store, session, index, set);
export const deleteSet = (store, session, index) => saveSet(store, session, index, null);

/** Значення регулювань клієнта для вправи: {[adjustmentId]: value}. */
export async function settingValues(store, clientId, exerciseId, asOf = null) {
  const all = await forClient(store, 'settings', clientId, { withDeleted: true });
  const out = {};
  for (const s of all) {
    if (s.exerciseId !== exerciseId) continue;
    if (!asOf) {
      out[s.adjustmentId] = s.deleted ? null : s.value;
      continue;
    }
    // Місцевий день, як в історії регулювань. Давні записи без історії
    // нічого не кажуть про час до останньої відомої зміни.
    const last = settingEvents(s).filter(e => Number.isFinite(e.updatedAt) && today(new Date(e.updatedAt)) <= asOf)
      .sort((a, b) => a.updatedAt - b.updatedAt).at(-1);
    if (last) out[s.adjustmentId] = last.value;
  }
  return out;
}

export async function saveSetting(store, { clientId, equipmentId, exerciseId, adjustmentId, value, by }) {
  return store.put('settings', {
    id: settingId(clientId, exerciseId, adjustmentId),
    clientId, equipmentId, exerciseId, adjustmentId, value, by,
  });
}

export async function clearSetting(store, clientId, exerciseId, adjustmentId) {
  return store.remove('settings', settingId(clientId, exerciseId, adjustmentId));
}

/**
 * Початковий вибір ручки / хвату / стійки у формі нового підходу: для кожного регулювання-варіанта
 * тренажера — поточне налаштування клієнта (values — settingValues цієї вправи), інакше — з останнього
 * підходу (last.adj), інакше нічого. Лише варіанти, що є на тренажері. Налаштування, очищене на схемі
 * («Очистити» пише value null), — нічого, без підстановки з підходу. → {[adjustmentId]: optionId}
 */
export function initialChoices(equipment, values = {}, last = null) {
  const out = {};
  const own = values || {};
  const fromSet = (last && last.adj && typeof last.adj === 'object') ? last.adj : {};
  for (const a of choiceAdjustments(equipment)) {
    const has = (v) => typeof v === 'string' && (a.options || []).some((o) => o && o.id === v);
    const cleared = Object.prototype.hasOwnProperty.call(own, a.id) && (own[a.id] === null || own[a.id] === '');
    const v = has(own[a.id]) ? own[a.id] : !cleared && has(fromSet[a.id]) ? fromSet[a.id] : null;
    if (v) out[a.id] = v;
  }
  return out;
}

/**
 * Початковий вибір форми нового підходу в момент її відкриття (F5): налаштування клієнта — зі сховища
 * зараз, а не знімок з моменту малювання екрана (схема могла змінити чи очистити хват після нього);
 * підхід — останній із sessions не пізніше upTo. → Promise<{[adjustmentId]: optionId}>
 */
export async function formChoices(store, equipment, { clientId, exerciseId, sessions = [], upTo = null }) {
  const values = await settingValues(store, clientId, exerciseId, upTo && upTo < today() ? upTo : null);
  return initialChoices(equipment, values, lastSet(sessions || [], { upTo }));
}

/**
 * Вибір у новому підході на сьогодні стає поточним налаштуванням клієнта (схема показує той самий хват).
 * Пише лише змінене (той самий варіант не переписується). → скільки налаштувань записано
 */
export async function saveChoices(store, { clientId, equipmentId, exerciseId, adj, by }) {
  const entries = Object.entries(adj && typeof adj === 'object' ? adj : {}).filter(([, v]) => typeof v === 'string' && v);
  if (!entries.length) return 0;
  const current = await settingValues(store, clientId, exerciseId);
  let n = 0;
  for (const [adjustmentId, value] of entries) {
    if (current[adjustmentId] === value) continue;
    await saveSetting(store, { clientId, equipmentId, exerciseId, adjustmentId, value, by });
    n++;
  }
  return n;
}

/** Живі заміри клієнта (порядок — як у сховищі; сортує measure.sortMeasurements). */
export async function listMeasurements(store, clientId) {
  return forClient(store, 'measurements', clientId);
}

/**
 * Зберігає замір клієнта на дату: один запис на клієнта й дату (id — measurementId), нові значення
 * із форми отримують окремі позначки часу у транзакції сховища; видалений раніше замір цієї дати «оживає». → запис
 */
export async function saveMeasurement(store, { clientId, date, values, expected }) {
  return store.put('measurements', { id: measurementId(clientId, date), clientId, date, values: { ...values } }, { expected });
}

/** Прибирає замір (м'яко — видалення поїде у файлі обміну). */
export async function deleteMeasurement(store, measurement) {
  return store.put('measurements', { ...measurement, deleted: true }, { expected: measurement });
}

/** Видаляє клієнта разом з усіма його сесіями, налаштуваннями й замірами (м'яко й атомарно, щоб видалення передалось при обміні). */
export async function deleteClient(store, clientId) {
  const [client, sessions, settings, measurements] = await Promise.all([
    typeof store.get === 'function' ? store.get('clients', clientId) : null,
    forClient(store, 'sessions', clientId),
    forClient(store, 'settings', clientId),
    forClient(store, 'measurements', clientId),
  ]);
  if (typeof store.applyChanges === 'function') {
    const now = Date.now();
    const tomb = (rec) => ({ ...rec, deleted: true, updatedAt: Math.max(now, (rec.updatedAt || 0) + 1) });
    await store.applyChanges({
      clients: client && !client.deleted ? [tomb(client)] : [],
      sessions: sessions.map(s => dropSession(s, tomb(s).updatedAt)),
      settings: settings.map(tomb),
      measurements: measurements.map(m => changeMeasurement(m, tomb(m), now)),
    });
    return;
  }
  for (const m of measurements) await store.remove('measurements', m.id);
  for (const s of sessions) await store.remove('sessions', s.id);
  for (const s of settings) await store.remove('settings', s.id);
  await store.remove('clients', clientId);
}

/** id тренажерів, де в клієнта є записи, — найсвіжіші першими. */
export function recentEquipmentIds(sessions) {
  const latest = new Map();
  for (const s of sessions) {
    const prev = latest.get(s.equipmentId);
    if (!prev || s.date > prev.date || (s.date === prev.date && (s.updatedAt || 0) > prev.at)) {
      latest.set(s.equipmentId, { date: s.date, at: s.updatedAt || 0 });
    }
  }
  return [...latest.entries()]
    .sort((a, b) => (a[1].date < b[1].date ? 1 : a[1].date > b[1].date ? -1 : b[1].at - a[1].at))
    .map(([id]) => id);
}
