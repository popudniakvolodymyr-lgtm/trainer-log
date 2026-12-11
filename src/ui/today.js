// Вкладка «Сьогодні» картки клієнта й спільний список виконаного за день (його ж показує «Календар»).
// Чисті функції (groupByDay, daySessions, dayEntries, pastWorkoutDate) — без DOM, їх тестує test/today.test.js.
// Порядок виконання: за часом першого підходу вправи (createdAt) — правка чи новий підхід місця не міняють.
// Сесії, записані до появи createdAt, стоять за updatedAt, доки їх не поправлять (тоді місце закріплюється).

import { h } from './dom.js';
import { formatSetLine } from '../core/model.js';
import { equipmentIcon } from '../schemes/index.js';

const hasSets = (s) => s && !s.deleted && Array.isArray(s.sets) && s.sets.length > 0;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** Місце сесії в дні: час першого підходу, для старих записів — час останньої правки. */
export const sessionOrder = (s) => num(s.createdAt) ?? num(s.updatedAt) ?? 0;
const byOrder = (a, b) => sessionOrder(a) - sessionOrder(b) || (a.updatedAt || 0) - (b.updatedAt || 0);

/** Дні з записами: { 'YYYY-MM-DD': Session[] } — у порядку виконання; без видалених і порожніх сесій. */
export function groupByDay(sessions) {
  const days = {};
  for (const s of sessions || []) {
    if (!hasSets(s)) continue;
    (days[s.date] ||= []).push(s);
  }
  for (const list of Object.values(days)) list.sort(byOrder);
  return days;
}

/** Сесії одного дня у порядку виконання. */
export function daySessions(sessions, date) {
  return groupByDay(sessions)[date] || [];
}

/** Останній день з записами строго перед todayStr або null. */
export function pastWorkoutDate(sessions, todayStr) {
  const dates = Object.keys(groupByDay(sessions)).filter((d) => d < todayStr).sort();
  return dates.length ? dates[dates.length - 1] : null;
}

/**
 * Рядки списку дня: «тренажер · вправа — підходи» (формат підходів як в історії вправи — formatSetLine).
 * → [{ equipmentId, exerciseId, title, sets: string[], text }]
 */
export function dayEntries(sessions, equipment) {
  const byId = new Map((equipment || []).map((e) => [e.id, e]));
  return (sessions || []).map((s) => {
    const eq = byId.get(s.equipmentId);
    const ex = eq && (eq.exercises || []).find((x) => x.id === s.exerciseId);
    const eqName = eq ? eq.name : 'Невідомий тренажер';
    const title = ex && ex.name && ex.name !== eqName ? `${eqName} · ${ex.name}` : eqName;
    // Той самий рядок, що в «Історії»: вага за типом вправи, ручка / хват, смайлик.
    const sets = s.sets.map((set) => formatSetLine(eq || null, s.exerciseId, set));
    return { equipmentId: s.equipmentId, exerciseId: s.exerciseId, title, sets, text: `${title} — ${sets.join('; ')}` };
  });
}

const entryHref = (clientId, e, date = null) => {
  const base = `#/client/${encodeURIComponent(clientId)}/eq/${encodeURIComponent(e.equipmentId)}`;
  const path = e.exerciseId ? `${base}/${encodeURIComponent(e.exerciseId)}` : base;
  return date ? `${path}?date=${date}` : path;
};

/** Список виконаного за день: натиск відкриває тренажер (onLeave — запам'ятати місце перед переходом). */
export function dayList({ clientId, sessions, equipment, emptyText, onLeave = null, date = null }) {
  const entries = dayEntries(sessions, equipment);
  if (!entries.length) return h('p', { class: 'muted day-empty' }, emptyText);
  const byId = new Map((equipment || []).map((e) => [e.id, e]));
  return h('ol', { class: 'day-list' }, entries.map((e) => {
    const eq = byId.get(e.equipmentId) || null;
    return h('li', null,
      h('a', { class: 'day-row card', href: entryHref(clientId, e, date), onclick: onLeave },
        h('span', { class: 'day-head' },
          h('span', { class: 'day-ico', 'aria-hidden': 'true', html: equipmentIcon(eq, undefined, e.exerciseId) }),
          h('span', { class: 'day-title' }, e.title)),
        h('span', { class: 'day-sets' }, e.sets.map((t) => h('span', { class: 'day-set' }, t)))));
  }));
}

/** Вкладка «Сьогодні». */
export function todayView({ clientId, sessions, equipment, todayStr, onLeave }) {
  return h('section', { class: 'day-view', 'aria-label': 'Сьогодні' },
    dayList({
      clientId, sessions: daySessions(sessions, todayStr), equipment, onLeave,
      emptyText: 'Сьогодні ще нічого не записано',
    }));
}
