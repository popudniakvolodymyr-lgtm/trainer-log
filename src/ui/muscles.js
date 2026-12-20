import { h, sheet } from './dom.js';
import { formatDate, formatNumber } from '../core/model.js';
import { MUSCLES, muscleLoad, level, weeklyAverage } from '../core/muscles.js';

// Праві половини силуетів з єдиною віссю симетрії x=80. Обидві сторони — одна зона натискання.
const outline = [
  'M79 4 Q98 3 95 27 L97 25 Q98 34 94 35 L91 41 L92 47 Q98 52 113 55 Q132 55 132 81 L136 107 Q143 117 145 130 L151 153 Q161 162 157 176 L152 183 L147 181 L145 168 L140 172 L141 161 L143 156 Q132 139 125 118 L120 111 L112 92 L104 121 L107 144 Q119 166 117 198 L112 230 Q115 241 111 252 Q120 271 114 295 L111 320 L121 335 Q124 341 115 341 L101 341 Q94 339 98 325 L97 310 Q86 282 93 260 L93 248 Q88 237 89 225 L82 192 L80 178 L79 178Z',
];
const limbs = [
  'M126 115 Q133 128 144 154 Q139 132 132 114Z',
  'M134 113 Q145 122 148 151 L142 136Z',
  'M98 317 L94 277 L104 267 L109 295 L109 319 Q104 323 98 317Z',
  'M91 38 L91 49 L106 55 L86 59 L83 46Z',
];
const front = {
  shoulders: ['M104 56 Q129 51 131 80 Q125 72 116 73 Q112 63 104 56Z'],
  chest: ['M81 62 Q91 57 103 58 Q114 65 115 78 Q105 94 83 87 Q80 83 81 62Z'],
  biceps: ['M116 76 Q124 72 129 82 Q133 97 130 110 Q118 106 114 89Z',
    'M113 91 Q117 106 128 112 L122 112 Q115 107 113 91Z'],
  core: ['M82 91 Q91 91 94 94 L93 104 Q87 101 82 104Z',
    'M82 106 Q88 103 93 106 L93 117 Q87 114 82 117Z',
    'M82 119 Q87 116 93 119 L92 131 Q87 129 82 132Z',
    'M82 134 Q87 131 92 134 Q91 151 82 159Z',
    'M97 93 L110 87 L105 108 L96 116Z',
    'M96 119 L103 111 Q100 131 106 144 L93 152Z'],
  adductors: ['M82 165 L105 146 Q95 164 88 201 Q82 186 82 165Z'],
  quads: ['M106 149 Q117 167 115 198 Q114 216 109 229 Q110 196 102 178Z',
    'M101 159 Q95 178 94 197 L102 228 Q114 198 101 159Z',
    'M92 194 Q91 216 101 231 Q91 237 90 218Z'],
  calves: ['M111 257 Q118 270 110 301 Q112 282 107 269Z',
    'M95 257 Q89 270 96 296 L99 268Z'],
};
const rear = {
  shoulders: ['M104 57 Q128 51 131 81 Q122 73 111 72Z'],
  back: ['M81 46 L104 58 L109 72 Q93 80 81 104Z',
    'M83 106 Q98 78 111 74 L115 86 Q103 112 97 123 L92 140 L84 134Z',
    'M82 109 L89 124 L83 135Z', 'M101 118 L104 139 L95 143Z'],
  triceps: ['M116 76 Q128 76 131 90 L132 110 L125 100 L123 111 Q115 103 114 90Z'],
  glutes: ['M82 141 Q95 148 105 140 Q114 151 114 172 Q101 186 82 174Z'],
  hamstrings: ['M85 179 Q93 184 100 183 L99 205 L94 234 Q89 214 85 179Z',
    'M103 183 L114 176 Q118 201 108 235 L101 213Z',
    'M100 215 L105 236 L97 237Z'],
  calves: ['M98 248 Q104 248 104 265 Q105 281 99 291 Q88 279 95 257Z',
    'M106 249 Q117 261 114 281 L109 294 Q105 287 106 249Z'],
};

