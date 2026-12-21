import { clearClientTimers } from './clock.js';
import { h, sheet, toast, confirmDialog, sheetHistorySettled } from './dom.js';
import { formatDate, today } from '../core/model.js';
import { matchesSearch } from '../core/catalog.js';
import { PRESETS, formatClock } from '../core/timer.js';
import { favoriteChange, pairExercises, profileOf, rulesOf, summaryForDay, workoutChange } from '../core/gym.js';

const button = (label, click, cls = 'btn') => h('button', {
  type: 'button', class: cls, onclick: async e => {
    const el = e.currentTarget;
    el.disabled = true;
    try { await click(); }
    catch (err) { console.error(err); toast('Не вдалося виконати дію. Спробуйте ще раз.'); }
    finally { el.disabled = false; }
  },
}, label);

// Зірочка групи зберігає тренажер, зірочка конкретної вправи — її власний id.
export function favoriteStar({ store, clientId }, profile, eq, ex, changed, cls = 'gym-star') {
  const exact = !!ex && eq.exercises.filter(e => !e.deleted).length > 1;
  const id = exact ? ex.id : eq.id;
  const key = exact ? 'favoriteExercises' : 'favorites';
  const star = h('button', { type: 'button', class: cls, dataset: { id, key },
    'aria-label': 'Обране · ' + (exact ? ex.name : eq.name),
    'aria-pressed': String(!!profile[key]?.includes(id)),
    onclick: async () => {
      star.disabled = true;
      try {
        const next = await store.updateGym(clientId, old => favoriteChange(old, id, exact));
        const active = next[key].includes(id);
        star.setAttribute('aria-pressed', String(active));
        changed?.(next);
        toast(active ? 'Додано до обраних' : 'Прибрано з обраних');
      } catch { toast('Не вдалося змінити обране'); }
      finally { star.disabled = false; }
    } }, '★');
  return star;
}

export function workoutPanel(ctx, { clientId, sessions, todayStr }) {
  const profile = profileOf(ctx.meta, clientId);
  const started = profile.started;
  const date = started ? today(new Date(started)) : todayStr;
  const completed = profile.durations?.[date] || 0;
  const { exercises, work, warm, minutes } = summaryForDay(sessions, todayStr);
  const elapsed = h('strong', { class: 'gym-time' }, formatClock(completed));
  if (started) {
    const tick = () => {
      if (!elapsed.isConnected) return;
      elapsed.textContent = formatClock(completed + Math.max(0, Date.now() - started));
      setTimeout(tick, 1000);
    };
    requestAnimationFrame(tick);
  }
  const toggle = async () => {
    await ctx.store.updateGym(clientId, old => {
      if (old.started !== started) throw new Error('Стан тренування змінився');
      return workoutChange(old);
    });
    if (started) clearClientTimers(clientId);
    await ctx.rerender();
    toast(started ? 'Тренування завершено' : 'Тренування розпочато');
  };
  return h('section', { class: 'card gym-workout' },
    h('div', { class: 'gym-line' }, h('h2', null, started ? 'Тренування триває' : 'Підсумок дня'), elapsed),
    date !== todayStr ? h('small', null, 'Початок · ' + formatDate(date)) : null,
    h('div', { class: 'gym-stats' }, [['Вправи', exercises], ['Підходи', work], ['Розминка', warm]].map(
      ([name, n]) => h('div', null, h('strong', null, n), name))),
    minutes ? h('p', null, 'Кардіо · ' + minutes + ' хв') : null,
    button(started ? 'Завершити тренування' : completed ? 'Продовжити відлік' : 'Увімкнути відлік тренування',
      toggle, 'btn btn-big ' + (started ? '' : 'btn-primary')));
}

function chooseExercises(items, title, selection, save, multiple) {
  const chosen = new Set(selection);
  const search = h('input', { class: 'input', type: 'search', placeholder: 'Знайти вправу', 'aria-label': 'Пошук вправи' });
  const list = h('div', { class: 'gym-options' });
  const finish = async ids => { await save(ids); panel.close(); };
  const render = () => {
    const hits = items.filter(item => matchesSearch({ id: item.equipmentId, name: item.label }, search.value));
    list.replaceChildren(...hits.map(item => {
      if (!multiple) return button(item.label, () => finish([item.id]));
      const box = h('input', { type: 'checkbox', checked: chosen.has(item.id),
        onchange: () => box.checked ? chosen.add(item.id) : chosen.delete(item.id) });
      return h('label', { class: 'gym-check' }, box, item.label);
    }));
    if (!hits.length) list.append(h('p', { class: 'muted' }, 'Вправ не знайдено'));
  };
  search.addEventListener('input', render);
  render();
  const panel = sheet(h('div', { class: 'stack' }, search, list,
    multiple ? button('Зберегти заміни', () => finish([...chosen]), 'btn btn-primary') : null,
    !multiple && selection.length ? button('Роз’єднати пару', () => finish([])) : null), { title });
}

