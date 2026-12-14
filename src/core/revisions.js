// Метадані окремо від значень підходів, щоб не передавати id в новий підхід через форму.
// Старі копії однієї сесії на двох телефонах отримають однакові ключі за індексом.
import { uuid } from './model.js';

export function tracked(s) {
  if (s.setMeta) return s;
  const sets = s.sets || [];
  const at = s.updatedAt || 0;
  const ids = sets.map((_, i) => ({ id: 'old-' + i, createdAt: 0, updatedAt: at }));
  return { ...s, deleted: !!s.deleted, createdAt: s.createdAt ?? at, sets: s.deleted ? [] : sets,
    setMeta: s.deleted ? [] : ids, removedSets: s.deleted ? ids : [] };
}

export function changeSet(source, index, value) {
  const s = tracked(source);
  const at = Math.max(Date.now(), (s.updatedAt || 0) + 1);
  const sets = [...s.sets], setMeta = [...s.setMeta], removedSets = [...s.removedSets];
  if (index === null) {
    sets.push(value);
    setMeta.push({ id: uuid(), createdAt: at, updatedAt: at });
  } else {
    if (!setMeta[index]) throw new Error('Підхід уже змінено. Відкрийте вправу знову.');
    const stamp = { ...setMeta[index], updatedAt: at };
    if (value === null) {
      removedSets.push(stamp);
      removedSets.sort(order);
      sets.splice(index, 1);
      setMeta.splice(index, 1);
    } else {
      sets[index] = value;
      setMeta[index] = stamp;
    }
  }
  return { ...s, createdAt: s.deleted ? at : s.createdAt, updatedAt: at,
    sets, setMeta, removedSets, deleted: !sets.length };
}

export function dropSession(source, updatedAt) {
  const s = tracked(source);
  const removedSets = [...s.removedSets, ...s.setMeta.map(m => ({ ...m, updatedAt }))];
  return { ...s, sets: [], setMeta: [], removedSets: removedSets.sort(order), updatedAt, deleted: true };
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const newer = (a, b) => a.updatedAt - b.updatedAt || compare(JSON.stringify(a), JSON.stringify(b));
const order = (a, b) => a.createdAt - b.createdAt
  || (a.id.startsWith('old-') && b.id.startsWith('old-') ? Number(a.id.slice(4)) - Number(b.id.slice(4)) : 0)
  || compare(a.id, b.id);

export function mergeSession(left, right) {
  if (['clientId', 'equipmentId', 'exerciseId', 'date'].some(k => left[k] !== right[k])) {
    throw new Error('Запис у файлі належить іншій картці, даті або вправі.');
  }
  const a = tracked(left), b = tracked(right);
  const rows = new Map();
  function add(m, set) {
    const old = rows.get(m.id);
    // За однакового часу видалення має перевагу. Інші нічиї вирішуються однаково на обох телефонах.
    if (!old || (m.updatedAt - old.m.updatedAt || Number(!set) - Number(!old.set)
      || compare(JSON.stringify(set), JSON.stringify(old.set))) > 0) rows.set(m.id, { m, set });
  }
  for (const s of [a, b]) {
    s.setMeta.forEach((m, i) => add(m, s.sets[i]));
    s.removedSets.forEach(m => add(m, null));
  }
  const sets = [], setMeta = [], removedSets = [];
  for (const { m, set } of [...rows.values()].sort((x, y) => order(x.m, y.m))) {
    if (set) { sets.push(set); setMeta.push(m); }
    else removedSets.push(m);
  }
  return { ...(newer(a, b) >= 0 ? a : b), sets, setMeta, removedSets, deleted: !sets.length };
}

export function settingEvents(s) {
  if (!s) return [];
  return s.history || [{ updatedAt: s.updatedAt, value: s.deleted ? null : s.value ?? null, by: s.by || null }];
}

export function mergeSetting(a, b) {
  if (!a.history && !b.history && a.updatedAt === b.updatedAt
    && a.value === b.value && a.by === b.by && !!a.deleted === !!b.deleted) return a;
  const events = [...settingEvents(a), ...settingEvents(b)];
  const history = [...new Map(events.map(e => [JSON.stringify([e.updatedAt, e.value, e.by]), e])).values()].sort(newer);
  const { history: ha, ...first } = a;
  const { history: hb, ...second } = b;
  return { ...(newer(first, second) >= 0 ? first : second), history };
}

// Скасування — нова ревізія того самого підходу. Її отримає й другий телефон.
export function reverseSet(before, after) {
  const old = before && tracked(before);
  const added = after.setMeta.findIndex(m => !old?.setMeta.some(prev => prev.id === m.id));
  if (added >= 0) return changeSet(after, added, null);
  const updatedAt = Math.max(Date.now(), after.updatedAt + 1);
  return { ...old, updatedAt, setMeta: old.setMeta.map(m =>
    after.setMeta.some(next => next.id === m.id && next.updatedAt === m.updatedAt)
      ? m : { ...m, updatedAt }) };
}
