import { exerciseWeightMode, isLegacyHandsSet, legacyHandsTotal } from './model.js';
import { firstDay, groupsFor } from './muscles.js';

const assisted = id => id === 'eq-17' || id === 'eq-20';
const round = n => Math.round(n * 1000) / 1000;
export const variant = set => JSON.stringify([set.leg || '', !!set.warmup,
  Object.entries(set.adj || {}).sort(([a], [b]) => a.localeCompare(b))]);

export function compareSets(sessions, date, sample) {
  const key = variant(sample);
  let previous = '', before = [];
  const current = [];
  for (const s of sessions) {
    if (s.deleted || s.date > date || s.date < previous) continue;
    const hits = s.sets.filter(set => variant(set) === key);
    if (!hits.length) continue;
    if (s.date === date) current.push(...hits);
    else {
      if (previous !== s.date) before = [];
      previous = s.date;
      before.push(...hits);
    }
  }
  return { previous, before, current };
}

// Обсяг у кг·повт. без маси тіла й противаги. Для парних ваг зберігаємо також окремі значення.
export function loadOf(eq, id, set) {
  const mode = exerciseWeightMode(eq, id);
  if (!eq || mode === 'cardio' || assisted(eq.id)) return null;
  if (mode === 'bodyweight') return set.extra || 0;
  if (isLegacyHandsSet(set)) return legacyHandsTotal(set);
  return Number.isFinite(set.weight) ? set.weight : null;
}

function empty() {
  return { days: 0, sets: 0, reps: 0, volume: 0, minutes: 0, warmups: 0, records: 0,
    feelings: [0, 0, 0, 0, 0], groups: {}, scores: [] };
}

export function analyse(sessions, equipment, end) {
  const machines = new Map(equipment.map(e => [e.id, e]));
  const days = new Map(), series = new Map(), best = new Map(), records = [];
  const ordered = sessions.filter(s => !s.deleted && s.date <= end && s.sets?.length)
    .sort((a, b) => a.date.localeCompare(b.date));
  for (const s of ordered) {
    if (!days.has(s.date)) days.set(s.date, { ...empty(), days: 1, marks: new Map() });
    const day = days.get(s.date);
    const eq = machines.get(s.equipmentId);
    const mode = exerciseWeightMode(eq, s.exerciseId);
    for (const set of s.sets) {
      if (set.warmup) { day.warmups++; continue; }
      if (set.minutes) { day.minutes += set.minutes; continue; }
      if (!set.reps) continue;
      day.sets++;
      day.reps += set.reps;
      if (set.feel) { day.feelings[set.feel - 1]++; day.scores.push(set.feel); }
      for (const group of groupsFor(s.exerciseId, eq)) day.groups[group] = (day.groups[group] || 0) + 1;
      if (!eq) continue;
      const kg = loadOf(eq, s.exerciseId, set);
      day.volume += (kg || 0) * set.reps;
      const key = JSON.stringify([eq.id, s.exerciseId, variant(set)]);
      if (!series.has(key)) series.set(key, { eq, id: s.exerciseId, sample: set, points: new Map() });
      const line = series.get(key);
      const mark = (type, value, extra = '') => {
        const code = JSON.stringify([key, type, extra]);
        const old = day.marks.get(code);
        if (!old || (type === 'assist' ? value < old.value : value > old.value)) {
          day.marks.set(code, { code, key, type, value, set, date: s.date });
        }
      };
      let metric = kg;
      if (assisted(eq.id)) {
        if (!Number.isFinite(set.weight)) continue;
        mark('assist', set.weight, set.reps);
        metric = set.weight;
      } else {
        if (kg > 0) mark('weight', kg);
        if (mode === 'bodyweight' && !kg) {
          mark(s.exerciseId === 'eq-bar-a' ? 'pullups' : 'bodyweight', set.reps);
          metric = set.reps;
        } else {
          const loadKey = mode === 'perHand' && isLegacyHandsSet(set) ? [set.left, set.right] : kg;
          mark('reps', set.reps, loadKey);
        }
      }
      // Для графіка повторень беремо лише власну вагу, гравітрон порівнюємо за числом повторень.
      const graphKey = assisted(eq.id) ? set.reps : 0;
      if (mode === 'bodyweight' && kg) continue;
      if (metric == null) continue;
      const point = line.points.get(s.date) || new Map();
      const old = point.get(graphKey);
      if (old == null || (assisted(eq.id) ? metric < old : metric > old)) point.set(graphKey, metric);
      line.points.set(s.date, point);
    }
  }
  // Новий результат мусить перевищити попередній день. Перша фіксація є базою.
  for (const [date, day] of days) {
    day.volume = round(day.volume);
    if (day.volume > 0) day.marks.set('volume', { code: 'volume', date, type: 'volume', value: day.volume });
    for (const mark of day.marks.values()) {
      const old = best.get(mark.code);
      if (old && !(mark.type === 'assist' ? mark.value < old.value : mark.value > old.value)) continue;
      best.set(mark.code, mark);
      if (old) {
        records.push({ ...mark, previous: old.value });
        day.records++;
      }
    }
    delete day.marks;
  }
  return { days, records: records.reverse(), best: [...best.values()], series };
}

export function periodStats(data, end, length) {
  const start = firstDay(end, length);
  const previousEnd = firstDay(start, 2);
  const previousStart = firstDay(previousEnd, length);
  const current = empty(), previous = empty();
  const size = Math.ceil(length / 12);
  const buckets = Array.from({ length: Math.ceil(length / size) }, (_, i) => ({
    date: firstDay(end, length - i * size), days: 0, scores: [],
  }));
  for (const [date, day] of data.days) {
    if (date < previousStart || date > end) continue;
    const totals = date >= start ? current : previous;
    for (const key of ['days', 'sets', 'reps', 'volume', 'minutes', 'warmups', 'records']) totals[key] += day[key];
    day.feelings.forEach((n, i) => { totals.feelings[i] += n; });
    for (const [group, n] of Object.entries(day.groups)) totals.groups[group] = (totals.groups[group] || 0) + n;
    if (date >= start) {
      const bucket = buckets[Math.floor((Date.parse(date) - Date.parse(start)) / 86400000 / size)];
      bucket.days++;
      bucket.scores.push(...day.scores);
    }
  }
  for (const t of [current, previous]) t.volume = round(t.volume);
  return { start, end, previousStart, previousEnd, current, previous, buckets,
    records: data.records.filter(r => r.date >= start && r.date <= end) };
}
