// Графік у часі: власний SVG без бібліотек. renderChart(container, chartSeriesResult).
// Масштабується через viewBox (під час render контейнер ще не в DOM).

import { h, mount } from './dom.js';
import { chartSeries, filterChartSessions } from '../core/chartdata.js';
import { formatDate, formatNumber } from '../core/model.js';

const W = 360;
const H = 230;
const PAD = { top: 18, bottom: 30, left: 40, right: 12 };

export const EMPTY_TEXT = 'Ще немає записів — запишіть перший підхід';

/** «Гарні» позначки осі: [lo..hi] → масив значень. */
export function niceTicks(lo, hi, count = 4) {
  const span = hi - lo;
  if (!(span > 0)) return [lo];
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) {
    ticks.push(Math.round(v * 1000) / 1000);
  }
  return ticks;
}

/** Межі осі Y з невеликим запасом; не від'ємні. */
function yDomain(values) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    const pad = Math.max(1, Math.abs(max) * 0.2);
    return [Math.max(0, min - pad), max + pad];
  }
  const pad = (max - min) * 0.15;
  return [Math.max(0, min - pad), max + pad];
}

const shortDate = (t) => formatDate(new Date(t).toISOString().slice(0, 10)).slice(0, 5);
const fullDate = (t) => formatDate(new Date(t).toISOString().slice(0, 10));

/**
 * Вибирає до maxLabels дат для осі X так, щоб підписи не накладалися (між центрами ≥ minGap).
 * Перший і останній день — пріоритетні; проміжні додаються лише якщо не лізуть на сусідні.
 */
export function pickDateTicks(days, xOf, { maxLabels = 4, minGap = 46 } = {}) {
  if (!days || !days.length) return [];
  if (days.length === 1) return [days[0]];
  const candidates = days.length <= maxLabels
    ? [...days]
    : Array.from({ length: maxLabels }, (_, i) => days[Math.round((i * (days.length - 1)) / (maxLabels - 1))]);
  const uniq = [...new Set(candidates)];
  const first = uniq[0];
  const last = uniq[uniq.length - 1];
  const picked = [first];
  const xFirst = xOf(first);
  const xLast = xOf(last);
  const keepLast = xLast - xFirst >= minGap;
  for (let i = 1; i < uniq.length - 1; i++) {
    const t = uniq[i];
    const xt = xOf(t);
    const prevX = xOf(picked[picked.length - 1]);
    if (xt - prevX >= minGap && (!keepLast || xLast - xt >= minGap)) picked.push(t);
  }
  if (keepLast) picked.push(last);
  return picked;
}

function pointTitle(s, p) {
  const value = `${formatNumber(p.y)} ${s.unit}`;
  return `${fullDate(p.t)} · ${s.label.split(',')[0]}: ${value}${p.label ? ` ${p.label}` : ''}`;
}

