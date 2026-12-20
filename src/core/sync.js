// Файл обміну тренер ↔ клієнт і резервна копія: формат, перевірка, злиття.
// Чистий модуль: без DOM, IndexedDB, window, navigator.
//
// Формат 3 додає ревізії окремих показників заміру. Читаємо обмін v2 та копії v1/v2.
import { validProgram } from './program.js';
import { validGoals } from './goals.js';
import { validGym } from './gym.js';
import { mergeSession, mergeSetting, tracked } from './revisions.js';
import { validGroups } from './muscles.js';
import { settingId, today } from './model.js';
import { measurementId, isMeasurement, mergeMeasurement, changeMeasurement, measurementConflicts } from './measure.js';

export const FORMAT = 'trainer-log';
export const VERSION = 3;
export const KINDS = Object.freeze(['client-to-trainer', 'trainer-to-client', 'backup']);
const ENTITY_KINDS = ['clients', 'equipment', 'sessions', 'settings', 'measurements'];
const OPTIONAL_KINDS = ['measurements'];
export const BACKUP_DUE_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

// --- відбір даних під вид файлу ----------------------------------------------

const ofClient = (list, clientId) => (list || []).filter((x) => x.clientId === clientId);
const findById = (list, id) => (list || []).find((x) => x.id === id) || null;

/** Що тренер шле клієнту: картка, його сесії, налаштування й заміри (з видаленими), весь каталог. */
export function selectForClient(state, clientId) {
  const client = findById(state.clients, clientId);
  return {
    clients: client ? [client] : [],
    equipment: [...(state.equipment || [])],
    sessions: ofClient(state.sessions, clientId),
    settings: ofClient(state.settings, clientId),
    measurements: ofClient(state.measurements, clientId),
  };
}

/** Що клієнт шле тренеру: своя картка, сесії, налаштування й заміри (каталог тренер не переймає). */
export function selectForTrainer(state) {
  const clientId = state.meta && state.meta.clientId;
  const client = findById(state.clients, clientId);
  return {
    clients: client ? [client] : [],
    equipment: [],
    sessions: ofClient(state.sessions, clientId),
    settings: ofClient(state.settings, clientId),
    measurements: ofClient(state.measurements, clientId),
  };
}

/** Усі дані телефона. */
export function selectBackup(state) {
  const out = {};
  for (const k of ENTITY_KINDS) out[k] = [...(state[k] || [])];
  return out;
}

// --- пакет ---------------------------------------------------------------------

/**
 * kind: 'client-to-trainer' | 'trainer-to-client' | 'backup'
 * data = { clients, equipment, sessions, settings, measurements }; meta — метадані телефона-відправника.
 */
export function buildPackage(kind, data, meta = {}, { now = Date.now() } = {}) {
  if (!KINDS.includes(kind)) throw new Error(`Невідомий вид файлу: ${kind}`);
  const pkg = {
    format: FORMAT,
    version: VERSION,
    kind,
    createdAt: now,
    from: { role: meta.role || null, deviceId: meta.deviceId || null, name: meta.trainerName || null },
  };
  if (kind === 'backup') {
    pkg.clients = data.clients || [];
    pkg.meta = {
      role: meta.role || null,
      clientId: meta.clientId || null,
      trainerName: meta.trainerName || null,
      lastBackupAt: meta.lastBackupAt || null,
      aliases: { ...(meta.aliases || {}) },
      gym: meta.gym || {},
      alternatives: meta.alternatives || {},
      goals: meta.goals || {},
      programs: meta.programs || {},
      receipts: meta.receipts || {},
    };
  } else {
    const client = (data.clients || [])[0];
    if (!client) throw new Error('Немає картки клієнта для файлу');
    pkg.client = { id: client.id, name: client.name };
    pkg.clients = [client];
    const program = meta.programs?.[client.id];
    if (kind === 'trainer-to-client' && program) pkg.programs = program;
    const goals = meta.goals?.[client.id];
    if (kind === 'trainer-to-client' && goals) pkg.goals = goals;
    const plan = meta.alternatives?.[client.id];
    if (kind === 'trainer-to-client' && plan) pkg.alternatives = plan;
  }
  pkg.equipment = data.equipment || [];
  pkg.sessions = (data.sessions || []).map(tracked);
  pkg.settings = data.settings || [];
  pkg.measurements = data.measurements || [];
  return pkg;
}

