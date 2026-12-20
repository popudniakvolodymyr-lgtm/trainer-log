// Екран «Тренажери» (лише тренер): перейменувати тренажер (назва з сайту лишається дрібним підписом),
// додати свій, сховати/показати, вправи (додати/перейменувати/прибрати), регулювання
// (додати позиції / варіанти / «Ручку», перейменувати, уточнити кількість, прибрати), перейменувати варіанти.
// renderEquipment(container, ctx), ctx = { store, meta, params, navigate(hash), rerender() }.

import { h, mount, sheet, toast, confirmDialog } from './dom.js';
import { GROUPS, WEIGHT_MODES, exerciseWeightMode } from '../core/model.js';
import { MUSCLES, groupsFor } from '../core/muscles.js';
import { isOffMenu, matchesSearch } from '../core/catalog.js';
import {
  assignMuscles, renameEquipment, setHidden, addEquipment, addExercise, renameExercise, removeExercise,
  addAdjustment, renameAdjustment, renameOption, addOption, setPositionCount, removeAdjustment, parseOptions,
} from '../schemes/equipment-edit.js';
import { handleIcon } from '../schemes/handles.js';
import { APPROX_TEXT } from '../schemes/svg.js';

const live = (list) => (list || []).filter((x) => !x.deleted);

function sortEquipment(a, b) {
  const an = a.siteNo ?? Infinity;
  const bn = b.siteNo ?? Infinity;
  if (an !== bn) return an - bn;
  return a.name.localeCompare(b.name, 'uk');
}

const siteText = (eq) => (eq.siteName ? `З сайту${eq.siteNo ? ` №${eq.siteNo}` : ''}: «${eq.siteName}»` : 'Свій тренажер');

/** Поле + кнопка в один рядок. onSave(value) може кинути Error — текст піде в toast. */
function inlineEdit({ value = '', placeholder = '', button = 'Зберегти', type = 'text', label, onSave, inputAttrs = {} }) {
  const input = h('input', {
    class: 'input', type, value: String(value), placeholder, 'aria-label': label || placeholder,
    autocomplete: 'off', enterkeyhint: 'done', ...inputAttrs,
  });
  const form = h('form', {
    class: 'eq-inline', novalidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      onSave(input.value, input);
    },
  }, input, h('button', { class: 'btn btn-small', type: 'submit' }, button));
  return form;
}

function positionInput(a, onSave) {
  const pending = a.unknown || a.approx;
  return inlineEdit({
    value: pending ? '' : a.count, placeholder: pending ? 'Кількість позицій' : '', type: 'number',
    label: 'Кількість позицій', button: pending ? 'Уточнити' : 'Позицій',
    inputAttrs: { min: 2, max: 30, inputmode: 'numeric' }, onSave,
  });
}

// Шкала спільна для всіх карток. Поточну позицію людини тут не змінюємо.
export function verifyScale(ctx, equipment, adjustment, onSaved) {
  if (ctx.meta.role !== 'trainer' || adjustment.kind !== 'positions' ||
      !(adjustment.approx || adjustment.unknown)) return;
  const error = h('p', { class: 'field-error', role: 'alert' });
  let busy = false;
  const form = positionInput(adjustment, async value => {
    if (busy) return;
    busy = true;
    try {
      const next = setPositionCount(equipment, adjustment.id, value);
      await ctx.store.put('equipment', next, { expected: equipment });
    } catch (err) {
      error.textContent = err instanceof RangeError || err.message?.startsWith('Кількість позицій')
        ? err.message : 'Не вдалося зберегти. Перевірте шкалу та спробуйте ще раз.';
      busy = false;
      return;
    }
    if (panel.el.isConnected) {
      panel.close();
      await onSaved();
    }
    toast('Шкалу уточнено');
  });
  const panel = sheet(h('div', { class: 'stack verify-scale' },
    h('strong', null, equipment.name + ' · ' + adjustment.label),
    h('p', null, 'Порахуйте всі положення на тренажері. Введіть загальну кількість для всіх клієнтів.'),
    h('small', { class: 'muted' }, 'Вибрана позиція клієнта залишиться без змін.'),
    form, error), { title: 'Уточнити шкалу' });
}

