import { exerciseWeightMode, isLegacyHandsSet, legacyHandsTotal, today } from './model.js';

const age = (now, date) => (Date.parse(now) - Date.parse(date)) / 86400000;
const active = (s, now) => !s.deleted && s.date <= now && s.sets?.length;

export function activity(sessions, now, receipt) {
  return activityOnDates(sessions.filter(s => active(s, now)).map(s => s.date), now, receipt);
}

export function activityOnDates(dates, now, receipt) {
  const days = new Set();
  let last = null;
  for (const date of dates) {
    if (date > now) continue;
    if (!last || date > last) last = date;
    if (date.slice(0, 7) === now.slice(0, 7)) days.add(date);
  }
  const gap = last ? age(now, last) : null;
  const source = receipt ? today(new Date(receipt.createdAt)) : null;
  const fresh = source && age(now, source) >= 0 && age(now, source) < 7;
  // Без свіжого файлу відсутність записів не доводить пропуск занять.
  const status = !last ? 'empty' : gap < 7 ? 'recent' : fresh ? 'break' : 'stale';
  return { last, count: days.size, gap, status, source };
}

export function weightModeForGoal(eq, id) {
  if (!eq || ['eq-17', 'eq-20'].includes(eq.id)) return null; // у гравітроні записана противага
  const mode = exerciseWeightMode(eq, id);
  return ['single', 'legs', 'perHand'].includes(mode) ? mode : null;
}

function valueFor(goal, mode, set) {
  if (set.warmup || !set.reps) return null;
  if (goal.type === 'pullups') return set.extra ? null : set.reps;
  if (!mode || set.reps < goal.reps) return null;
  if (mode === 'perHand') {
    return Number.isFinite(set.left) && Number.isFinite(set.right) ? Math.min(set.left, set.right) : null;
  }
  if (mode === 'legs' && (set.leg || isLegacyHandsSet(set))) return null;
  return isLegacyHandsSet(set) ? legacyHandsTotal(set) : set.weight;
}

// Для сили показуємо найкращий результат останнього дня, коли виконано умови цілі.
export function goalProgress(goal, sessions, equipment, now) {
  let value = 0, date = null;
  const visits = goal.type === 'visits';
  if (visits) value = activity(sessions, now).count;
  else {
    const id = goal.type === 'pullups' ? 'eq-bar-a' : goal.exerciseId;
    const eqId = goal.type === 'pullups' ? 'eq-bar' : goal.equipmentId;
    const mode = weightModeForGoal(equipment.find(eq => eq.id === eqId), id);
    for (const s of sessions) {
      if (!active(s, now) || s.exerciseId !== id || s.equipmentId !== eqId || (date && s.date < date)) continue;
      for (const set of s.sets) {
        const n = valueFor(goal, mode, set);
        if (!Number.isFinite(n)) continue;
        value = s.date === date ? Math.max(value, n) : n;
        date = s.date;
      }
    }
  }
  const done = value >= goal.target;
  const percent = done ? 100 : Math.min(99.9, Math.round(value / goal.target * 1000) / 10);
  return { value, date, done, percent, hasData: visits || !!date };
}

export function validGoals(profile, isId) {
  if (!profile || !Number.isSafeInteger(profile.updatedAt) || !Array.isArray(profile.items)) return false;
  const ids = new Set();
  return profile.items.every(g => {
    if (!g || !isId(g.id) || ids.has(g.id) || !Number.isFinite(g.target) || g.target <= 0) return false;
    ids.add(g.id);
    if (g.type === 'visits') return Number.isInteger(g.target) && g.target <= 31;
    if (g.type === 'pullups') return Number.isInteger(g.target) && g.target <= 10000;
    return g.type === 'weight' && isId(g.exerciseId) && isId(g.equipmentId)
      && Number.isInteger(g.reps) && g.reps > 0 && g.reps <= 10000 && g.target <= 10000;
  });
}
