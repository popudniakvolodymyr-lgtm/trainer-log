import { h, mount } from './dom.js';
import { today, formatDate, formatNumber as num, formatSetLine, choiceLabels, FEELS, exerciseWeightMode } from '../core/model.js';
import { MUSCLES } from '../core/muscles.js';
import { analyse, periodStats, compareSets } from '../core/stats.js';

export function comparison(sessions, date, sample, line, choose) {
  const { previous, before, current } = compareSets(sessions, date, sample);
  const last = current.at(-1) || before.at(-1);
  if (!last) return { view: null, last: null };
  const cell = (set, day, n) => set ? h('button', {
    class: 'compare-pick', type: 'button',
    'aria-label': 'Підставити підхід ' + n + ' від ' + formatDate(day) + ', ' + line(set),
    onclick: () => choose(set, day, n),
  }, line(set)) : h('span', null, '—');
  const count = Math.max(before.length, current.length);
  const row = (n, a, b) => h('div', { class: 'compare-row' }, h('b', null, n), a, b);
  const caption = (day, n) => '№' + n + ' · ' + (day === today() ? 'сьогодні' : formatDate(day));
  const view = h('details', { class: 'set-compare' },
    h('summary'),
    h('p', { class: 'muted' }, 'Натисніть на підхід, щоб підставити його значення.'),
    row('№', h('span', null, previous ? formatDate(previous) : 'Минулого разу'), h('span', null, formatDate(date))),
    Array.from({ length: count }, (_, i) => row(i + 1, cell(before[i], previous, i + 1), cell(current[i], date, i + 1))));
  return { view, last, caption, source: current.length ? caption(date, current.length) : caption(previous, before.length) };
}

const titles = { weight: 'Вага', reps: 'Повторення з цією вагою', pullups: 'Підтягування',
  bodyweight: 'Повторення без додаткової ваги',
  assist: 'Найменша противага', volume: 'Обсяг за день' };
const range = (a, b) => formatDate(a) + ' – ' + formatDate(b);

function recordList(data, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, 'Поки немає рекордів.');
  return rows.map(r => {
    const line = data.series.get(r.key);
    const name = line?.eq.exercises.find(ex => ex.id === line.id)?.name;
    const unit = r.type === 'volume' ? ' кг·повт.' : ['assist','weight'].includes(r.type) ? ' кг' : ' повт.';
    const detail = line ? formatSetLine(line.eq, line.id, r.set) : null;
    return h('div', { class: 'record-item' },
      h('small', null, formatDate(r.date) + ' · ' + titles[r.type]),
      h('strong', null, name || (line ? line.eq.name : 'Усі вправи')),
      detail ? h('div', null, detail) : null,
      h('b', null, (r.previous !== undefined ? num(r.previous) + ' → ' : '') + num(r.value) + unit));
  });
}

function bars(buckets, score) {
  const values = buckets.map(b => score ? b.scores.length
    ? b.scores.reduce((a, n) => a + n, 0) / b.scores.length : null : b.days);
  const max = score ? 5 : Math.max(1, ...values);
  return h('div', { class: 'stat-bars' }, buckets.map((b, i) =>
    h('div', { title: formatDate(b.date) }, h('span', null, values[i] == null ? '–' : num(Math.round(values[i] * 10) / 10)),
      h('i', { style: { height: (values[i] || 0) / max * 54 + 'px' } }),
      h('small', null, i % 2 ? '' : formatDate(b.date).slice(0, 5)))));
}

// Окремі шкали, спільні дати. Одна точка не створює уявного тренду.
function trend(title, points, start, end, unit) {
  if (!points.length) return h('p', { class: 'muted' }, title + ' · немає даних за період');
  const values = points.map(p => p[1]);
  const low = Math.min(...values), high = Math.max(...values);
  const coords = points.map(([day, v]) => [
    7 + 286 * (Date.parse(day) - Date.parse(start)) / (Date.parse(end) - Date.parse(start)),
    high === low ? 35 : 61 - 52 * (v - low) / (high - low),
  ]);
  return h('div', { class: 'stat-trend' }, h('strong', null, title),
    h('div', null, num(values[0]) + (values.length > 1 ? ' → ' + num(values.at(-1)) : '') + ' ' + unit),
    h('svg', { viewBox: '0 0 300 70', 'aria-hidden': 'true' },
      h('polyline', { fill: 'none', stroke: 'currentColor', 'stroke-width': 2, points: coords.map(p => p.join(',')).join(' ') }),
      coords.map(([cx, cy]) => h('circle', { cx, cy, r: 3, fill: 'currentColor' }))),
    h('details', null, h('summary', null, 'Значення за датами'),
      points.map(([d, n]) => h('div', null, formatDate(d) + ' · ' + num(n) + ' ' + unit))));
}