const kindText = (a) => {
  if (a.id === 'handle') return 'Ручка — 5 малюнків';
  if (a.kind === 'positions') return `Позиції 1…${a.count}`;
  return `Варіанти: ${live(a.options).length}`;
};

/** Нижня панель редагування одного тренажера. Після закриття — onDone(changed). */
function openEditor(store, initial, onDone) {
  let eq = initial;
  let changed = false;
  let handle = null;
  const body = h('div', { class: 'eq-editor' });

  async function commit(fn, okText = 'Збережено', errorBox = null) {
    let next;
    try {
      next = fn(eq);
    } catch (err) {
      if (errorBox) errorBox.textContent = err.message;
      else toast(err.message || 'Перевірте введене');
      return false;
    }
    try {
      await store.put('equipment', next, { expected: eq });
    } catch (err) {
      if (!(err instanceof RangeError)) console.error(err);
      const message = err instanceof RangeError ? err.message : 'Не вдалося зберегти. Спробуйте ще раз.';
      if (errorBox) errorBox.textContent = message; else toast(message, { duration: 5000 });
      return false;
    }
    eq = (await store.get('equipment', eq.id)) || next;
    changed = true;
    const titleEl = handle && handle.el.querySelector('.sheet-title');
    if (titleEl) titleEl.textContent = eq.name;
    draw();
    toast(okText);
    return true;
  }

  function muscleEditor(ex) {
    if (exerciseWeightMode(eq, ex.id) === 'cardio' || groupsFor(ex.id).length) return null;
    const selected = new Set(groupsFor(ex.id, eq));
    const list = h('details', { class: 'exercise-muscles' },
      h('summary', null, 'Основні м’язи · ' + ([...selected].map(g => MUSCLES[g]).join(', ') || 'не вибрано')),
      Object.entries(MUSCLES).map(([key, name]) => h('label', { class: 'gym-check' },
        h('input', { type: 'checkbox', value: key, checked: selected.has(key),
          onchange: e => e.target.checked ? selected.add(key) : selected.delete(key) }), name)),
      h('button', { type: 'button', class: 'btn btn-primary',
        onclick: () => commit(e => assignMuscles(e, ex.id, [...selected])) }, 'Зберегти групи'));
    return list;
  }

  function adjustmentItem(a) {
    const parts = [
      h('div', { class: 'eq-item-head' },
        h('span', { class: 'eq-item-title' }, a.label),
        h('span', { class: 'eq-tag' }, kindText(a))),
      inlineEdit({ value: a.label, label: 'Назва регулювання', onSave: (v) => commit((e) => renameAdjustment(e, a.id, v)) }),
    ];
    if (a.kind === 'positions') {
      if (a.approx || a.unknown) {
        parts.push(h('p', { class: 'approx' }, APPROX_TEXT),
          h('p', { class: 'eq-sub' }, 'Подивились у залі — впишіть точну кількість позицій, позначка зникне.'));
      }
      const error = h('p', { class: 'field-error', role: 'alert' });
      parts.push(positionInput(a, v => commit(e => setPositionCount(e, a.id, v), 'Кількість позицій збережено', error)), error);
    } else if (a.id === 'handle') {
      parts.push(h('div', { class: 'eq-kind' }, live(a.options).map((o) => h('span', { class: 'opt-pic opt-pic-small', title: o.label, html: handleIcon(o.id, { width: 54, height: 36 }) }))));
    } else {
      parts.push(h('div', { class: 'eq-opts' },
        live(a.options).map((o) => h('div', { class: 'eq-inline' },
          o.color ? h('span', { class: 'swatch', style: { background: o.color } }) : null,
          inlineEdit({ value: o.label, label: 'Назва варіанта', onSave: (v) => commit((e) => renameOption(e, a.id, o.id, v)) }))),
        inlineEdit({ placeholder: 'Новий варіант', button: 'Додати', onSave: (v) => commit((e) => addOption(e, a.id, v), 'Варіант додано') })));
    }
    parts.push(h('button', {
      class: 'btn btn-small btn-link-danger', type: 'button',
      onclick: async () => {
        const ok = await confirmDialog(`Прибрати регулювання «${a.label}»? Значення клієнтів для нього більше не показуватимуться.`, { ok: 'Прибрати', danger: true });
        if (ok) commit((e) => removeAdjustment(e, a.id), 'Регулювання прибрано');
      },
    }, 'Прибрати регулювання'));
    return h('div', { class: 'eq-item', dataset: { adjustment: a.id } }, parts);
  }

  function addAdjustmentForm() {
    const hasHandle = live(eq.adjustments).some((a) => a.id === 'handle');
    let kind = 'positions';
    const label = h('input', { class: 'input', type: 'text', placeholder: 'Назва, напр. «Валик»', 'aria-label': 'Назва регулювання', autocomplete: 'off' });
    const count = h('input', { class: 'input', type: 'number', min: 2, max: 30, value: 5, inputmode: 'numeric', 'aria-label': 'Кількість позицій' });
    const options = h('textarea', { class: 'input', rows: 3, placeholder: 'Кожен варіант з нового рядка', 'aria-label': 'Варіанти' });
    const countRow = h('label', { class: 'eq-inline' }, h('span', null, 'Позицій:'), count);
    const optsRow = h('div', null, options);
    const kinds = [['positions', 'Позиції 1…N'], ['options', 'Варіанти'], ...(hasHandle ? [] : [['handle', 'Ручка']])];
    const sync = () => {
      countRow.hidden = kind !== 'positions';
      optsRow.hidden = kind !== 'options';
      label.hidden = kind === 'handle';
    };
    const radios = h('div', { class: 'eq-kind', role: 'radiogroup' }, kinds.map(([k, text]) => h('label', null,
      h('input', { type: 'radio', name: 'adj-kind', value: k, checked: k === kind, onchange: () => { kind = k; sync(); } }),
      text)));
    sync();
    return h('form', {
      class: 'eq-section', novalidate: true,
      onsubmit: (e) => {
        e.preventDefault();
        const spec = kind === 'handle' ? { kind }
          : kind === 'positions' ? { kind, label: label.value, count: count.value }
            : { kind, label: label.value, options: parseOptions(options.value) };
        commit((x) => addAdjustment(x, spec), 'Регулювання додано');
      },
    },
    h('h3', null, 'Додати регулювання'),
    radios, label, countRow, optsRow,
    h('button', { class: 'btn btn-primary', type: 'submit' }, 'Додати регулювання'));
  }

  function draw() {
    const exercises = live(eq.exercises);
    // Кросовер: у вправ свій тип ваги — показуємо його біля кожної вправи.
    const ownModes = exercises.some((x) => x.weightMode && x.weightMode !== eq.weightMode);
    mount(body,
      h('section', { class: 'eq-section' },
        h('h3', null, 'Назва'),
        inlineEdit({ value: eq.name, label: 'Назва тренажера', onSave: (v) => commit((e) => renameEquipment(e, v)) }),
        h('p', { class: 'eq-sub' }, siteText(eq)),
        h('p', { class: 'eq-sub' }, `${GROUPS[eq.group] || ''} · ${ownModes ? 'тип ваги — свій у кожної вправи' : WEIGHT_MODES[eq.weightMode] || ''}`),
        h('button', {
          class: 'btn', type: 'button',
          onclick: () => commit((e) => setHidden(e, !isOffMenu(e)), isOffMenu(eq) ? 'Тренажер знову в меню' : 'Тренажер сховано з меню'),
        }, isOffMenu(eq) ? 'Показати в меню клієнтів' : 'Сховати з меню клієнтів')),
      h('section', { class: 'eq-section' },
        h('h3', null, 'Вправи'),
        exercises.map((x) => h('div', { class: 'eq-item' },
          inlineEdit({ value: x.name, label: 'Назва вправи', onSave: (v) => commit((e) => renameExercise(e, x.id, v)) }),
          muscleEditor(x),
          ownModes ? h('p', { class: 'eq-sub' }, WEIGHT_MODES[exerciseWeightMode(eq, x.id)] || '') : null,
          exercises.length > 1 ? h('button', {
            class: 'btn btn-small btn-link-danger', type: 'button',
            onclick: async () => {
              const ok = await confirmDialog(`Прибрати вправу «${x.name}»? Її записи сховаються разом із нею.`, { ok: 'Прибрати', danger: true });
              if (ok) commit((e) => removeExercise(e, x.id), 'Вправу прибрано');
            },
          }, 'Прибрати вправу') : null)),
        inlineEdit({ placeholder: 'Нова вправа', button: 'Додати', label: 'Нова вправа', onSave: (v) => commit((e) => addExercise(e, v), 'Вправу додано') })),
      h('section', { class: 'eq-section' },
        h('h3', null, 'Регулювання'),
        eq.schemeId ? h('p', { class: 'eq-sub' }, 'Для цього тренажера намальовано схему.') : h('p', { class: 'eq-sub' }, 'Схеми ще немає — регулювання показуються списком.'),
        live(eq.adjustments).length
          ? live(eq.adjustments).map(adjustmentItem)
          : h('p', { class: 'muted' }, 'Регулювань ще не додано.')),
      addAdjustmentForm());
  }

  draw();
  handle = sheet(body, { title: eq.name });
  handle.closed.then(() => onDone(changed));
  return handle;
}

