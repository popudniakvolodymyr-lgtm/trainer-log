import { readAccuniq } from '../core/accuniq.js';
// Вкладка «Заміри» картки клієнта: склад тіла (звіт Accuniq) й обхвати — форма, графік показника, список.
// Логіка (показники, перевірка, зміни проти попереднього заміру, дані графіка) — src/core/measure.js.
// Один замір на дату: запис на дату, де замір уже є, править його (форма підставляє його значення).

import { h, sheet, toast, confirmDialog } from './dom.js';
import { formatDate, formatNumber } from '../core/model.js';
import {
  METRICS, MEASURE_GROUPS, metricOf, validateValues, validMeasureDate, sortMeasurements, metricsWithData,
  measureRows, measureSeries,
} from '../core/measure.js';
import { renderChart } from './chart.js';

const GROUP_HINT = { body: 'зі звіту Accuniq', girth: 'сантиметровою стрічкою' };
const metricTitle = (m) => (m.unit ? `${m.label}, ${m.unit}` : m.label);

/**
 * Форма заміру. measurement — правка наявного (дата не міняється), без нього — новий на вибрану дату.
 * onSave(date, values) / onDelete(measurement) — Promise; помилка лишає форму відкритою.
 */
export function openMeasureForm({ measurement = null, review = '', measurements = [], todayStr, onSave, onDelete = null }) {
  const isNew = !measurement;
  const byDate = new Map(sortMeasurements(measurements).map((m) => [m.date, m]));
  let date = isNew ? todayStr : measurement.date;
  const touched = new Set();
  let busy = false;
  let handle = null;

  const inputs = {};
  const errors = {};
  const note = h('p', { class: 'muted measure-note', 'aria-live': 'polite' });
  const emptyError = h('p', { class: 'field-error', role: 'alert' });

  const fill = (values) => {
    for (const m of METRICS) {
      inputs[m.id].value = values && typeof values[m.id] === 'number' ? formatNumber(values[m.id]) : '';
      errors[m.id].textContent = '';
      inputs[m.id].removeAttribute('aria-invalid');
    }
    emptyError.textContent = '';
  };

  const groups = Object.entries(MEASURE_GROUPS).map(([groupId, title]) => h('fieldset', { class: 'measure-group' },
    h('legend', { class: 'measure-legend' }, title, ' ', h('span', { class: 'muted measure-hint' }, GROUP_HINT[groupId] || '')),
    h('div', { class: 'measure-fields' }, METRICS.filter((m) => m.group === groupId).map((m) => {
      const input = h('input', {
        class: 'input measure-input', type: 'text', id: `m-${m.id}`, name: m.id, inputmode: 'decimal',
        autocomplete: 'off', enterkeyhint: 'done', 'aria-describedby': `me-${m.id}`,
      });
      input.addEventListener('input', () => {
        touched.add(m.id);
        errors[m.id].textContent = '';
        emptyError.textContent = '';
        input.removeAttribute('aria-invalid');
      });
      inputs[m.id] = input;
      errors[m.id] = h('p', { class: 'field-error', id: `me-${m.id}`, role: 'alert' });
      return h('div', { class: 'measure-field' },
        h('label', { class: 'label measure-label', for: `m-${m.id}` }, metricTitle(m)),
        input, errors[m.id]);
    }))));

  // Дата — лише в новому замірі; вибір дати, де замір уже є, підставляє його значення.
  const showExisting = (manual = new Map()) => {
    const existing = byDate.get(date);
    fill(existing?.values);
    touched.clear();
    for (const [key, value] of manual) {
      inputs[key].value = value;
      touched.add(key);
    }
    note.textContent = existing ? `На ${formatDate(date)} замір уже є — ви правите його.` : '';
    if (manual.size) note.textContent += ' Введені вручну значення перенесено. Перевірте їх перед збереженням.';
  };
  let dateRow = null;
  if (isNew) {
    const dateText = h('span', { class: 'log-date-value' });
    const dateError = h('p', { class: 'field-error', role: 'alert' });
    const picker = h('input', {
      class: 'log-date-input', type: 'date', id: 'm-date', max: todayStr, value: date, 'aria-label': 'Дата заміру',
    });
    const showDate = () => {
      dateText.textContent = date === todayStr ? 'сьогодні' : formatDate(date);
      dateRow.classList.toggle('is-past', date !== todayStr);
    };
    picker.addEventListener('click', () => {
      try { if (typeof picker.showPicker === 'function') picker.showPicker(); } catch { /* браузер відкриє сам */ }
    });
    picker.addEventListener('change', async () => {
      const next = validMeasureDate(picker.value, todayStr);
      dateError.textContent = picker.value && !next ? 'Майбутню дату вибрати не можна' : '';
      picker.value = date;
      if (busy || !next || date === next) return;
      // До іншого дня переносимо тільки введені вручну числа. Попередньо
      // заповнені обхвати та очищені поля лишаються прив’язаними до своєї дати.
      const manual = new Map();
      for (const key of touched) {
        if (inputs[key].value.trim()) manual.set(key, inputs[key].value);
      }
      const target = byDate.get(next)?.values;
      const overlap = METRICS.filter(m => manual.has(m.id) && target?.[m.id] != null
        && target[m.id] !== Number(manual.get(m.id).trim().replace(',', '.')));
      if (overlap.length) {
        busy = true;
        try {
          const list = overlap.map(m => metricTitle(m) + ' · ' + formatNumber(target[m.id])
            + ' → ' + manual.get(m.id)).join('\n');
          const ok = await confirmDialog('Перенести введені значення на ' + formatDate(next) +
            '? За цей день уже є замір.\n' + list + '\nЗапис зміниться після збереження форми.',
            { ok: 'Перенести', cancel: 'Залишитись' });
          if (!ok || !handle.el.isConnected) return;
        } finally { busy = false; }
      }
      date = next;
      picker.value = date;
      showDate();
      showExisting(manual);
    });
    dateRow = h('div', { class: 'log-field' },
      h('label', { class: 'log-date', for: 'm-date' },
        h('span', { class: 'log-date-label' }, 'Дата:'), ' ', dateText,
        h('span', { class: 'log-date-hint', 'aria-hidden': 'true' }, 'змінити'),
        picker),
      dateError);
    showDate();
  }

  function collect() {
    const raw = {};
    for (const m of METRICS) raw[m.id] = inputs[m.id].value;
    const res = validateValues(raw);
    for (const m of METRICS) {
      const msg = res.ok ? '' : (res.errors[m.id] || '');
      errors[m.id].textContent = msg;
      if (msg) inputs[m.id].setAttribute('aria-invalid', 'true');
      else inputs[m.id].removeAttribute('aria-invalid');
    }
    emptyError.textContent = !res.ok && res.empty ? 'Впишіть хоча б одне значення' : '';
    if (res.ok) return res.values;
    const first = METRICS.find((m) => res.errors[m.id]);
    if (first) inputs[first.id].focus();
    return null;
  }

  async function submit() {
    if (busy) return;
    const values = collect();
    if (!values) return;
    busy = true;
    try {
      const old = byDate.get(date) || null;
      // Зберігаємо також показники, яких ще немає у формі цієї версії.
      const unknown = Object.entries(old?.values || {}).filter(([key]) => !metricOf(key));
      const removed = METRICS.filter(m => old?.values[m.id] != null && values[m.id] == null);
      if (removed.length && !await confirmDialog('Прибрати з цього заміру ' +
          removed.map(m => '«' + m.label + '»').join(', ') + '?', { ok: 'Прибрати', danger: true })) return;
      await onSave(date, { ...Object.fromEntries(unknown), ...values }, old);
      handle.close();
    } catch (err) {
      console.error(err);
      toast(err.message?.startsWith('Замір') ? err.message : 'Не вдалося зберегти. Спробуйте ще раз.');
    } finally {
      busy = false;
    }
  }

  const form = h('form', {
    class: 'form measure-form', novalidate: true,
    onsubmit: (e) => { e.preventDefault(); submit(); },
  },
  dateRow,
  note,
  groups,
  emptyError,
  h('button', { class: 'btn btn-primary btn-big', type: 'submit', id: 'measure-save' }, 'Зберегти'),
  !isNew && onDelete
    ? h('button', {
      class: 'btn btn-danger btn-big', type: 'button', id: 'measure-delete',
      onclick: async () => {
        if (busy) return;
        const ok = await confirmDialog(`Видалити замір від ${formatDate(measurement.date)}?`, { ok: 'Видалити', danger: true });
        if (!ok) return;
        busy = true;
        try {
          await onDelete(measurement);
          handle.close();
        } catch (err) {
          console.error(err);
          toast('Не вдалося видалити. Спробуйте ще раз.');
        } finally {
          busy = false;
        }
      },
    }, 'Видалити замір')
    : null);

  note.textContent = review;
  if (isNew) showExisting();
  else fill(measurement.values);
  handle = sheet(form, { title: isNew ? 'Новий замір' : `Замір · ${formatDate(measurement.date)}` });
  return handle;
}