function trends(data, measures, start, end) {
  const within = day => day >= start && day <= end;
  const lines = [];
  for (const { eq, id, sample, points } of data.series.values()) {
    const options = new Map();
    for (const [date, point] of points) {
      if (!within(date)) continue;
      for (const [reps, n] of point) {
        if (!options.has(reps)) options.set(reps, []);
        options.get(reps).push([date, n]);
      }
    }
    for (const [reps, series] of options) {
      const name = eq.exercises.find(ex => ex.id === id)?.name || eq.name;
      const side = sample.leg === 'left' ? 'ліва нога' : sample.leg === 'right' ? 'права нога' : '';
      const label = [name, ...choiceLabels(eq, sample.adj), side, reps ? reps + ' повт.' : ''].filter(Boolean).join(' · ');
      const own = exerciseWeightMode(eq, id) === 'bodyweight';
      lines.push({ label, series, title: reps ? 'Найменша противага' : own ? 'Без додаткової ваги' : 'Найбільша вага за день',
        unit: own ? 'повт.' : 'кг' });
    }
  }
  const weights = measures.filter(m => !m.deleted && within(m.date) && Number.isFinite(m.values?.weight))
    .map(m => [m.date, m.values.weight]).sort(([a], [b]) => a.localeCompare(b));
  const body = trend('Вага тіла', weights, start, end, 'кг');
  if (!lines.length) return body;
  const plot = h('div');
  const select = h('select', { class: 'input', 'aria-label': 'Вправа для графіка' },
    lines.map((l, i) => h('option', { value: String(i) }, l.label)));
  const draw = () => {
    const l = lines[select.selectedIndex];
    mount(plot, trend(l.title, l.series, start, end, l.unit));
  };
  select.onchange = draw;
  draw();
  return h('div', { class: 'stack' }, select, plot, body);
}

export function statsView({ clientId, sessions, equipment, todayStr, view, onView, measurements }) {
  const data = analyse(sessions.filter(s => s.clientId === clientId), equipment, todayStr);
  let length = view.statDays || 30;
  const content = h('div');
  const buttons = [7, 30, 90, 365].map(n => h('button', { type: 'button',
    onclick: () => { length = n; onView({ statDays: n }); draw(); } }, n + ' дн.'));
  function draw() {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String([7, 30, 90, 365][i] === length)));
    const period = periodStats(data, todayStr, length);
    const { current: c, previous: p, start, end, buckets } = period;
    const metrics = { days: 'Дні тренувань', sets: 'Робочі підходи', reps: 'Повторення',
      volume: 'Обсяг, кг·повт.', records: 'Рекорди', minutes: 'Кардіо, хв', warmups: 'Розминка' };
    const groups = Object.entries(c.groups).sort((a, b) => b[1] - a[1]);
    const row = (a, b, d) => h('div', { class: 'stat-row' }, h('span', null, a), h('strong', null, b), h('span', null, d));
    mount(content,
      h('section', { class: 'card' }, h('h2', null, range(start, end)),
        h('small', { class: 'muted' }, 'Попередній період · ' + range(period.previousStart, period.previousEnd)),
        row('Показник', 'Зараз', 'Раніше'),
        Object.entries(metrics).map(([k, label]) => row(label, num(c[k]), num(p[k]))),
        h('details', null, h('summary', null, 'Як рахуємо обсяг'),
          h('p', null, 'Вага × повторення. Для двох сторін додаємо вагу ліворуч і праворуч. На штанзі враховуємо загальну вагу, у вправах із власною вагою лише додаткову. Противага, маса тіла, кардіо й розминка в обсяг не входять.'))),
      h('section', { class: 'card' }, h('h2', null, 'Особисті рекорди'),
        h('small', { class: 'muted' }, 'Перша фіксація — початкова точка. Рекорд зараховуємо за покращення в інший день.'),
        h('details', null, h('summary', null, 'Нові за період · ' + c.records), recordList(data, period.records)),
        h('details', null, h('summary', null, 'Найкращі результати за весь час'), recordList(data, data.best))),
      h('section', { class: 'card' }, h('h2', null, 'Частота тренувань'),
        h('small', null, 'Дні з вправами · один стовпчик за ' + Math.ceil(length / 12) + ' дн.'), bars(buckets, false),
        h('h2', null, 'Середня складність · 1–5'), bars(buckets, true),
        h('div', { class: 'stat-feels' }, FEELS.map((f, i) => h('span', { title: f.label }, f.emoji, ' ', c.feelings[i])))),
      h('section', { class: 'card' }, h('h2', null, 'Підходи за групами м’язів'),
        groups.length ? groups.map(([key, count]) => h('div', { class: 'goal-line' }, MUSCLES[key], h('b', null, count)))
          : 'Немає робочих підходів'),
      h('section', { class: 'card' }, h('h2', null, 'Сила та вага тіла'),
        trends(data, measurements, start, end)));
  }
  draw();
  return h('div', { class: 'stats' }, h('div', { class: 'mm-period' }, buttons), content);
}