/** Панель «Новий тренажер». onCreated(equipment). */
function openAddSheet(store, onCreated) {
  const name = h('input', { class: 'input', type: 'text', id: 'eq-name', maxlength: 80, autocomplete: 'off', placeholder: 'Напр. «Смітт»' });
  const group = h('select', { class: 'input', id: 'eq-group' },
    Object.entries(GROUPS).map(([id, label]) => h('option', { value: id }, label)));
  const mode = h('select', { class: 'input', id: 'eq-mode' },
    Object.entries(WEIGHT_MODES).map(([id, label]) => h('option', { value: id }, label)));
  const exercise = h('input', { class: 'input', type: 'text', id: 'eq-ex', maxlength: 80, autocomplete: 'off', placeholder: 'Як назва тренажера' });
  const error = h('p', { class: 'field-error', role: 'alert' });
  let busy = false;
  const form = h('form', {
    class: 'form', novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      let eq;
      try {
        eq = addEquipment({ name: name.value, group: group.value, weightMode: mode.value, exerciseName: exercise.value });
      } catch (err) {
        error.textContent = err.message;
        return;
      }
      busy = true;
      try {
        await store.put('equipment', eq);
        handle.close();
        toast('Тренажер додано');
        onCreated(await store.get('equipment', eq.id) || eq);
      } catch (err) {
        console.error(err);
        toast('Не вдалося зберегти. Спробуйте ще раз.');
      } finally {
        busy = false;
      }
    },
  },
  h('label', { class: 'label', for: 'eq-name' }, 'Назва'), name,
  h('label', { class: 'label', for: 'eq-group' }, 'Розділ каталогу'), group,
  h('label', { class: 'label', for: 'eq-mode' }, 'Тип ваги'), mode,
  h('label', { class: 'label', for: 'eq-ex' }, 'Перша вправа (необов\'язково)'), exercise,
  error,
  h('button', { class: 'btn btn-primary btn-big', type: 'submit' }, 'Додати тренажер'));
  name.addEventListener('input', () => { error.textContent = ''; });
  const handle = sheet(form, { title: 'Новий тренажер' });
  setTimeout(() => name.focus(), 50);
  return handle;
}

