import { exerciseWeightMode } from './model.js';

export const weekday = date => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
export const week = () => Array.from({ length: 7 }, () => []);
export const programFor = (meta, id) => meta.programs?.[id]?.days || week();

export function validProgram(p, isId) {
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  return p && Number.isSafeInteger(p.updatedAt) && Array.isArray(p.days) && p.days.length === 7
    && p.days.every(day => Array.isArray(day) && day.every(r => r && isId(r.equipmentId) && isId(r.exerciseId)
      && (r.minutes !== undefined ? integer(r.minutes, 1, 1440)
        && ['sets', 'min', 'max', 'rest'].every(k => r[k] === undefined)
        : integer(r.sets, 1, 100) && integer(r.min, 1, 10000) && integer(r.max, r.min, 10000)
          && integer(r.rest, 5, 3600)))
      && new Set(day.map(r => r.exerciseId)).size === day.length);
}

export function programOptions(equipment) {
  return equipment.flatMap(eq => eq.deleted || eq.hidden ? [] : eq.exercises.filter(ex => !ex.deleted)
    .map(ex => ({ exerciseId: ex.id, equipmentId: eq.id,
      name: ex.name === eq.name ? eq.name : eq.name + ' · ' + ex.name,
      cardio: exerciseWeightMode(eq, ex.id) === 'cardio' }))).sort((a, b) => a.name.localeCompare(b.name, 'uk'));
}

export function planProgress(rows, sessions, date) {
  const items = rows.map(row => {
    const sets = sessions.filter(s => !s.deleted && s.date === date && s.exerciseId === row.exerciseId
      && s.equipmentId === row.equipmentId).flatMap(s => s.sets || []).filter(set => !set.warmup);
    const done = row.minutes ? sets.reduce((sum, s) => sum + (s.minutes || 0), 0) : sets.filter(s => s.reps > 0).length;
    const remaining = Math.max(0, (row.minutes || row.sets) - done);
    return { ...row, done, remaining };
  });
  return { items, completed: items.filter(item => !item.remaining).length, next: items.find(item => item.remaining) };
}
