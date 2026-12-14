// Ключі каталогу не залежать від перейменувань тренером. Групи — основні для вправи.
export const MUSCLES = Object.freeze({
  chest: 'Груди', back: 'Спина', shoulders: 'Плечі', biceps: 'Біцепси', triceps: 'Трицепси',
  core: 'Прес', glutes: 'Сідниці', quads: 'Квадрицепси', hamstrings: 'Задня поверхня стегна',
  adductors: 'Внутрішня поверхня стегна', calves: 'Литки',
});

const exercises = {
  chest: '01-a 02-a 03-a crossover-a crossover-b db-press-a db-fly-a bb-bench-a bb-incline-a',
  back: '20-a 21-a 22-a 23-a 24-a 25-a 26-a crossover-f db-row-a bb-row-a bar-a bb-deadlift-a',
  shoulders: '03-b 12-a 13-a 14-a crossover-c db-lateral-a db-front-a db-seated-press-a bb-ohp-a bb-upright-row-a',
  biceps: '19-a crossover-e db-curl-a db-bench-curl-a db-hammer-a bb-curl-a',
  triceps: '17-a 18-a crossover-d db-overhead-a bb-skull-a',
  core: '15-a 15-b',
  glutes: '04-a 05-a 08-a 09-a db-lunge-a db-squat-a bb-deadlift-a bb-romanian-a bb-squat-a bb-hip-thrust-a',
  quads: '04-a 05-a 08-a 10-a db-lunge-a db-squat-a bb-squat-a',
  hamstrings: '07-a bb-romanian-a bb-deadlift-a',
  adductors: '06-a',
  calves: 'calf-seated-a',
};

const targets = new Map();
for (const [group, names] of Object.entries(exercises)) {
  for (const name of names.split(' ')) {
    const id = 'eq-' + name;
    if (!targets.has(id)) targets.set(id, []);
    targets.get(id).push(group);
  }
}

export const groupsFor = id => targets.get(id) || [];
export const level = n => n === 0 ? 0 : n <= 5 ? 1 : n <= 10 ? 2 : n <= 15 ? 3 : 4;

// Календарні дні включно з останнім днем. UTC лише для арифметики без переходів літнього часу.
export function firstDay(end, days) {
  const date = new Date(end + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - days + 1);
  return date.toISOString().slice(0, 10);
}

export function muscleLoad(sessions, clientId, end, days) {
  const start = firstDay(end, days);
  const groups = Object.fromEntries(Object.keys(MUSCLES).map(key => [key, { count: 0, rows: new Map() }]));
  const other = { count: 0, rows: new Map() };
  let total = 0, warmups = 0;
  const dates = new Set();
  for (const s of sessions) {
    if (s.clientId !== clientId || s.deleted || s.date < start || s.date > end || s.equipmentId === 'eq-cardio') continue;
    const strength = (s.sets || []).filter(set => set?.reps > 0);
    const count = strength.filter(set => !set.warmup).length;
    warmups += strength.length - count;
    if (!count) continue;
    const keys = groupsFor(s.exerciseId);
    if (keys.length) { total += count; dates.add(s.date); }
    for (const group of keys.length ? keys.map(k => groups[k]) : [other]) {
      const id = s.equipmentId + '|' + s.exerciseId;
      const row = group.rows.get(id) || { equipmentId: s.equipmentId, exerciseId: s.exerciseId, count: 0, last: '' };
      row.count += count;
      if (s.date > row.last) row.last = s.date;
      group.rows.set(id, row);
      group.count += count;
    }
  }
  return { start, end, groups, other, total, warmups, workouts: dates.size };
}