export async function renderEquipment(container, ctx, state = {}) {
  const { store } = ctx;
  const all = live(await store.all('equipment')).sort(sortEquipment);
  const pending = eq => live(eq.adjustments).filter(a => a.approx || a.unknown);
  const uncertain = all.filter(eq => !isOffMenu(eq) && pending(eq).length);
  const refresh = () => renderEquipment(container, ctx, { query: search.value, check: verify.checked });
  const edit = (eq) => {
    const editor = openEditor(store, eq, changed => { if (changed) refresh(); });
    if (verify.checked) {
      const id = pending(eq)[0]?.id;
      const item = [...editor.el.querySelectorAll('[data-adjustment]')].find(el => el.dataset.adjustment === id);
      if (item) requestAnimationFrame(() => item.scrollIntoView({ block: 'center' }));
    }
  };

  const listBox = h('div');
  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Пошук тренажера', 'aria-label': 'Пошук тренажера', autocomplete: 'off',
  });

  search.value = state.query || '';
  const verify = h('input', { type: 'checkbox', checked: !!state.check, id: 'verify-scales' });
  const filter = h('label', { class: 'gym-check verify-scales' }, verify,
    'Потребує звірки · ' + uncertain.length + ' у меню');
  const drawList = () => {
    const q = search.value.trim().toLowerCase();
    const shown = all.filter(e => (!verify.checked || pending(e).length)
      && (!q || matchesSearch(e, q) || live(e.exercises).some(ex => ex.name.toLowerCase().includes(q))));
    if (!shown.length) {
      mount(listBox, h('p', { class: 'muted' }, 'Нічого не знайдено.'));
      return;
    }
    mount(listBox, Object.entries(GROUPS).map(([gid, gname]) => {
      const items = shown.filter((e) => e.group === gid);
      if (!items.length) return null;
      return [
        h('h2', { class: 'eq-group' }, gname),
        h('ul', { class: 'eq-list' }, items.map((e) => h('li', null,
          h('button', { class: `eq-row${isOffMenu(e) ? ' is-hidden' : ''}`, type: 'button', dataset: { eq: e.id }, onclick: () => edit(e) },
            h('span', { class: 'eq-row-main' },
              h('span', { class: 'eq-row-name' }, e.name),
              e.siteName && e.siteName !== e.name ? h('span', { class: 'eq-row-site' }, e.siteName) : null,
              pending(e).length ? h('span', { class: 'verify-list' }, 'Уточнити · ' + pending(e).map(a => a.label).join(', ')) : null),
            e.hidden === true ? h('span', { class: 'eq-tag eq-tag-hidden' }, 'сховано') : null,
            e.retired && isOffMenu(e) ? h('span', { class: 'eq-tag eq-tag-hidden' }, 'прибрано з каталогу') : null,
            e.schemeId ? h('span', { class: 'eq-tag' }, 'схема') : null,
            h('span', { 'aria-hidden': 'true' }, '›'))))),
      ];
    }));
  };
  search.addEventListener('input', drawList);
  verify.addEventListener('change', drawList);
  drawList();

  mount(container, h('div', { class: 'screen eq-screen' },
    h('h1', null, 'Тренажери'),
    h('p', { class: 'muted' }, 'Назви, вправи й регулювання. Зміни видно в картках усіх клієнтів.'),
    h('button', {
      class: 'btn btn-primary btn-big', type: 'button',
      onclick: () => openAddSheet(store, (eq) => { refresh(); edit(eq); }),
    }, '+ Додати свій тренажер'),
    h('div', { class: 'eq-toolbar' }, search), filter,
    listBox));
}