export function renderChart(container, result, onDay = null) {
  const series = (result && result.series ? result.series : []).filter((s) => s.points.length);
  if (!series.length) {
    return mount(container, h('div', { class: 'chart chart-empty' }, h('p', null, EMPTY_TEXT)));
  }

  // Осі за одиницями: перша одиниця — ліворуч, друга (кардіо) — праворуч.
  const units = [...new Set(series.map((s) => s.unit))].slice(0, 2);
  const dual = units.length === 2;
  const pad = { ...PAD, right: dual ? 40 : PAD.right };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const allT = series.flatMap((s) => s.points.map((p) => p.t));
  const tMin = Math.min(...allT);
  const tMax = Math.max(...allT);
  const hasSpan = tMax > tMin;
  // Одна дата — точки по центру; інакше невеликі поля, щоб точки не липли до осей.
  const margin = 18;
  const xBase = (t) => pad.left + (hasSpan ? margin + ((t - tMin) / (tMax - tMin)) * (plotW - 2 * margin) : plotW / 2);
  const days = [...new Set(allT)].sort((a, b) => a - b);
  const offsets = new Map(days.map((t, i) => [t, i === days.length - 1 ? 4
    : Math.min(4, (xBase(days[i + 1]) - xBase(t)) / 9)]));
  const x = (p) => Math.min(W - pad.right - 6, xBase(p.t) + Math.min(p.n - 1, 4) * offsets.get(p.t)); // підходи одного дня — трохи правіше

  const axes = units.map((unit) => {
    const vals = series.filter((s) => s.unit === unit).flatMap((s) => s.points.map((p) => p.y));
    const [lo, hi] = yDomain(vals);
    return { unit, lo, hi, ticks: niceTicks(lo, hi) };
  });
  const axisOf = (s) => {
    const i = units.indexOf(s.unit);
    return axes[i < 0 ? 0 : i];
  };
  const y = (axis, v) => pad.top + plotH - ((v - axis.lo) / (axis.hi - axis.lo)) * plotH;

  const kids = [];

  // Горизонтальні лінії та підписи лівої (і правої) осі.
  axes.forEach((axis, i) => {
    const right = i === 1;
    const color = dual ? series.find((s) => s.unit === axis.unit).color : null;
    const axisStyle = color ? { fill: color } : null;
    axis.ticks.forEach((v) => {
      const yy = y(axis, v);
      if (i === 0) kids.push(h('line', { class: 'chart-grid', x1: pad.left, x2: W - pad.right, y1: yy, y2: yy }));
      kids.push(h('text', {
        class: 'chart-tick', x: right ? W - pad.right + 4 : pad.left - 5, y: yy + 3.5,
        'text-anchor': right ? 'start' : 'end', style: axisStyle,
      }, formatNumber(v)));
    });
    kids.push(h('text', {
      class: 'chart-unit', x: right ? W - pad.right : pad.left, y: 10,
      'text-anchor': right ? 'end' : 'start', style: axisStyle,
    }, axis.unit));
  });

  // Підписи дат: до 4 різних днів, без накладання близьких підписів.
  pickDateTicks(days, xBase).forEach((t) => {
    const xx = xBase(t);
    kids.push(h('line', { class: 'chart-axis', x1: xx, x2: xx, y1: H - pad.bottom, y2: H - pad.bottom + 4 }));
    kids.push(h('text', { class: 'chart-tick', x: xx, y: H - pad.bottom + 16, 'text-anchor': 'middle' }, shortDate(t)));
  });
  kids.push(h('line', { class: 'chart-axis', x1: pad.left, x2: W - pad.right, y1: H - pad.bottom, y2: H - pad.bottom }));

  // Лінії (лише коли в серії більше однієї точки), потім точки й підписи.
  series.forEach((s) => {
    if (s.points.length < 2) return;
    const axis = axisOf(s);
    const pts = s.points.map((p) => `${x(p).toFixed(1)},${y(axis, p.y).toFixed(1)}`).join(' ');
    kids.push(h('polyline', { class: 'chart-line', points: pts, stroke: s.color }));
  });
  const placedLabels = [];
  series.forEach((s, si) => {
    const axis = axisOf(s);
    const labelled = si === series.findIndex((o) => o.unit === s.unit) && s.points.length <= 16;
    s.points.forEach((p) => {
      const cx = x(p);
      const cy = y(axis, p.y);
      kids.push(h('circle', { class: 'chart-dot', dataset: { day: String(p.t) }, cx: cx.toFixed(1), cy: cy.toFixed(1), r: 4.5, fill: s.color },
        h('title', null, pointTitle(s, p))));
      if (labelled && p.label) {
        const ly = cy - 8;
        // Пропускаємо підпис, що накладеться на вже намальований (кілька підходів з тією ж вагою в один день).
        const overlaps = placedLabels.some((o) => Math.abs(o.x - cx) < 22 && Math.abs(o.y - ly) < 12);
        if (!overlaps) {
          placedLabels.push({ x: cx, y: ly });
          kids.push(h('text', { class: 'chart-label', x: cx.toFixed(1), y: ly.toFixed(1), 'text-anchor': 'middle' }, p.label));
        }
      }
    });
  });

  const svg = h('svg', {
    class: 'chart-svg', viewBox: `0 0 ${W} ${H}`, role: 'img', preserveAspectRatio: 'xMidYMid meet',
    'aria-label': `Графік: ${series.map((s) => s.label).join(', ')}`,
  }, kids);

  if (onDay) {
    svg.classList.add('chart-interactive');
    svg.addEventListener('click', e => {
      // Розміри доступні лише після вставки. Переносимо натиск у координати viewBox.
      const matrix = svg.getScreenCTM();
      if (!matrix) return;
      const xClick = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse()).x;
      const day = e.target.dataset.day ? Number(e.target.dataset.day) : days.reduce((best, time) =>
        Math.abs(xClick - xBase(time)) < Math.abs(xClick - xBase(best)) ? time : best);
      onDay(new Date(day).toISOString().slice(0, 10));
    });
  }
  const legend = series.length > 1
    ? h('ul', { class: 'chart-legend' }, series.map((s) => h('li', null,
      h('span', { class: 'chart-swatch', style: { background: s.color } }), s.label)))
    : null;

  const single = allT.length === 1 && series.every((s) => s.points.length === 1);
  return mount(container, h('div', { class: 'chart' }, svg, legend,
    single ? h('p', { class: 'muted chart-hint' }, 'Один запис — лінія з\'явиться після наступного.') : null));
}

