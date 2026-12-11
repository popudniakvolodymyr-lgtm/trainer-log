// Вкладка «Сьогодні» картки клієнта й спільний список виконаного за день (його ж показує «Календар»).
// Чисті функції (groupByDay, daySessions, dayEntries, pastWorkoutDate) — без DOM, їх тестує test/today.test.js.
// Порядок виконання: за часом першого підходу вправи (createdAt) — правка чи новий підхід місця не міняють.
// Сесії, записані до появи createdAt, стоять за updatedAt, доки їх не поправлять (тоді місце закріплюється).

import { h } from './dom.js';
import { formatSetLine } from '../core/model.js';
import { equipmentIcon } from '../schemes/index.js';
import { sessionOrder } from './log-data.js';

const hasSets = (s) => s && !s.deleted && Array.isArray(s.sets) && s.sets.length > 0;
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

const GRIP_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">'
  + '<path d="M4 7h16M4 12h16M4 17h16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const SCROLL_EDGE = 72; // px від краю екрана, де список починає прокручуватись під час перетягування

/**
 * Перетягування вправи за значок ≡ (палець, миша) і стрілки ↑ / ↓ з клавіатури.
 * Тягнуть лише за значок (touch-action: none на ньому) — решта списку прокручується як завжди.
 * move(from, to) викликається один раз, коли вправу відпустили на новому місці; state.busy — спільний
 * для списку: до перемальовування екрана нове перетягування не починається.
 */
function enableDrag(list, li, grip, move, state) {
  let drag = null;

  const apply = () => {
    const { items, rects, from, gap } = drag;
    const own = rects[from];
    const min = rects[0].top - own.top;
    const max = rects[rects.length - 1].bottom - own.bottom;
    const dy = Math.max(min, Math.min(max, drag.clientY + window.scrollY - drag.startY));
    // Сусіда витісняє край картки, що йде попереду: вниз — нижній край пройшов середину сусіда,
    // вгору — верхній. (За серединою самої картки на перше й останнє місце було не дотягнути:
    // край списку зупиняв картку раніше, ніж її середина проходила середину крайнього сусіда.)
    const top = own.top + dy;
    const bottom = own.bottom + dy;
    let to = from;
    rects.forEach((r, i) => {
      const mid = r.top + r.height / 2;
      if (i > from && bottom > mid) to = Math.max(to, i);
      if (i < from && top < mid) to = Math.min(to, i);
    });
    drag.to = to;
    const shift = own.height + gap;
    items.forEach((el, i) => {
      if (i === from) el.style.transform = `translateY(${dy}px)`;
      else if (i > from && i <= to) el.style.transform = `translateY(${-shift}px)`;
      else if (i < from && i >= to) el.style.transform = `translateY(${shift}px)`;
      else el.style.transform = '';
    });
  };

  // Палець біля краю екрана — список їде сам, щоб дотягнути вправу далі, ніж видно.
  const tick = () => {
    if (!drag) return;
    const y = drag.clientY;
    const low = window.innerHeight - SCROLL_EDGE;
    const v = y < SCROLL_EDGE ? -Math.ceil((SCROLL_EDGE - y) / 6) : y > low ? Math.ceil((y - low) / 6) : 0;
    if (v) {
      window.scrollBy(0, v);
      apply();
    }
    drag.raf = requestAnimationFrame(tick);
  };

  grip.addEventListener('pointerdown', (e) => {
    if (drag || state.busy || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const items = [...list.children];
    const sy = window.scrollY;
    const rects = items.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top + sy, bottom: r.bottom + sy, height: r.height };
    });
    const from = items.indexOf(li);
    drag = {
      id: e.pointerId, items, rects, from, to: from, raf: 0,
      gap: rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0,
      clientY: e.clientY, startY: e.clientY + sy,
    };
    try { grip.setPointerCapture(e.pointerId); } catch { /* вказівник уже відпущено */ }
    list.classList.add('is-sorting');
    li.classList.add('is-dragging');
    drag.raf = requestAnimationFrame(tick);
  });

  grip.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.clientY = e.clientY;
    apply();
  });

  const finish = (commit) => (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { items, from, to, raf } = drag;
    cancelAnimationFrame(raf);
    drag = null;
    list.classList.remove('is-sorting');
    li.classList.remove('is-dragging');
    for (const el of items) el.style.transform = '';
    if (!commit || to === from) return;
    // Одразу ставимо на нове місце в списку — екран не блимає, поки порядок пишеться у сховище.
    list.insertBefore(li, items.filter((_, i) => i !== from)[to] || null);
    state.busy = true;
    move(from, to);
  };
  grip.addEventListener('pointerup', finish(true));
  grip.addEventListener('pointercancel', finish(false));
  grip.addEventListener('contextmenu', (e) => e.preventDefault());

  grip.addEventListener('keydown', (e) => {
    if (state.busy || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const items = [...list.children];
    const from = items.indexOf(li);
    const to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= items.length) return;
    state.busy = true;
    move(from, to);
  });
}

/**
 * Список виконаного за день: натиск відкриває тренажер (onLeave — запам'ятати місце перед переходом).
 * onReorder(sessions, from, to) — вправу перетягнули за значок ≡ з місця from на місце to (значок є,
 * коли вправ більше однієї).
 */
export function dayList({ clientId, sessions, equipment, emptyText, onLeave = null, date = null, onReorder = null }) {
  const entries = dayEntries(sessions, equipment);
  if (!entries.length) return h('p', { class: 'muted day-empty' }, emptyText);
  const byId = new Map((equipment || []).map((e) => [e.id, e]));
  const sortable = typeof onReorder === 'function' && entries.length > 1;
  const state = { busy: false };
  const list = h('ol', { class: 'day-list' });
  for (const e of entries) {
    const eq = byId.get(e.equipmentId) || null;
    const li = h('li', { class: `day-item${sortable ? ' has-grip' : ''}` },
      h('a', { class: 'day-row card', href: entryHref(clientId, e, date), onclick: onLeave },
        h('span', { class: 'day-head' },
          h('span', { class: 'day-ico', 'aria-hidden': 'true', html: equipmentIcon(eq, undefined, e.exerciseId) }),
          h('span', { class: 'day-title' }, e.title)),
        h('span', { class: 'day-sets' }, e.sets.map((t) => h('span', { class: 'day-set' }, t)))));
    if (sortable) {
      const grip = h('button', {
        class: 'day-grip', type: 'button', html: GRIP_ICON,
        'aria-label': `Перемістити: ${e.title}. Затисніть і тягніть, або стрілки вгору й вниз`,
      });
      li.append(grip);
      enableDrag(list, li, grip, (from, to) => onReorder(sessions, from, to), state);
    }
    list.append(li);
  }
  return list;
}

/** Вкладка «Сьогодні». */
export function todayView({ clientId, sessions, equipment, todayStr, onLeave, onReorder = null }) {
  return h('section', { class: 'day-view', 'aria-label': 'Сьогодні' },
    dayList({
      clientId, sessions: daySessions(sessions, todayStr), equipment, onLeave, onReorder,
      emptyText: 'Сьогодні ще нічого не записано',
    }));
}