const ERR_BROKEN = 'Файл пошкоджений або це не файл «Журналу тренера».';
const ERR_FOREIGN = 'Це не файл «Журналу тренера» — відкрийте файл, який надіслала ця програма.';

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const isStr = (x) => typeof x === 'string' && x.length > 0;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

function checkEntities(list, extra) {
  if (!Array.isArray(list)) return false;
  return list.every((x) => isObj(x) && isStr(x.id) && isNum(x.updatedAt) && (!extra || extra(x)));
}

// id, що йдуть у маршрути (#/client/<id>/eq/<eqId>/<exId>) і в id налаштувань (через «|»):
// uuid, eq-…, інші слаги програми — лише латиниця, цифри, «-» і «_». Ні «/», ні «%», ні «|».
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const isId = (x) => typeof x === 'string' && SAFE_ID.test(x);
const DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const COUNT_MIN = 1;
const COUNT_MAX = 50;

const checkExercise = (x) => isObj(x) && isId(x.id) && typeof x.name === 'string'
  && (x.muscles === undefined || validGroups(x.muscles));
const checkOption = (o) => isObj(o) && isId(o.id) && typeof o.label === 'string';
const checkAdjustment = (x) => isObj(x) && isId(x.id)
  && (x.count === undefined || x.count === null
    || (Number.isInteger(x.count) && x.count >= COUNT_MIN && x.count <= COUNT_MAX))
  && (x.kind !== 'positions' || x.deleted || Number.isInteger(x.count))
  && (x.options === undefined || (Array.isArray(x.options) && x.options.every(checkOption)))
  && (x.kind !== 'options' || x.deleted || Array.isArray(x.options));

const SET_NUM_FIELDS = ['reps', 'weight', 'left', 'right', 'extra', 'minutes', 'km', 'kcal'];
const checkSet = (s, session) => {
  if (!isObj(s) || (s.warmup !== undefined && typeof s.warmup !== 'boolean')) return false;
  if (!((isNum(s.reps) && s.reps > 0) || (isNum(s.minutes) && s.minutes > 0))) return false;
  for (const k of SET_NUM_FIELDS) {
    const v = s[k];
    if (v !== undefined && v !== null && (!isNum(v) || v < 0)) return false;
  }
  if (s.planFor !== undefined) {
    const p = s.planFor;
    if (s.warmup || !isObj(p) || !isId(p.exerciseId) || !isId(p.equipmentId)
      || p.exerciseId === session.exerciseId || p.date !== session.date) return false;
  }
  if (s.leg !== undefined && s.leg !== null && s.leg !== 'left' && s.leg !== 'right') return false;
  if (s.feel !== undefined && s.feel !== null && (!Number.isInteger(s.feel) || s.feel < 1 || s.feel > 5)) return false;
  if (s.adj !== undefined && s.adj !== null) {
    if (!isObj(s.adj) || !Object.entries(s.adj).every(([k, v]) => isId(k) && isId(v))) return false;
  }
  return true;
};

function validRevisions(s) {
  if (!Array.isArray(s.setMeta) || !Array.isArray(s.removedSets)
    || s.setMeta.length !== s.sets?.length || (s.deleted && s.setMeta.length)) return false;
  const stamps = [...s.setMeta, ...s.removedSets];
  return stamps.every(m => isObj(m) && isId(m.id) && isNum(m.updatedAt) && isNum(m.createdAt))
    && new Set(stamps.map(m => m.id)).size === stamps.length;
}