export async function exerciseTools(ctx, { clientId, exerciseId }, mode, stay, plannedRest = null, catalog = null) {
  const { store, meta, params, navigate } = ctx;
  const profile = profileOf(meta, clientId);
  const rest = profile.rest?.[exerciseId];
  const pauseHint = rest ? 'Ваша пауза · ' + rest + ' с' + (plannedRest && plannedRest !== rest ? ' (у плані ' + plannedRest + ' с)' : '')
    : plannedRest ? 'Пауза за планом · ' + plannedRest + ' с' : '';
  const pair = profile.pairs?.[exerciseId];
  const alternatives = rulesOf(meta, clientId)[exerciseId] || [];
  const [equipment, undo] = await Promise.all([catalog || store.all('equipment'), store.lastSetChange(clientId, exerciseId)]);
  const choices = equipment.filter(eq => !eq.hidden && !eq.deleted).flatMap(eq =>
    eq.exercises.filter(ex => ex.id !== exerciseId && !ex.deleted).map(ex => ({
      id: ex.id, equipmentId: eq.id, label: ex.name === eq.name ? eq.name : eq.name + ' · ' + ex.name,
      href: '#/client/' + encodeURIComponent(clientId) + '/eq/' + encodeURIComponent(eq.id) + '/' + encodeURIComponent(ex.id) + (params.date ? '?date=' + params.date : ''),
    })));
  const partner = choices.find(item => item.id === pair);
  const reload = () => stay(window.scrollY);
  const change = async (fn, key) => {
    await store.updateGym(clientId, fn, key);
    await reload();
  };
  function restPicker() {
    const input = h('input', { class: 'input', type: 'number', min: 5, max: 3600, step: 1,
      inputmode: 'numeric', placeholder: '5–3600 с', value: rest || '', 'aria-label': 'Відпочинок у секундах' });
    async function set(seconds) {
      await change(old => {
        const durations = { ...old.rest };
        if (seconds) durations[exerciseId] = seconds;
        else delete durations[exerciseId];
        return { rest: durations };
      });
      panel.close();
    }
    const panel = sheet(h('div', { class: 'stack' },
      pauseHint ? h('strong', null, pauseHint) : null,
      h('p', { class: 'muted' }, 'Після підходу таймер запуститься, якщо ввімкнено автозапуск.'),
      h('div', { class: 'gym-tools' }, PRESETS.map(n => button(n + ' с', () => set(n)))),
      h('label', null, 'Свій час у секундах', input),
      button('Зберегти', () => {
        if (!input.value || !input.checkValidity()) { toast('Введіть від 5 до 3600 секунд'); return; }
        return set(Number(input.value));
      }, 'btn btn-primary'),
      button('Загальний таймер', () => set(null))), { title: 'Відпочинок після вправи' });
  }
  const pairPicker = () => chooseExercises(choices, 'Друга вправа суперсету', pair ? [pair] : [],
    ([id]) => change(old => ({ pairs: pairExercises(old.pairs, exerciseId, id) })), false);
  function substitutes() {
    const approved = choices.filter(item => alternatives.includes(item.id));
    const edit = () => {
      panel.close();
      sheetHistorySettled().then(() => chooseExercises(choices, 'Заміни для клієнта', alternatives,
        ids => change(old => ({ rules: { ...old.rules, [exerciseId]: ids } }), 'alternatives'), true));
    };
    const panel = sheet(h('div', { class: 'stack' },
      approved.length ? approved.map(item => button(item.label, () => { panel.close(); navigate(item.href + (params.date ? '&' : '?') + 'instead=' + encodeURIComponent(exerciseId)); }))
        : h('p', { class: 'muted' }, 'Тренер ще не вказав доступних замін для цієї вправи.'),
      meta.role === 'trainer' ? button('Налаштувати заміни', edit, 'btn btn-primary') : null,
      meta.role === 'trainer' ? h('small', null, 'Надішліть клієнту оновлений файл після збереження.') : null),
    { title: 'Заміни від тренера' });
  }
  const revert = async () => {
    if (!await confirmDialog('Скасувати останню зміну підходу від ' + formatDate(undo.date) + '?',
      { ok: 'Повернути', cancel: 'Залишити' })) return;
    await store.undoSet(undo);
    await reload();
    toast('Останню зміну скасовано');
  };
  return h('div', { class: 'gym-actions' },
    mode !== 'cardio' && pauseHint ? h('small', { class: 'rest-hint' }, pauseHint) : null,
    partner ? h('a', { class: 'btn gym-partner', href: partner.href, onclick: e => {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      history.replaceState(history.state, '', partner.href);
      ctx.rerender();
    } }, '⇄ ' + partner.label) : null,
    h('div', { class: 'gym-tools' },
      mode !== 'cardio' ? button('Відпочинок', restPicker) : null,
      button(pair ? 'Змінити пару' : 'Суперсет', pairPicker),
      button('Заміна' + (alternatives.length ? ' · ' + alternatives.length : ''), substitutes)),
    undo ? button('↶ Скасувати останню зміну підходу', revert, 'gym-undo') : null);
}
