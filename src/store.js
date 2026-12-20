// Сховище на IndexedDB. Єдиний модуль, що торкається бази.
//
// openStore() → Promise<Store>
// Store: getMeta(), setMeta(patch), all(kind, {withDeleted}), get(kind, id), put(kind, obj),
//        putMany(kind, objs), remove(kind, id), snapshot(), replaceAll(snapshot), clearAll()
// kind: 'clients' | 'equipment' | 'sessions' | 'settings' | 'measurements'

import { changeRange, backupRange } from './core/sync.js';
import { settingEvents, reverseSet } from './core/revisions.js';
import { changeMeasurement } from './core/measure.js';
import { uuid } from './core/model.js';
import { upgradeEquipment, CATALOG_VERSION } from './core/catalog.js';

export const KINDS = Object.freeze(['clients', 'equipment', 'sessions', 'settings', 'measurements']);
// Види з індексом clientId (byClient).
const BY_CLIENT = Object.freeze(['sessions', 'settings', 'measurements']);
const META = 'meta';
const META_KEY = 'meta';
const UNDO = 'beforeImport';
const SET_UNDO = 'lastSetChange';
const OVERVIEW = 'journal-overview-v1';

// Похідні дані лишаються на пристрої. Дата обчислюється на екрані, щоб
// опівночі й на початку нового місяця не залишилися вчорашні лічильники.
function activityIndex(sessions) {
  const result = new Map();
  for (const row of sessions) {
    if (row.deleted || !row.sets?.length || !row.date) continue;
    if (!result.has(row.clientId)) result.set(row.clientId, { dates: new Set(), latest: null });
    const item = result.get(row.clientId);
    item.dates.add(row.date);
    const last = item.latest;
    if (!last || last.date < row.date || (last.date === row.date && last.updatedAt < row.updatedAt)) {
      const { date, equipmentId, exerciseId, updatedAt } = row;
      item.latest = { date, equipmentId, exerciseId, updatedAt };
    }
  }
  return result;
}

async function noteChanges(tx, changes) {
  const os = tx.objectStore(META);
  const overview = await req(os.get(OVERVIEW));
  if (!overview) return;
  for (const kind of KINDS) if (changes[kind]?.length) {
    overview.range = changeRange(changes[kind], overview.range);
  }
  for (const row of changes.sessions || []) overview.dirty.add(row.clientId);
  os.put(overview, OVERVIEW);
}
// 1 — клієнти, тренажери, сесії, налаштування; 2 — заміри клієнтів (measurements). Оновлення лише
// додає відсутні сховища: наявні записи не чіпає.
const DB_VERSION = 2;

const DEFAULT_META = () => ({
  role: null,
  deviceId: uuid(),
  clientId: null,
  trainerName: null,
  lastBackupAt: null,
  aliases: {},
});

const req = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error || new Error('Транзакцію перервано'));
});

function checkKind(kind) {
  if (!KINDS.includes(kind)) throw new Error(`Невідомий вид даних: ${kind}`);
}

/**
 * onBlocked — базу треба оновити, а її тримає інша вкладка зі старою версією програми (вона не вміє
 * відпустити сама). З onBlocked відкриття не падає, а чекає: щойно ту вкладку закриють, оновлення піде далі.
 */
function openDb(idb, name, onBlocked = null) {
  return new Promise((resolve, reject) => {
    const r = idb.open(name, DB_VERSION);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      for (const kind of KINDS) {
        if (!db.objectStoreNames.contains(kind)) {
          const os = db.createObjectStore(kind, { keyPath: 'id' });
          if (BY_CLIENT.includes(kind)) os.createIndex('clientId', 'clientId');
        }
      }
    };
    r.onsuccess = () => {
      // Новіша версія програми в іншій вкладці хоче оновити базу — відпускаємо її, а не блокуємо.
      r.result.onversionchange = () => r.result.close();
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => {
      if (typeof onBlocked === 'function') onBlocked();
      else reject(new Error('Базу даних відкрито в іншій вкладці — закрийте її'));
    };
  });
}