function figure(shapes, groups, label, open) {
  const pair = paths => [null, 'translate(160 0) scale(-1 1)'].map(transform =>
    h('g', { transform }, paths.map(d => h('path', { d }))));
  return h('div', { class: 'mm-figure' },
    h('svg', { viewBox: '0 0 160 346', 'aria-hidden': 'true' },
      h('g', { class: 'mm-body' }, pair(outline),
        h('path', { d: 'M78 5H82V176H78Z', stroke: 'none' })),
      h('g', { class: 'mm-relief' }, pair(limbs)),
      Object.entries(shapes).map(([key, paths]) =>
        h('g', { class: 'mm-zone mm-' + level(groups[key].count), dataset: { muscle: key },
          onclick: () => open(key) }, pair(paths)))),
    h('span', null, label));
}

const periods = [[1, 'День'], [7, '7 днів'], [30, '30 днів'], [90, '90 днів']];
const amount = n => n + ' ' + (n % 100 >= 11 && n % 100 <= 14 ? 'підходів'
  : n % 10 === 1 ? 'підхід' : [2, 3, 4].includes(n % 10) ? 'підходи' : 'підходів');

export function musclesView({ sessions, equipment, clientId, todayStr, view, onView, onLeave, navigate }) {
  let days = view.loadDays || 7;
  let average = !!view.loadAverage;
  let end = view.loadEnd && view.loadEnd <= todayStr ? view.loadEnd : todayStr;
  const eqs = new Map(equipment.map(eq => [eq.id, eq]));
  const output = h('div', { class: 'mm-output', 'aria-live': 'polite' });
  const picker = h('input', { type: 'date', max: todayStr, value: end, 'aria-label': 'Кінець періоду',
    onchange: () => {
      if (!picker.value || picker.value > todayStr) { picker.value = end; return; }
      end = picker.value;
      refresh();
    } });
  const buttons = periods.map(([value, name]) => h('button', { type: 'button',
    onclick: () => { days = value; refresh(); } }, name));
  function refresh() {
    onView({ loadDays: days, loadAverage: average, loadEnd: end === todayStr ? null : end });
    draw();
  }
  function draw() {
    const { groups, other, start, total, warmups, workouts, first, last } = muscleLoad(sessions, clientId, end, days, equipment);
    const perWeek = days > 7 && average;
    const weekly = n => formatNumber(weeklyAverage(n, days));
    const display = Object.fromEntries(Object.entries(groups).map(([key, g]) =>
      [key, { count: perWeek ? weeklyAverage(g.count, days) : g.count }]));
    const toggle = (label, mode) => h('button', { type: 'button', 'aria-pressed': String(mode === average),
      onclick: () => { average = mode; refresh(); } }, label);
    buttons.forEach((btn, i) => btn.setAttribute('aria-pressed', String(days === periods[i][0])));
    const range = (days === 1 ? '' : formatDate(start) + ' – ') + formatDate(end);
    function open(key) {
      const group = groups[key] || other;
      const rows = [...group.rows.values()].sort((a, b) => b.last.localeCompare(a.last) || b.count - a.count);
      const panel = sheet(h('div', { class: 'mm-details' },
        h('div', { class: 'muted' }, range),
        h('h2', null, amount(group.count)),
        days > 7 ? h('p', null, 'У середньому за 7 днів · ' + weekly(group.count)) : null,
        rows.length ? h('p', null, 'Останнє виконання за період · ' + formatDate(rows[0].last))
          : h('p', null, 'За цей період підходів немає.'),
        rows.map(row => {
          const eq = eqs.get(row.equipmentId);
          const ex = eq?.exercises?.find(e => e.id === row.exerciseId);
          const link = ex && !ex.deleted;
          return h(link ? 'a' : 'div', { class: 'mm-row', href: link
            ? '#/client/' + clientId + '/eq/' + eq.id + '/' + ex.id : null, onclick: link ? event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onLeave();
              panel.close();
              navigate(event.currentTarget.getAttribute('href'));
            } : null },
          h('span', null, ex?.name || eq?.name || 'Вправа поза каталогом',
            h('small', { class: 'muted' }, formatDate(row.last))),
          h('strong', null, row.count), link ? '›' : null);
        })), { title: MUSCLES[key] || 'Без групи' });
    }
    const keys = Object.keys(groups).sort((a, b) => groups[b].count - groups[a].count);
    output.replaceChildren(
      h('section', { class: 'card mm-card' },
        h('div', { class: 'mm-total' }, h('strong', null, amount(total)), h('span', null, range)),
        ...(days > 7 ? [h('div', { class: 'mm-average' },
          h('b', null, 'За 7 днів у середньому · ' + weekly(total)),
          first ? h('small', null, 'Записи · ' + formatDate(first) + (first === last ? '' : ' – ' + formatDate(last))) : null),
        h('div', { class: 'mm-scale', role: 'group', 'aria-label': 'Колір карти' },
          toggle('Сума', false), toggle('За 7 днів', true))] : []),
        ...(warmups ? [h('p', { class: 'muted' }, 'Окремо розминка · ' + amount(warmups))] : []),
        h('div', { class: 'mm-figures' }, figure(front, display, 'Спереду', open), figure(rear, display, 'Ззаду', open)),
        h('div', { class: 'mm-legend', 'aria-label': 'Кількість підходів' },
          (perWeek ? ['0', '≤5', '≤10', '≤15', '>15'] : ['0', '1–5', '6–10', '11–15', '16+']).map((n, i) => h('span', { class: 'mm-' + i }, n))),
        h('p', { class: 'muted' }, total ? 'Натисніть на м’яз або назву групи, щоб побачити вправи.'
          : 'За цей період немає підходів для карти. Виберіть інший період або запишіть вправу.')),
      h('div', { class: 'mm-total' }, h('h2', null, 'Групи м’язів'), h('span', null, 'Днів із вправами · ' + workouts)),
      h('div', { class: 'mm-list' }, keys.map(key => h('button', { type: 'button',
        class: 'mm-row mm-' + level(display[key].count), onclick: () => open(key) },
        h('i'), h('span', null, MUSCLES[key]), h('strong', null, groups[key].count, days > 7
          ? h('small', null, weekly(groups[key].count) + ' / 7 дн.') : null), '›'))),
      other.count ? h('button', { type: 'button', class: 'btn', onclick: () => open('other') },
        'Без групи · ' + amount(other.count)) : null,
      h('details', null, h('summary', null, 'Як рахуємо підходи'),
        h('p', null, 'Середнє за 7 календарних днів — сума за вибраний період, помножена на 7 і поділена на кількість днів у ньому. Дні без записів теж входять у розрахунок.'),
        h('p', null, 'Один запис — один підхід, навіть коли вказані дві ваги. Окремі записи для лівої та правої сторони рахуємо окремо. Позначені розминкові підходи рахуємо окремо, без зміни кольорів карти.'),
        h('p', null, 'Підхід додається до кожної основної групи вправи. Наприклад, присідання зараховуємо квадрицепсам і сідницям, а в підсумку — один раз. Допоміжні м’язи окремо не рахуємо.'),
        h('p', null, 'Кардіо й вправи без групи не входять у підсумок. Колір показує кількість підходів, без урахування ваги, повторень чи відновлення.')));
  }
  draw();
  return h('section', { class: 'muscle-map' },
    h('h2', null, 'Карта навантаження'),
    h('div', { class: 'mm-period', role: 'group', 'aria-label': 'Період' }, buttons),
    h('label', { class: 'mm-date' }, 'Кінець періоду', picker), output);
}