const CHECKS = {
  clients: (x) => isId(x.id) && (x.deleted || typeof x.name === 'string'),
  equipment: (x) => isId(x.id) && (x.deleted || (typeof x.name === 'string' && Array.isArray(x.exercises)))
    && (x.exercises === undefined || (Array.isArray(x.exercises) && x.exercises.every(checkExercise)))
    && (x.adjustments === undefined || (Array.isArray(x.adjustments) && x.adjustments.every(checkAdjustment))),
  sessions: (x) => isId(x.id) && isId(x.clientId) && isId(x.equipmentId) && isId(x.exerciseId)
    && typeof x.date === 'string' && DATE_RE.test(x.date)
    && (x.deleted ? (x.sets === undefined || (Array.isArray(x.sets) && x.sets.every(s => checkSet(s, x))))
      : (Array.isArray(x.sets) && x.sets.every(s => checkSet(s, x)))),
  settings: (x) => isId(x.clientId) && isId(x.equipmentId) && isId(x.exerciseId) && isId(x.adjustmentId)
    && (x.value == null || isNum(x.value) || isStr(x.value))
    && (x.history === undefined || (Array.isArray(x.history) && x.history.every(e => isObj(e)
      && isNum(e.updatedAt) && (e.value == null || isNum(e.value) || isStr(e.value)) && (e.by == null || isStr(e.by)))))
    && x.id === settingId(x.clientId, x.exerciseId, x.adjustmentId),
  measurements: (x) => isId(x.clientId) && isMeasurement(x),
};

/** Чи приймає телефон з роллю role файл виду kind (і роль копії). → null | 'текст помилки' */
function directionError(pkg, role) {
  const { kind } = pkg;
  if (kind === 'backup') {
    const from = pkg.meta.role;
    if (role === 'trainer' && from === 'client') {
      return 'Це копія телефона клієнта, а цей телефон — тренера. Відновлюйте її на телефоні клієнта.';
    }
    if (role === 'client' && from === 'trainer') {
      return 'Це копія телефона тренера, а цей телефон — клієнта. Відновлюйте її на телефоні тренера.';
    }
    return null;
  }
  if (kind === 'client-to-trainer' && role !== 'trainer') {
    return role === 'client'
      ? 'Це файл від клієнта для тренера. Відкрийте його на телефоні тренера.'
      : 'Це файл від клієнта для тренера. Спершу виберіть «Я тренер», потім відкрийте файл.';
  }
  if (kind === 'trainer-to-client' && role === 'trainer') {
    return 'Це файл від тренера для клієнта. На телефоні тренера відкривайте файли від клієнтів.';
  }
  return null;
}

/**
 * Розбирає й перевіряє текст файлу. opts.role (якщо передано, у т.ч. null) — перевірка напряму.
 * → {ok:true, pkg} | {ok:false, error:'текст українською'}
 */
