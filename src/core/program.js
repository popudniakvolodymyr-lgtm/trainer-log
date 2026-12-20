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

// Один запис закриває лише одну вправу в плані на свою дату.
// Зв’язок із погодженою заміною зберігається в самому підході, а не в лічильнику.
export function planProgress(rows, sessions, date) {
  const today = sessions.filter(s => !s.deleted && s.date === date);
  const items = rows.map(row => {
    let direct = 0, substituted = 0;
    for (const session of today) {
      for (const set of session.sets || []) {
        if (set.warmup) continue;
        const amount = row.minutes ? (set.minutes || 0) : Number(set.reps > 0);
        const target = set.planFor || session;
        if (target.date !== date || target.exerciseId !== row.exerciseId || target.equipmentId !== row.equipmentId) continue;
        if (set.planFor) substituted += amount;
        else direct += amount;
      }
    }
    const done = direct + substituted;
    const remaining = Math.max(0, (row.minutes || row.sets) - done);
    return { ...row, done, direct, substituted, remaining };
  });
  return { items, completed: items.filter(item => !item.remaining).length, next: items.find(item => item.remaining) };
}

export function substitutionOptions(meta, clientId, date, actualId, cardio, sessions) {
  const rules = meta.alternatives?.[clientId]?.rules || {};
  const allowed = programFor(meta, clientId)[weekday(date)].filter(row =>
    row.exerciseId !== actualId && !!row.minutes === cardio && rules[row.exerciseId]?.includes(actualId));
  return planProgress(allowed, sessions, date).items.filter(row => row.remaining > 0);
}