/**
 * Вкладка «Заміри». view.metric — показник на графіку (запам'ятовується через onView).
 * onSave(date, values) / onDelete(measurement) — записати й перемалювати (робить картка клієнта).
 */
export function measuresView({ measurements, todayStr, view = {}, onView = () => {}, onSave, onDelete }) {
  const list = sortMeasurements(measurements);
  const form = (measurement = null) => openMeasureForm({ measurement, measurements: list, todayStr, onSave, onDelete });
  const add = h('button', { class: 'btn btn-primary btn-big', type: 'button', id: 'measure-add', onclick: () => form() }, 'Додати замір');
  const picker = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true });
  const pdf = h('button', { type: 'button', class: 'btn', id: 'accuniq', onclick: () => picker.click() }, 'Імпорт PDF Accuniq');
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    pdf.disabled = true;
    try {
      const { date, values } = await readAccuniq(file, todayStr);
      if (!pdf.isConnected) return;
      const existing = list.find(m => m.date === date);
      if (existing && Object.entries(values).every(([key, n]) => existing.values[key] === n)) {
        toast('Такий замір уже є · ' + formatDate(date));
        return;
      }
      openMeasureForm({ measurements: list, measurement: { date, values: { ...existing?.values, ...values } }, todayStr, onSave,
        review: 'Accuniq · Звірте 8 показників зі звітом перед збереженням.'
          + (existing ? ' Замір за цей день оновиться. Обхвати збережено у формі.' : '') });
    } catch {
      toast('Не вдалося прочитати звіт. Виберіть оригінальний PDF Accuniq із листа та перевірте дату.');
    } finally { pdf.disabled = false; }
  };
  const root = h('section', { class: 'measures', 'aria-label': 'Заміри' }, add, pdf, picker);

  if (!list.length) {
    root.append(h('p', { class: 'muted day-empty' },
      'Замірів ще немає. Запишіть вагу, склад тіла зі звіту Accuniq або обхвати.'));
    return root;
  }

  // Графік одного показника; перемикач — показники, що мають значення.
  const withData = metricsWithData(list);
  let metric = withData.includes(view.metric) ? view.metric : withData[0];
  const chartBox = h('div', { class: 'measure-chart' });
  const chips = withData.map((id) => h('button', {
    class: 'log-chip measure-chip', type: 'button', dataset: { metric: id },
    onclick: () => {
      if (metric === id) return;
      metric = id;
      onView({ metric });
      draw();
    },
  }, metricOf(id).label));
  function draw() {
    chips.forEach((btn) => {
      const on = btn.dataset.metric === metric;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderChart(chartBox, measureSeries(metric, list));
  }
  draw();

  const cards = list.map((m) => {
    const rows = measureRows(m, list);
    return h('li', null, h('button', { class: 'card measure-card', type: 'button', dataset: { date: m.date }, onclick: () => form(m) },
      h('span', { class: 'measure-date' }, formatDate(m.date)),
      h('span', { class: 'measure-values' }, rows.map((r) => h('span', { class: 'measure-val' },
        h('span', { class: 'measure-val-label' }, r.label),
        h('span', { class: 'measure-val-num' }, r.text),
        r.deltaText ? h('span', { class: `measure-delta${r.delta > 0 ? ' is-up' : ' is-down'}` }, r.deltaText) : null)))));
  });

  root.append(
    h('div', { class: 'log-chips measure-chips', role: 'group', 'aria-label': 'Показник на графіку' }, chips),
    chartBox,
    h('ol', { class: 'day-list measure-list' }, cards));
  return root;
}