export function parsePackage(text, opts = {}) {
  let pkg;
  try {
    pkg = JSON.parse(String(text || ''));
  } catch {
    return { ok: false, error: ERR_BROKEN };
  }
  if (!isObj(pkg)) return { ok: false, error: ERR_FOREIGN };
  if (pkg.format !== FORMAT) return { ok: false, error: ERR_FOREIGN };
  if (!Number.isInteger(pkg.version) || pkg.version < 1) return { ok: false, error: ERR_BROKEN };
  if (pkg.version > VERSION) {
    return { ok: false, error: 'Файл створено новішою версією програми. Оновіть програму (перезапустіть її з інтернетом) і спробуйте знову.' };
  }
  if (!KINDS.includes(pkg.kind)) return { ok: false, error: ERR_BROKEN };
  if (!isNum(pkg.createdAt)) return { ok: false, error: ERR_BROKEN };
  if (pkg.kind === 'backup') {
    if (!isObj(pkg.meta) || ![null, 'trainer', 'client'].includes(pkg.meta.role ?? null)) return { ok: false, error: ERR_BROKEN };
    if (pkg.meta.role === 'client' && !isId(pkg.meta.clientId)) return { ok: false, error: ERR_BROKEN };
    if (pkg.meta.clientId != null && !isId(pkg.meta.clientId)) return { ok: false, error: ERR_BROKEN };
    if (pkg.meta.aliases != null && !isObj(pkg.meta.aliases)) return { ok: false, error: ERR_BROKEN };
    if (pkg.meta.aliases && !Object.entries(pkg.meta.aliases).every(([k, v]) => isId(k) && isId(v))) {
      return { ok: false, error: ERR_BROKEN };
    }
  } else if (!isObj(pkg.client) || !isId(pkg.client.id) || typeof pkg.client.name !== 'string') {
    return { ok: false, error: ERR_BROKEN };
  }
  for (const k of ENTITY_KINDS) {
    if (pkg[k] === undefined && k === 'clients' && pkg.kind !== 'backup') continue;
    if (pkg[k] === undefined && OPTIONAL_KINDS.includes(k)) continue; // файл старішої версії
    if (!checkEntities(pkg[k], CHECKS[k]) || new Set(pkg[k].map(r => r.id)).size !== pkg[k].length) return { ok: false, error: ERR_BROKEN };
  }
  if (pkg.kind === 'trainer-to-client' && pkg.programs !== undefined && !validProgram(pkg.programs, isId)) {
    return { ok: false, error: ERR_BROKEN };
  }
  if (pkg.kind === 'trainer-to-client' && pkg.goals !== undefined && !validGoals(pkg.goals, isId)) {
    return { ok: false, error: ERR_BROKEN };
  }
  if (pkg.kind === 'backup') {
    const validMap = (data, check) => data === undefined || (isObj(data)
      && Object.entries(data).every(([id, item]) => isId(id) && check(item)));
    if (!validMap(pkg.meta.programs, profile => validProgram(profile, isId))
      || !validMap(pkg.meta.goals, profile => validGoals(profile, isId))
      || !validMap(pkg.meta.receipts, r => r && isNum(r.updatedAt) && isNum(r.createdAt))) {
      return { ok: false, error: ERR_BROKEN };
    }
  }
  if (pkg.kind === 'backup' && !validGym(pkg.meta, isId)) return { ok: false, error: ERR_BROKEN };
  if (pkg.kind === 'trainer-to-client' && pkg.alternatives !== undefined
    && !validGym({ alternatives: { [pkg.client.id]: pkg.alternatives } }, isId)) return { ok: false, error: ERR_BROKEN };
  if (pkg.version === 1) {
    if (pkg.kind !== 'backup') return { ok: false, error: 'Старий формат обміну. Оновіть програму на обох телефонах і створіть файл ще раз.' };
    for (const s of pkg.sessions) { delete s.setMeta; delete s.removedSets; }
  } else if (!pkg.sessions.every(validRevisions)) return { ok: false, error: ERR_BROKEN };
  if ('role' in opts) {
    const error = directionError(pkg, opts.role ?? null);
    if (error) return { ok: false, error };
  }
  return { ok: true, pkg };
}

// --- злиття ---------------------------------------------------------------------

/**
 * Злиття за id. Для підходів та історії передається combine, решта порівнюється за updatedAt.
 * → { merged[], changed[] (що записати), added, updated, removed }
 *   added — нові живі записи; removed — живі, що стали видаленими; updated — інші зміни.
 */
export function mergeEntities(local, incoming, combine = null) {
  const map = new Map((local || []).map((x) => [x.id, x]));
  const changed = new Map();
  let added = 0;
  let updated = 0;
  let removed = 0;
  for (let inc of incoming || []) {
    const cur = map.get(inc.id);
    if (cur && combine) {
      inc = combine(cur, inc);
      const base = combine === mergeSession ? tracked(cur) : cur;
      if (JSON.stringify(base) === JSON.stringify(inc)) continue;
    } else if (cur && !((inc.updatedAt || 0) > (cur.updatedAt || 0))) continue;
    if (!cur) {
      if (!inc.deleted) added++;
    } else if (inc.deleted && !cur.deleted) removed++;
    else if (!(inc.deleted && cur.deleted)) updated++;
    map.set(inc.id, inc);
    changed.set(inc.id, inc);
  }
  return { merged: [...map.values()], changed: [...changed.values()], added, updated, removed };
}