/** Просить браузер не стирати дані (navigator.storage.persist). → true|false|null */
export async function requestPersist() {
  try {
    const s = globalThis.navigator && globalThis.navigator.storage;
    if (!s || typeof s.persist !== 'function') return null;
    if (typeof s.persisted === 'function' && (await s.persisted())) return true;
    return await s.persist();
  } catch {
    return null;
  }
}

/**
 * Відкриває сховище; при першому відкритті засіває каталог тренажерів.
 * Опції — для перевірок: { indexedDB, name, persist }; onBlocked — див. openDb.
 */
export async function openStore({
  indexedDB: idb = globalThis.indexedDB,
  name = 'trainer-log',
  persist = true,
  onBlocked = null,
} = {}) {
  if (!idb) throw new Error('Браузер не підтримує збереження даних (IndexedDB)');
  const db = await openDb(idb, name, onBlocked);

  async function getMeta() {
    const tx = db.transaction(META, 'readonly');
    const meta = await req(tx.objectStore(META).get(META_KEY));
    return meta ? { ...DEFAULT_META(), ...meta } : null;
  }

  async function writeMeta(meta) {
    const tx = db.transaction(META, 'readwrite');
    tx.objectStore(META).put(meta, META_KEY);
    await done(tx);
    return meta;
  }

  async function readState(tx) {
    const meta = await req(tx.objectStore(META).get(META_KEY));
    const out = { meta: { ...DEFAULT_META(), ...meta } };
    for (const kind of KINDS) out[kind] = await req(tx.objectStore(kind).getAll());
    return out;
  }

  // Похідні дані й знімки записуються тією самою транзакцією, що і журнал.
  async function atomic(fn, kinds = KINDS) {
    const tx = db.transaction([META, ...kinds], 'readwrite');
    const committed = done(tx);
    try {
      const result = await fn(tx, tx.objectStore(META));
      await committed;
      return result;
    } catch (err) {
      try { tx.abort(); } catch { /* уже перервано */ }
      await committed.catch(() => {});
      throw err;
    }
  }

  const store = {
    db,

    /** Метадані телефона (роль, deviceId, …). Завжди повний об'єкт. */
    async getMeta() {
      return (await getMeta()) || writeMeta(DEFAULT_META());
    },

    /** Дописує поля в метадані. → новий meta */
    async setMeta(patch) {
      const tx = db.transaction(META, 'readwrite');
      const os = tx.objectStore(META);
      const cur = await req(os.get(META_KEY)) || DEFAULT_META();
      const next = { ...cur, ...patch };
      if (next.trainerName !== cur.trainerName) next.trainerChangedAt = Date.now();
      os.put(next, META_KEY);
      await done(tx);
      return next;
    },

    async overview() {
      const stored = await req(db.transaction(META).objectStore(META).get(OVERVIEW));
      if (stored && !stored.dirty.size) return stored;
      let result;
      await atomic(async (tx, os) => {
        result = await req(os.get(OVERVIEW));
        if (!result) {
          const state = await readState(tx);
          result = { range: backupRange(state), clients: activityIndex(state.sessions), dirty: new Set() };
        } else {
          const byClient = tx.objectStore('sessions').index('clientId');
          const ids = [...result.dirty];
          if (ids.length > 8) result.clients = activityIndex(await req(tx.objectStore('sessions').getAll()));
          else await Promise.all(ids.map(async id => {
            const next = activityIndex(await req(byClient.getAll(id))).get(id);
            if (next) result.clients.set(id, next); else result.clients.delete(id);
          }));
          result.dirty.clear();
        }
        os.put(result, OVERVIEW);
      });
      return result;
    },

    // Зміни в одній картці не перезаписують налаштування інших клієнтів.
    async updateGym(clientId, change, key = 'gym') {
      const tx = db.transaction(META, 'readwrite');
      const os = tx.objectStore(META);
      const meta = await req(os.get(META_KEY));
      const old = meta[key]?.[clientId] || {};
      const profile = { ...old, ...change(old), updatedAt: Math.max(Date.now(), (old.updatedAt || 0) + 1) };
      os.put({ ...meta, [key]: { ...meta[key], [clientId]: profile } }, META_KEY);
      await done(tx);
      return profile;
    },

    /** Усі записи виду; без видалених, якщо не {withDeleted:true}. */
    async all(kind, { withDeleted = false } = {}) {
      checkKind(kind);
      const tx = db.transaction(kind, 'readonly');
      const list = await req(tx.objectStore(kind).getAll());
      return withDeleted ? list : list.filter((x) => !x.deleted);
    },

    /** Усі записи клієнта за індексом clientId (сесії, налаштування, заміри); без видалених, якщо не {withDeleted:true}. */
    async byClient(kind, clientId, { withDeleted = false } = {}) {
      checkKind(kind);
      if (!BY_CLIENT.includes(kind)) {
        throw new Error(`Індексу clientId немає для: ${kind}`);
      }
      const tx = db.transaction(kind, 'readonly');
      const list = await req(tx.objectStore(kind).index('clientId').getAll(clientId));
      return withDeleted ? list : list.filter((x) => !x.deleted);
    },

    /** Один запис за id (у т.ч. видалений) або null. */
    async get(kind, id) {
      checkKind(kind);
      const tx = db.transaction(kind, 'readonly');
      const v = await req(tx.objectStore(kind).get(id));
      return v === undefined ? null : v;
    },

    /**
     * Зберігає правку: updatedAt = Date.now() (правка з інтерфейсу завжди новіша).
     * {keepUpdatedAt:true} — лишити переданий updatedAt (якщо він є).
     */
    async put(kind, obj, { keepUpdatedAt = false, undoBefore, expected } = {}) {
      checkKind(kind);
      const rec = { ...obj };
      if (!rec.id) rec.id = uuid();
      if (!keepUpdatedAt || typeof rec.updatedAt !== 'number') rec.updatedAt = Date.now();
      if (kind === 'equipment' && expected !== undefined) {
        await atomic(async tx => {
          const os = tx.objectStore('equipment');
          const current = await req(os.get(rec.id));
          if (JSON.stringify(current || null) !== JSON.stringify(expected)) {
            throw new RangeError('Тренажер уже змінився. Відкрийте його повторно.');
          }
          // Звіряємо й записуємо в одній транзакції. Паралельний вибір клієнта
          // не повинен стати невидимим через коротшу шкалу.
          const smaller = (rec.adjustments || []).filter(a => !a.deleted && a.kind === 'positions'
            && current?.adjustments?.some(prev => prev.id === a.id && prev.count > a.count));
          if (smaller.length) {
            const settings = await req(tx.objectStore('settings').getAll());
            for (const a of smaller) {
              const used = settings.filter(v => !v.deleted && v.equipmentId === rec.id
                && v.adjustmentId === a.id && Number(v.value) > a.count);
              if (used.length) {
                const top = Math.max(...used.map(v => Number(v.value)));
                throw new RangeError('Збережено позицію ' + top + '. Спершу звірте налаштування клієнтів. Кількість не змінено.');
              }
            }
          }
          rec.updatedAt = Math.max(rec.updatedAt, (current?.updatedAt || 0) + 1);
          os.put(rec);
          await noteChanges(tx, { equipment: [rec] });
        });
        return rec;
      }
      return atomic(async (tx, meta) => {
        const os = tx.objectStore(kind);
        let saved = rec;
        if (kind === 'measurements' && !keepUpdatedAt) {
          const prev = await req(os.get(rec.id));
          const live = prev && !prev.deleted ? prev : null;
          if (expected !== undefined && JSON.stringify(live) !== JSON.stringify(expected)) {
            throw new Error('Замір уже змінився. Відкрийте його повторно.');
          }
          saved = changeMeasurement(prev, rec);
        } else if (kind === 'sessions' && undoBefore !== undefined) {
          const current = await req(os.get(rec.id));
          if (JSON.stringify(current || null) !== JSON.stringify(undoBefore)) {
            throw new Error('Запис уже змінився. Відкрийте вправу повторно.');
          }
          meta.put({ before: undoBefore, after: rec }, SET_UNDO);
        } else if (kind === 'settings' && !keepUpdatedAt) {
          const prev = await req(os.get(rec.id));
          rec.updatedAt = Math.max(rec.updatedAt, (prev?.updatedAt || 0) + 1);
          rec.history = [...settingEvents(prev), { updatedAt: rec.updatedAt,
            value: rec.deleted ? null : rec.value ?? null, by: rec.by || null }];
        }
        os.put(saved);
        await noteChanges(tx, { [kind]: [saved] });
        return saved;
      }, [kind]);
    },

    /** Масовий запис (імпорт/засівання): переданий updatedAt зберігається, відсутній — Date.now(). */
    async putMany(kind, objs) {
      checkKind(kind);
      const now = Date.now();
      const recs = objs.map((o) => {
        const rec = { ...o };
        if (!rec.id) rec.id = uuid();
        if (typeof rec.updatedAt !== 'number') rec.updatedAt = now;
        return rec;
      });
      await atomic(async tx => {
        const os = tx.objectStore(kind);
        for (const rec of recs) os.put(rec);
        await noteChanges(tx, { [kind]: recs });
      }, [kind]);
      return recs;
    },

    /** М'яке видалення: deleted:true, updatedAt:now. → запис або null */
    async remove(kind, id) {
      const cur = await store.get(kind, id);
      if (!cur) return null;
      return store.put(kind, { ...cur, deleted: true });
    },

    async reminder() {
      return req(db.transaction(META).objectStore(META).get('catReminder'));
    },

    // Спільне для вкладок і service worker, без передачі налаштувань у файлах.
    async setReminder(next, expected) {
      const tx = db.transaction(META, 'readwrite');
      const os = tx.objectStore(META);
      if (expected && JSON.stringify(await req(os.get('catReminder'))) !== JSON.stringify(expected)) return false;
      os.put(next, 'catReminder');
      await done(tx);
      return true;
    },

    // Час створення файла стосується цього пристрою, не є квитанцією про отримання.
    async lastExport(id) {
      const all = await req(db.transaction(META).objectStore(META).get('exports'));
      return all?.find(item => item.id === id)?.at;
    },

    async recordExport(id, at) {
      const tx = db.transaction([META, 'clients'], 'readwrite');
      const os = tx.objectStore(META);
      const card = await req(tx.objectStore('clients').get(id));
      if (!card || card.deleted) throw new Error('Картки не знайдено');
      const all = (await req(os.get('exports'))) || [];
      os.put([...all.filter(item => item.id !== id), { id, at }], 'exports');
      await done(tx);
    },

    async links() {
      return (await req(db.transaction(META).objectStore(META).get('links'))) || [];
    },

    // Ключі локальні, не входять до файлів обміну, відкатів чи резервних копій.
    async changeLink(id, next, expected) {
      const tx = db.transaction(META, 'readwrite');
      const os = tx.objectStore(META);
      const links = (await req(os.get('links'))) || [];
      const old = links.find(l => l.id === id);
      if (JSON.stringify(old) !== JSON.stringify(expected)) throw Error('stale');
      const rest = links.filter(l => l.id !== id);
      os.put(next ? [...rest, next] : rest, 'links');
      await done(tx);
    },

    /** Усі записи телефона, разом із видаленими. */
    async snapshot() {
      return readState(db.transaction([META, ...KINDS], 'readonly'));
    },

    async lastSetChange(clientId, exerciseId) {
      const p = await req(db.transaction(META).objectStore(META).get(SET_UNDO));
      const s = p?.after;
      if (!s || s.clientId !== clientId || s.exerciseId !== exerciseId) return null;
      const cur = await store.get('sessions', s.id);
      return JSON.stringify(cur) === JSON.stringify(s) ? s : null;
    },

    async undoSet(expected) {
      await atomic(async (tx, meta) => {
        const point = await req(meta.get(SET_UNDO));
        const os = tx.objectStore('sessions');
        const current = await req(os.get(expected.id));
        if (!point || JSON.stringify(point.after) !== JSON.stringify(expected)
          || JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('Запис уже змінився.');
        const restored = reverseSet(point.before, current);
        os.put(restored);
        await noteChanges(tx, { sessions: [restored] });
        meta.delete(SET_UNDO);
      });
    },

    async lastImport() {
      const point = await req(db.transaction(META).objectStore(META).get(UNDO));
      return point?.at ?? null;
    },

    async undoImport(at, expected = null) {
      await atomic(async (tx, meta) => {
        const point = await req(meta.get(UNDO));
        if (!point || point.at !== at) throw new Error('Знімок змінився. Відкрийте налаштування знову.');
        if (expected && JSON.stringify(await readState(tx)) !== JSON.stringify(expected)) {
          throw new Error('Дані змінилися. Перегляньте журнал перед відновленням.');
        }
        for (const k of KINDS) {
          const os = tx.objectStore(k);
          os.clear();
          for (const row of point.before[k]) os.put(row);
        }
        meta.delete(OVERVIEW);
        meta.put(point.before.meta, META_KEY);
        meta.delete(UNDO);
        meta.delete(SET_UNDO);
      });
    },

    async importChanges(changes, expected) {
      await atomic(async (tx, meta) => {
        const before = await readState(tx);
        if (JSON.stringify(before) !== JSON.stringify(expected)) {
          throw new Error('Під час перегляду дані змінилися. Відкрийте файл повторно.');
        }
        meta.delete(SET_UNDO);
        // Під час об’єднання карток id власника наявного запису може змінитися.
        meta.delete(OVERVIEW);
        const previous = await req(meta.get(UNDO));
        meta.put({ at: Math.max(Date.now(), (previous?.at || 0) + 1), before }, UNDO);
        meta.put({ ...before.meta, ...changes.meta, deviceId: before.meta.deviceId }, META_KEY);
        for (const k of KINDS) {
          const os = tx.objectStore(k);
          for (const row of changes[k] || []) os.put(row);
        }
        if (changes.equipment?.length) {
          const next = await readState(tx);
          for (const row of upgradeEquipment(next.equipment, next)) tx.objectStore('equipment').put(row);
        }
      });
    },

    /** Замінює всі дані знімком (відновлення з копії). deviceId телефона зберігається. */
    async replaceAll(snap) {
      const cur = (await getMeta()) || DEFAULT_META();
      const tx = db.transaction([META, ...KINDS], 'readwrite');
      const meta = { ...DEFAULT_META(), ...(snap.meta || {}), deviceId: cur.deviceId };
      tx.objectStore(META).delete(OVERVIEW);
      tx.objectStore(META).delete('catReminder');
      tx.objectStore(META).delete('links');
      tx.objectStore(META).delete('exports');
      tx.objectStore(META).delete(UNDO);
      tx.objectStore(META).delete(SET_UNDO);
      tx.objectStore(META).put(meta, META_KEY);
      for (const kind of KINDS) {
        const os = tx.objectStore(kind);
        os.clear();
        for (const rec of snap[kind] || []) os.put(rec);
      }
      await done(tx);
      await upgradeCatalog();
    },

    /**
     * Чисте сховище («Змінити роль»): прибирає всі записи й метадані (роль, клієнт, псевдоніми),
     * лишає deviceId телефона і заново засіває стартовий каталог. Викликати лише після
     * підтвердження користувача (settings.changeRole).
     */
    async clearAll(expected = null, connections = null) {
      await atomic(async (tx, meta) => {
        const cur = await req(meta.get(META_KEY)) || DEFAULT_META();
        if (expected) {
          // «Зберегти копію» у вікні підтвердження змінює лише lastBackupAt.
          const before = await readState(tx);
          before.meta.lastBackupAt = expected.meta.lastBackupAt;
          if (JSON.stringify(before) !== JSON.stringify(expected)) {
            throw new Error('Дані змінилися. Перегляньте їх перед зміною ролі.');
          }
        }
        if (connections) {
          const links = await req(meta.get('links')) || [];
          const reminder = await req(meta.get('catReminder'));
          if (JSON.stringify(links) !== JSON.stringify(connections.links)
            || JSON.stringify(reminder) !== JSON.stringify(connections.reminder)) {
            throw new Error('Дані змінилися. Перевірте онлайн-обмін і нагадування перед зміною ролі.');
          }
        }
        meta.clear();
        meta.put({ ...DEFAULT_META(), deviceId: cur.deviceId }, META_KEY);
        for (const kind of KINDS) tx.objectStore(kind).clear();
      });
      await upgradeCatalog();
    },

    /**
     * Локальні зміни порядку або видалення картки. Для файлів використовувати importChanges.
     * changes = { clients?, equipment?, sessions?, settings?: записи як є (updatedAt не чіпає), meta?: patch }
     */
    async applyChanges(changes) {
      await atomic(async (tx, meta) => {
        const removed = new Set(changes.clients?.filter(c => c.deleted).map(c => c.id));
        if (removed.size) {
          const links = await req(meta.get('links'));
          if (links) meta.put(links.filter(link => !removed.has(link.id)), 'links');
        }
        if (changes.meta && Object.keys(changes.meta).length) {
          const cur = await req(meta.get(META_KEY)) || DEFAULT_META();
          meta.put({ ...cur, ...changes.meta, deviceId: cur.deviceId }, META_KEY);
        }
        for (const kind of KINDS) {
          const os = tx.objectStore(kind);
          for (const rec of changes[kind] || []) os.put(rec);
        }
        await noteChanges(tx, changes);
      });
      // Тренажери зі старого каталогу (файл з телефона без оновлення) — одразу до нової версії.
      if ((changes.equipment || []).length) await upgradeCatalog();
    },

    close() {
      db.close();
    },
  };

  /**
   * Засівання й оновлення каталогу: додає відсутні стартові тренажери і оновлює ті, що ще
   * старої версії (catalog.upgradeEquipment). Записи й налаштування не чіпає. Одна транзакція.
   */
  async function upgradeCatalog() {
    await atomic(async (tx, os) => {
      const meta = await req(os.get(META_KEY)) || DEFAULT_META();
      const table = tx.objectStore('equipment');
      const equipment = await req(table.getAll());
      const update = meta.catalogVersion !== CATALOG_VERSION;
      // Без міграції не читаємо всю історію. Для фактичної міграції завжди
      // передаємо і записи, і налаштування, зокрема варіанти з підходів.
      if (!update && !upgradeEquipment(equipment).length) return;
      const [sessions, settings] = await Promise.all(['sessions', 'settings'].map(k => req(tx.objectStore(k).getAll())));
      const changed = upgradeEquipment(equipment, { sessions, settings });
      for (const rec of changed) table.put(rec);
      if (changed.length) os.delete(OVERVIEW);
      if (update) os.put({ ...meta, catalogVersion: CATALOG_VERSION }, META_KEY);
    });
  }

  await upgradeCatalog();
  await store.getMeta();

  if (persist) requestPersist();
  return store;
}