export function exerciseChart(container, { weightMode, sessions, choices, end, line }) {
  if (!sessions.length) return renderChart(container, chartSeries(weightMode, sessions));
  const filters = { end, days: 0, warmups: true, leg: '', adj: {} };
  const plot = h('div');
  const detail = h('div', { class: 'chart-selection', 'aria-live': 'polite' });
  const periods = [[0, 'Увесь час'], [30, '30 днів'], [90, '90 днів']];
  const tabs = periods.map(([days, label]) => h('button', { type: 'button', dataset: { days },
    onclick: () => { filters.days = days; draw(); } }, label));
  const picker = (label, all, rows, change) => {
    const select = h('select', { class: 'input', 'aria-label': label,
      onchange: () => { change(select.value); draw(); } },
    h('option', { value: '' }, all), rows.map(row => h('option', { value: row.id }, row.label)));
    return h('label', { class: 'chart-option' }, label, select);
  };
  const check = h('input', { type: 'checkbox', checked: true,
    onchange: () => { filters.warmups = check.checked; draw(); } });
  const variants = choices.filter(a => a.options?.length).map(a =>
    picker(a.label, 'Усі варіанти', a.options, id => { filters.adj[a.id] = id; }));
  if (weightMode === 'legs') variants.push(picker('Ноги', 'Усі варіанти',
    [{ id: 'both', label: 'Дві ноги' }, { id: 'left', label: 'Ліва' }, { id: 'right', label: 'Права' }],
    value => { filters.leg = value; }));
  let side = '';
  if (weightMode === 'perHand') variants.push(picker('Рука', 'Ліва і права',
    [{ id: 'left', label: 'Ліва' }, { id: 'right', label: 'Права' }], v => { side = v; }));
  function draw() {
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(periods[i][0] === filters.days)));
    const visible = filterChartSessions(sessions, filters);
    const data = chartSeries(weightMode, visible);
    if (side) data.series = data.series.filter(s => s.key === side);
    detail.replaceChildren();
    if (!data.series.length) {
      mount(plot, h('p', { class: 'chart-empty' }, 'За цими умовами підходів немає.'));
      return;
    }
    const byDay = new Map(visible.map(row => [row.date, row]));
    const datePicker = h('select', { class: 'input chart-dates', 'aria-label': 'Підходи за день',
      onchange: () => pick(datePicker.value) },
    h('option', { value: '' }, 'Торкніться графіка чи оберіть день'),
    [...byDay.keys()].sort().reverse().map(d => h('option', { value: d }, formatDate(d))));
    const list = h('div', { class: 'chart-day' });
    function pick(day) {
      datePicker.value = day;
      const row = byDay.get(day);
      for (const dot of plot.querySelectorAll('.chart-dot')) {
        dot.classList.toggle('is-selected', !!row && fullDate(Number(dot.dataset.day)) === formatDate(day));
      }
      list.replaceChildren(...(row ? row.sets.map((set, i) =>
        h('div', null, h('b', null, row.setNumbers[i] + '. '), line(set))) : []));
    }
    renderChart(plot, data, pick);
    detail.append(datePicker, list);
  }
  draw();
  return mount(container,
    h('div', { class: 'chart-filters' },
      h('div', { class: 'chart-period', role: 'group', 'aria-label': 'Період графіка' }, tabs),
      variants.length ? h('div', { class: 'chart-variants' }, variants) : null,
      weightMode === 'cardio' ? null : h('label', { class: 'gym-check' }, check, 'Показувати розминку')),
    plot, detail);
}