// --- перепризначення клієнта ----------------------------------------------------

const remapSession = (s, toId) => ({ ...s, clientId: toId });
const remapSetting = (s, toId) => ({ ...s, clientId: toId, id: settingId(toId, s.exerciseId, s.adjustmentId) });
const remapMeasurement = (m, toId) => ({ ...m, clientId: toId, id: measurementId(toId, m.date) });

const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'uk');
const liveClient = (state, id) => {
  const c = id ? findById(state.clients, id) : null;
  return c && !c.deleted ? c : null;
};

/** Картка тренера, куди йде файл клієнта з id: alias → та сама картка → null (питати). */
function resolveTrainerTarget(state, incomingId) {
  const alias = (state.meta.aliases || {})[incomingId];
  if (alias && liveClient(state, alias)) return alias;
  if (liveClient(state, incomingId)) return incomingId;
  return null;
}

/** id клієнта, яким стане телефон клієнта після файлу (від тренера або копії клієнта). */
function clientTargetOf(pkg) {
  return pkg.kind === 'trainer-to-client' ? pkg.client.id : pkg.meta.clientId;
}

/**
 * План імпорту (до питань користувачу).
 * → { kind, error?, needsClientChoice, candidates: Client[], clientName, targetClientId,
 *     adopt (записи клієнта цього телефона перейдуть у іншу картку), fromName, becomesRole }
 */
export function planImport(pkg, state) {
  const role = state.meta.role ?? null;
  const error = directionError(pkg, role);
  const plan = {
    kind: pkg.kind, needsClientChoice: false, candidates: [], clientName: pkg.client ? pkg.client.name : null,
    targetClientId: null, adopt: false, fromName: null, becomesRole: role || (pkg.kind === 'backup' ? pkg.meta.role : 'client'),
  };
  if (error) return { ...plan, error };

  if (pkg.kind === 'client-to-trainer') {
    plan.targetClientId = resolveTrainerTarget(state, pkg.client.id);
    if (!plan.targetClientId) {
      plan.needsClientChoice = true;
      plan.candidates = (state.clients || []).filter((c) => !c.deleted).sort(byName);
    }
    return plan;
  }

  const toId = clientTargetOf(pkg);
  if (plan.becomesRole === 'client' && toId) {
    plan.targetClientId = toId;
    const mine = role === 'client' ? liveClient(state, state.meta.clientId) : null;
    if (mine && mine.id !== toId) {
      plan.adopt = true;
      plan.fromName = mine.name;
    }
  }
  return plan;
}

const emptyCount = () => ({ added: 0, updated: 0, removed: 0 });

/**
 * Застосовує файл до стану телефона. opts: { targetClientId?, now? }
 *  - client-to-trainer: записи клієнта → картка targetClientId (або знайдена за alias/id);
 *    якщо картка інша, ніж id у файлі, — записується alias. targetClientId === id з файлу — «Створити картку».
 *  - trainer-to-client / копія клієнта: телефон стає клієнтом з id з файлу; свої записи переносить туди.
 *  - backup: злиття всіх даних + роль, ім'я, aliases.
 * → { state: { clients[], equipment[], sessions[], settings[], measurements[], meta: patch }, summary, conflicts }
 *   Повертає лише змінене; повторний імпорт → порожні списки.
 */
