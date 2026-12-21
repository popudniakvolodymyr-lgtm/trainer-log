import { matchesSearch } from './catalog.js';
import { today } from './model.js';

export function searchExercises(equipment, query) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return equipment.flatMap(eq => {
    const remaining = words.filter(word => !matchesSearch(eq, word));
    if (!remaining.length) return [{ eq }];
    const hits = (eq.exercises || []).filter(ex => !ex.deleted && remaining.every(word =>
      ex.name.toLowerCase().includes(word)));
    return hits.map(ex => ({ eq, ex }));
  });
}

// Суперсет є взаємною парою. Заміна будь-якого учасника звільняє попереднього партнера.
export function favoriteChange(profile, id, exact) {
  const field = exact ? 'favoriteExercises' : 'favorites';
  const ids = new Set(profile[field]);
  if (!ids.delete(id)) ids.add(id);
  return { [field]: [...ids] };
}

// У кросовера шість незалежних історій. Не згортаємо їх до однієї кнопки.
export function recentExercises(sessions, upTo = null) {
  const latest = new Map();
  for (const row of sessions) {
    if (row.deleted || !row.sets?.length || !row.exerciseId || (upTo && row.date > upTo)) continue;
    const prev = latest.get(row.exerciseId);
    if (!prev || row.date > prev.date || (row.date === prev.date && row.updatedAt > (prev.updatedAt || 0))) {
      latest.set(row.exerciseId, row);
    }
  }
  return [...latest.values()].sort((a, b) => b.date.localeCompare(a.date)
    || (b.updatedAt || 0) - (a.updatedAt || 0) || a.exerciseId.localeCompare(b.exerciseId));
}

export function pairExercises(current, a, b) {
  const pairs = { ...current };
  for (const id of [a, b]) {
    if (!id) continue;
    delete pairs[pairs[id]];
    delete pairs[id];
  }
  if (b && a !== b) { pairs[a] = b; pairs[b] = a; }
  return pairs;
}

export function summaryForDay(sessions, date) {
  const exercises = new Set();
  let work = 0, warm = 0, minutes = 0;
  for (const s of sessions) {
    if (s.deleted || s.date !== date) continue;
    for (const set of s.sets || []) {
      exercises.add(s.exerciseId);
      if (set.minutes) minutes += set.minutes;
      else if (set.warmup) warm++;
      else work++;
    }
  }
  return { exercises: exercises.size, work, warm, minutes };
}

export function workoutChange(profile, now = Date.now()) {
  if (!profile.started) return { started: now };
  const date = today(new Date(profile.started));
  const durations = { ...profile.durations };
  durations[date] = (durations[date] || 0) + Math.max(0, now - profile.started);
  return { started: null, durations };
}

export const profileOf = (meta, id) => meta.gym?.[id] || {};
export const rulesOf = (meta, id) => meta.alternatives?.[id]?.rules || {};

export function validGym(meta, isId) {
  const dict = (obj, valid) => obj && typeof obj === 'object' && !Array.isArray(obj)
    && Object.entries(obj).every(([k, v]) => isId(k) && valid(v));
  const list = arr => Array.isArray(arr) && arr.every(isId);
  const time = v => Number.isSafeInteger(v) && v >= 0;
  return (meta.alternatives === undefined || dict(meta.alternatives, x => x && time(x.updatedAt) && dict(x.rules, list)))
    && (meta.gym === undefined || dict(meta.gym, p => p && time(p.updatedAt)
      && (p.favorites === undefined || list(p.favorites))
      && (p.favoriteExercises === undefined || list(p.favoriteExercises))
      && (p.rest === undefined || dict(p.rest, n => Number.isInteger(n) && n >= 5 && n <= 3600))
      && (p.pairs === undefined || dict(p.pairs, isId))
      && (p.archived === undefined || typeof p.archived === 'boolean')
      && (p.started == null || time(p.started))
      && (p.durations === undefined || dict(p.durations, time))));
}
