// Дані для графіка: кожен підхід — окрема точка, без жодних обчислених значень
// («робочу вагу» програма не рахує). Чистий модуль: без DOM.
//
// chartSeries(weightMode, sessions) →
//   { series: [{ key, label, unit, color, points: [{ t, y, label, n }] }], yUnit }
//   t — початок дня (UTC, мс), y — значення, label — підпис точки (повторення: '×10'),
//   n — номер підходу в дні (з 1). Порожні серії не повертаються.
//   legs: 'weight' (дві ноги), 'leg-left' / 'leg-right' (одна нога), 'left' / 'right' (старі Л/П).

import { isLegacyHandsSet, legacyHandsTotal } from './model.js';

export const COLORS = Object.freeze({
  primary: '#2f80ed', secondary: '#f2994a', tertiary: '#27ae60', legacyLeft: '#9b51e0', legacyRight: '#eb5757',
});

/** 'YYYY-MM-DD' → мс початку дня (UTC); null, якщо дата не схожа на дату. */
export function dateToT(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Підходи в порядку часу: [{t, n, set}], сесії від старих до нових. */
// Період включає граничну дату. Не перенумеровуємо видимі підходи.
export function filterChartSessions(sessions, { end, days = 0, warmups = true, leg = '', adj = {} } = {}) {
  const last = dateToT(end);
  const first = days && last != null ? last - (days - 1) * 86400000 : null;
  const filtered = [];
  const options = Object.entries(adj).filter(([, v]) => v);
  for (const row of sessions) {
    const time = dateToT(row.date);
    if (row.deleted || time == null || (first != null && (time < first || time > last))) continue;
    const sets = [], setNumbers = [];
    (row.sets || []).forEach((set, i) => {
      if (!warmups && set.warmup) return;
      if (leg && (isLegacyHandsSet(set) || (set.leg || 'both') !== leg)) return;
      if (!options.every(([id, value]) => set.adj?.[id] === value)) return;
      sets.push(set);
      setNumbers.push(i + 1);
    });
    if (sets.length) filtered.push({ ...row, sets, setNumbers });
  }
  return filtered;
}

function flatten(sessions) {
  const list = (sessions || [])
    .filter((s) => s && !s.deleted && dateToT(s.date) !== null && Array.isArray(s.sets))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.updatedAt || 0) - (b.updatedAt || 0)));
  const out = [];
  for (const s of list) {
    s.sets.forEach((set, i) => out.push({ t: dateToT(s.date), n: s.setNumbers?.[i] ?? i + 1, set }));
  }
  return out;
}

const repsLabel = (set) => `×${set.reps}`;

function makeSeries(key, label, unit, color, points) {
  return { key, label, unit, color, points };
}

export function chartSeries(weightMode, sessions) {
  const sets = flatten(sessions);
  const nonEmpty = (list) => list.filter((s) => s.points.length > 0);

  switch (weightMode) {
    case 'single': {
      const pts = sets
        .map((x) => {
          const y = isNum(x.set.weight)
            ? x.set.weight
            : (isLegacyHandsSet(x.set) ? legacyHandsTotal(x.set) : null);
          return y !== null ? { t: x.t, y, label: repsLabel(x.set), n: x.n } : null;
        })
        .filter(Boolean);
      return { series: nonEmpty([makeSeries('weight', 'Вага, кг', 'кг', COLORS.primary, pts)]), yUnit: 'кг' };
    }
    case 'perHand': {
      const side = (key) => sets.filter((x) => isNum(x.set[key]))
        .map((x) => ({ t: x.t, y: x.set[key], label: repsLabel(x.set), n: x.n }));
      return {
        series: nonEmpty([
          makeSeries('left', 'Л — ліва рука', 'кг', COLORS.primary, side('left')),
          makeSeries('right', 'П — права рука', 'кг', COLORS.secondary, side('right')),
        ]),
        yUnit: 'кг',
      };
    }
    case 'legs': {
      // Дві ноги — одна серія; одна нога — ліва й права окремо; старі Л/П (до перемикача) — як були.
      const pick = (test, key) => sets.filter((x) => test(x.set) && isNum(x.set[key]))
        .map((x) => ({ t: x.t, y: x.set[key], label: repsLabel(x.set), n: x.n }));
      const isNew = (set) => isNum(set.weight);
      return {
        series: nonEmpty([
          makeSeries('weight', 'Дві ноги', 'кг', COLORS.primary, pick((s) => isNew(s) && !s.leg, 'weight')),
          makeSeries('leg-left', 'Одна нога — ліва нога', 'кг', COLORS.secondary, pick((s) => isNew(s) && s.leg === 'left', 'weight')),
          makeSeries('leg-right', 'Одна нога — права нога', 'кг', COLORS.tertiary, pick((s) => isNew(s) && s.leg === 'right', 'weight')),
          makeSeries('left', 'Л — ліва рука', 'кг', COLORS.legacyLeft, pick((s) => !isNew(s), 'left')),
          makeSeries('right', 'П — права рука', 'кг', COLORS.legacyRight, pick((s) => !isNew(s), 'right')),
        ]),
        yUnit: 'кг',
      };
    }
    case 'bodyweight': {
      // Дві незалежні серії (як на кардіо): підходи без дод. ваги — «Повторення» (ліворуч),
      // з дод. вагою — «Додаткова вага, кг» (праворуч, із підписом повторень ×N), без провалів у 0.
      const hasExtra = (set) => isNum(set.extra) && set.extra > 0;
      const reps = sets.filter((x) => !hasExtra(x.set) && isNum(x.set.reps))
        .map((x) => ({ t: x.t, y: x.set.reps, label: '', n: x.n }));
      const extra = sets.filter((x) => hasExtra(x.set))
        .map((x) => ({ t: x.t, y: x.set.extra, label: repsLabel(x.set), n: x.n }));
      const series = nonEmpty([
        makeSeries('reps', 'Повторення', 'повт.', COLORS.primary, reps),
        makeSeries('extra', 'Додаткова вага, кг', 'кг', COLORS.secondary, extra),
      ]);
      const yUnit = reps.length && extra.length ? 'повт. / кг' : extra.length ? 'кг' : 'повт.';
      return { series, yUnit };
    }
    case 'cardio': {
      const minutes = sets.filter((x) => isNum(x.set.minutes))
        .map((x) => ({ t: x.t, y: x.set.minutes, label: '', n: x.n }));
      const km = sets.filter((x) => isNum(x.set.km))
        .map((x) => ({ t: x.t, y: x.set.km, label: '', n: x.n }));
      return {
        series: nonEmpty([
          makeSeries('minutes', 'Тривалість, хв', 'хв', COLORS.primary, minutes),
          makeSeries('km', 'Дистанція, км', 'км', COLORS.secondary, km),
        ]),
        yUnit: 'хв / км',
      };
    }
    default:
      return { series: [], yUnit: '' };
  }
}