export function applyImport(pkg, state, { targetClientId = null, now = Date.now() } = {}) {
  const role = state.meta.role ?? null;
  const error = directionError(pkg, role);
  if (error) throw new Error(error);

  const work = {};
  for (const k of ENTITY_KINDS) work[k] = [...(state[k] || [])];
  const changes = {};
  const summary = {};
  for (const k of ENTITY_KINDS) {
    changes[k] = new Map();
    summary[k] = emptyCount();
  }
  const meta = {};

  const touch = (k, rec) => {
    const i = work[k].findIndex((x) => x.id === rec.id);
    if (i >= 0) work[k][i] = rec; else work[k].push(rec);
    changes[k].set(rec.id, rec);
  };
  const conflicts = [];
  const combine = {
    sessions: pkg.version === 1 ? null : mergeSession,
    settings: mergeSetting,
    measurements(local, incoming) {
      const row = mergeMeasurement(local, incoming);
      for (const field of measurementConflicts(local, incoming)) conflicts.push({ row, ...field });
      return row;
    },
  };
  const merge = (k, incoming, count = true) => {
    const r = mergeEntities(work[k], incoming, combine[k]);
    for (const rec of r.changed) touch(k, rec);
    if (count) {
      summary[k].added += r.added;
      summary[k].updated += r.updated;
      summary[k].removed += r.removed;
    }
  };

  if (pkg.kind === 'client-to-trainer') {
    const fromId = pkg.client.id;
    let toId = targetClientId || resolveTrainerTarget(state, fromId);
    if (!toId) throw new Error('Виберіть картку клієнта для цього файлу');
    if (toId !== fromId && !liveClient(state, toId)) throw new Error('Вибраної картки клієнта немає');
    // Повторне відкриття старого файлу не робить дані свіжішими.
    const prev = state.meta.receipts?.[toId];
    if (!prev || pkg.createdAt > prev.createdAt) {
      meta.receipts = { ...state.meta.receipts, [toId]: { updatedAt: now, createdAt: pkg.createdAt } };
    }
    const sessions = ofClient(pkg.sessions, fromId).map((s) => (toId === fromId ? s : remapSession(s, toId)));
    // id налаштування завжди перераховується: файл не може підмінити чуже налаштування.
    const settings = ofClient(pkg.settings, fromId).map((s) => remapSetting(s, toId));
    if (toId === fromId) {
      const inc = findById(pkg.clients, fromId) || { id: fromId, name: pkg.client.name, updatedAt: 0 };
      const cur = findById(work.clients, fromId);
      if (cur && cur.deleted && targetClientId === fromId) {
        // «Створити картку» для колись видаленого клієнта — картка знову жива.
        const { deleted, ...rest } = cur;
        touch('clients', { ...rest, name: inc.deleted ? cur.name : inc.name, updatedAt: Math.max(now, cur.updatedAt + 1) });
        summary.clients.added++;
      } else {
        if (!inc.deleted) merge('clients', [inc], false); // свою картку в тренера клієнт не видаляє
      }
    } else if ((state.meta.aliases || {})[fromId] !== toId) {
      meta.aliases = { ...(state.meta.aliases || {}), [fromId]: toId };
    }
    merge('sessions', sessions);
    merge('settings', settings);
    // id заміру теж перераховується під картку тренера (один замір на клієнта й дату).
    merge('measurements', ofClient(pkg.measurements, fromId).map((m) => remapMeasurement(m, toId)));
  } else {
    const becomes = role || (pkg.kind === 'backup' ? pkg.meta.role : 'client');
    const toId = clientTargetOf(pkg);

    // Клієнт, що почав сам (або з іншою карткою), переходить на id з файлу — без втрат і дублів.
    if (role === 'client' && becomes === 'client' && toId && state.meta.clientId && state.meta.clientId !== toId) {
      const fromId = state.meta.clientId;
      for (const s of ofClient(state.sessions, fromId)) touch('sessions', remapSession(s, toId));
      for (const s of ofClient(state.settings, fromId)) {
        const moved = remapSetting(s, toId);
        const r = mergeEntities(work.settings, [moved], mergeSetting);
        for (const rec of r.changed) touch('settings', rec);
        if (!s.deleted) touch('settings', { ...s, deleted: true, updatedAt: Math.max(now, s.updatedAt + 1) });
      }
      for (const m of ofClient(state.measurements, fromId)) {
        const r = mergeEntities(work.measurements, [remapMeasurement(m, toId)], mergeMeasurement);
        for (const rec of r.changed) touch('measurements', rec);
        if (!m.deleted) touch('measurements', changeMeasurement(m, { ...m, deleted: true }, now));
      }
      const old = findById(state.clients, fromId);
      if (old && !old.deleted) touch('clients', { ...old, deleted: true, updatedAt: Math.max(now, old.updatedAt + 1) });
      meta.aliases = { ...(state.meta.aliases || {}), [fromId]: toId };
    }

    if (pkg.kind === 'trainer-to-client') {
      merge('clients', ofList(pkg.clients).filter((c) => c.id === toId), false);
      if (!findById(work.clients, toId)) touch('clients', { id: toId, name: pkg.client.name, updatedAt: pkg.createdAt });
      merge('equipment', pkg.equipment);
      merge('sessions', ofClient(pkg.sessions, toId));
      merge('settings', ofClient(pkg.settings, toId));
      merge('measurements', ofClient(pkg.measurements, toId));
    } else {
      merge('clients', pkg.clients);
      merge('equipment', pkg.equipment);
      merge('sessions', pkg.sessions);
      merge('settings', pkg.settings);
      merge('measurements', pkg.measurements || []);
      const m = pkg.meta;
      const aliases = { ...(m.aliases || {}), ...(state.meta.aliases || {}), ...(meta.aliases || {}) };
      if (JSON.stringify(aliases) !== JSON.stringify(state.meta.aliases || {})) meta.aliases = aliases;
      if (!state.meta.trainerName && m.trainerName) meta.trainerName = m.trainerName;
      const last = Math.max(state.meta.lastBackupAt || 0, m.lastBackupAt || 0, pkg.createdAt);
      if (last !== (state.meta.lastBackupAt || 0)) meta.lastBackupAt = last;
    }

    for (const key of ['gym', 'alternatives', 'goals', 'programs', 'receipts']) {
      const profiles = { ...state.meta[key] };
      const incoming = pkg.kind === 'backup' ? pkg.meta[key]
        : ['alternatives', 'goals', 'programs'].includes(key) && pkg[key] ? { [toId]: pkg[key] } : {};
      if (key === 'gym' && role === 'client' && toId && state.meta.clientId !== toId
        && profiles[state.meta.clientId] && !profiles[toId]) {
        profiles[toId] = profiles[state.meta.clientId];
        delete profiles[state.meta.clientId];
        meta[key] = profiles;
      }
      for (const [id, data] of Object.entries(incoming || {})) {
        if (!profiles[id] || data.updatedAt > profiles[id].updatedAt) {
          profiles[id] = data;
          meta[key] = profiles;
        }
      }
    }

    if (role !== becomes) meta.role = becomes;
    if (becomes === 'client' && toId && state.meta.clientId !== toId) meta.clientId = toId;
    if (pkg.kind === 'trainer-to-client' && pkg.from && pkg.from.name && state.meta.trainerName !== pkg.from.name) {
      meta.trainerName = pkg.from.name;
    }
  }

  const out = { meta };
  for (const k of ENTITY_KINDS) out[k] = [...changes[k].values()];
  return { state: out, summary, conflicts };
}

// Рішення людини отримує нову позначку навіть коли збіглося з пропозицією
// злиття. На іншому телефоні видно, що обидві версії вже розглянуто.
export function resolveMeasurements(changes, conflicts, answers, now = Date.now()) {
  if (!Array.isArray(answers) || answers.length !== conflicts.length ||
      conflicts.some((_, i) => !['local', 'file'].includes(answers[i]))) throw Error('measure-choice');
  const rows = new Map(changes.measurements.map(row => [row.id, row]));
  const edits = new Map();
  for (const [i, { row, key, before, after }] of conflicts.entries()) {
    const base = rows.get(row.id) || row;
    if (!edits.has(row.id)) edits.set(row.id, { base, values: { ...(base.deleted ? {} : base.values) }, keys: [] });
    const { values, keys } = edits.get(row.id);
    const chosen = answers[i] === 'local' ? before : after;
    if (chosen == null) delete values[key]; else values[key] = chosen;
    keys.push(key);
  }
  for (const { base, values, keys } of edits.values()) {
    rows.set(base.id, changeMeasurement(base, { ...base, deleted: false, values }, now, keys));
  }
  changes.measurements = [...rows.values()];
}

const ofList = (x) => (Array.isArray(x) ? x : []);

// --- нагадування й тексти ----------------------------------------------------------

export function changeRange(rows, range = {}) {
  let first = range.first || 0, last = range.last || 0;
  for (const row of rows) {
    const at = row?.updatedAt;
    if (!Number.isFinite(at) || at <= 0) continue; // початковий каталог має час 0
    if (!first || at < first) first = at;
    if (at > last) last = at;
  }
  return { first, last };
}

export function backupRange(state) {
  let range = {};
  for (const kind of ENTITY_KINDS) range = changeRange(state[kind] || [], range);
  return range;
}

/**
 * Чи показувати «Давно не зберігали копію»: понад 14 днів від останньої копії
 * (або, якщо копії не було, від найдавнішого незбереженого запису) і є записи, новіші за копію.
 */
export function backupDue(meta, changes, now = Date.now()) {
  const lastCopy = meta?.lastBackupAt || 0;
  let range = Array.isArray(changes) ? changeRange(changes) : changes || {};
  if (meta?.trainerChangedAt) range = changeRange([{ updatedAt: meta.trainerChangedAt }], range);
  for (const key of ['programs', 'goals', 'gym', 'alternatives']) {
    range = changeRange(Object.values(meta?.[key] || {}), range);
  }
  return range.last > lastCopy && now - (lastCopy || range.first) > BACKUP_DUE_DAYS * DAY;
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
const records = (n) => `${n} ${plural(n, 'запис', 'записи', 'записів')}`;
const settingsWord = (n) => `${n} ${plural(n, 'налаштування', 'налаштування', 'налаштувань')}`;
const machines = (n) => `${n} ${plural(n, 'тренажер', 'тренажери', 'тренажерів')}`;
const measures = (n) => `${n} ${plural(n, 'замір', 'заміри', 'замірів')}`;

/** «Додано 5 записів, оновлено 2 налаштування» | «Нового нічого». */
export function summaryText(summary) {
  const s = summary.sessions || emptyCount();
  const st = summary.settings || emptyCount();
  const eq = summary.equipment || emptyCount();
  const parts = [];
  if (s.added) parts.push(`додано ${records(s.added)}`);
  if (s.updated) parts.push(`оновлено ${records(s.updated)}`);
  if (s.removed) parts.push(`видалено ${records(s.removed)}`);
  const stn = st.added + st.updated + st.removed;
  if (stn) parts.push(`оновлено ${settingsWord(stn)}`);
  const eqn = eq.added + eq.updated + eq.removed;
  if (eqn) parts.push(`оновлено ${machines(eqn)}`);
  const ms = summary.measurements || emptyCount();
  if (ms.added) parts.push(`додано ${measures(ms.added)}`);
  if (ms.updated + ms.removed) parts.push(`оновлено ${measures(ms.updated + ms.removed)}`);
  if (!parts.length) return 'Нового нічого';
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
}

/** Ім'я файлу: журнал-<ім'я>-<дата>.json */
export function exchangeFileName(name, date = new Date()) {
  const clean = String(name || '').trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'дані';
  return `журнал-${clean}-${today(date)}.json`;
}
