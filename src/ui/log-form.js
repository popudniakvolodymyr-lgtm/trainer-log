// Форми журналу: запис/правка підходу (нижня панель) і вибір значення регулювання.

import { h, sheet, toast, confirmDialog } from './dom.js';
import { validateSet, formatNumber, formatDate, isLegacyHandsSet, legacyHandsTotal, today, FEELS, feelOf } from '../core/model.js';
import { validLogDate } from './log-data.js';
import { APPROX_TEXT } from '../schemes/index.js';

const REPS = { key: 'reps', label: 'Повторення', step: 1, mode: 'numeric' };

/** Поля за типом ваги (ключі збігаються з validateSet). */
export const SET_FIELDS = {
  single: [REPS, { key: 'weight', label: 'Вага, кг', step: 0.5 }],
  perHand: [REPS,
    { key: 'left', label: 'Л — ліва рука, кг', step: 0.5 },
    { key: 'right', label: 'П — права рука, кг', step: 0.5 }],
  // Жим ногами / гак-машина: одна вага на платформі; «Одна нога» — ще вибір лівої / правої.
  legs: [REPS, { key: 'weight', label: 'Вага, кг', step: 0.5 }],
  bodyweight: [REPS, { key: 'extra', label: 'Додаткова вага, кг (необов\'язково)', step: 0.5 }],
  cardio: [
    { key: 'minutes', label: 'Тривалість, хв', step: 1, mode: 'decimal' },
    { key: 'km', label: 'Дистанція, км (необов\'язково)', step: 0.5 },
    { key: 'kcal', label: 'Калорії, ккал (необов\'язково)', step: 10, mode: 'numeric' },
  ],
};

const asText = (v) => (v === null || v === undefined ? '' : formatNumber(v));

/** Значення поля як число: кома → крапка; не число → null. */
function toNumber(text) {
  const s = String(text).trim().replace(',', '.');
  if (s === '' || !/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null;
  return Number(s);
}

// Поля ваги, на які діє крок тренажера (model.weightStep).
const STEPPED = new Set(['weight', 'left', 'right']);

/** Найближче кратне кроку (для підстановки в новий підхід). */
const snap = (v, step) => (typeof v === 'number' && step ? Math.round(Math.round(v / step) * step * 100) / 100 : v);

/**
 * Перемикач з кількох кнопок (стилі вкладок вправ). → { el, set(value) }
 * options: [[value, 'Текст'], …]
 */
function segmented(label, options, value, onChange) {
  const buttons = options.map(([v, text]) => h('button', {
    class: 'ex-tab', type: 'button', role: 'radio', dataset: { value: v },
    style: { border: '0', font: 'inherit', cursor: 'pointer' },
    onclick: () => { set(v); onChange(v); },
  }, text));
  function set(v) {
    for (const b of buttons) {
      const on = b.dataset.value === v;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.style.background = on ? '' : 'transparent';
    }
  }
  set(value);
  return { el: h('div', { class: 'ex-switch', role: 'radiogroup', 'aria-label': label }, buttons), set };
}

/**
 * Відкриває панель підходу.
 * opts: { weightMode, step?: 5|2.5|null (крок ваги тренажера), initial: Set|null, title,
 *         onSave(set, date) → Promise, onDelete?() → Promise, allowAgain?,
 *         date?: 'YYYY-MM-DD' (новий підхід; за замовчуванням сьогодні), initialFor?(date) → Set|null,
 *         deleteText? — текст підтвердження видалення }
 * Підставляємо останній підхід цього варіанта з comparisonFor. Змінені вручну поля зберігаємо.
 * У новому підході вага — найближче кратне кроку.
 * кнопки ваги −крок/+крок; невірне введення лишається в полях, підказка під полем.
 * weightMode 'legs': перемикач «Дві ноги / Одна нога» (+ «Ліва / Права»); стартовий вибір —
 * як в initial (останній підхід клієнта на цьому тренажері). Правка старого підходу «Л/П»
 * (до перемикача) — у старій формі з двома полями, щоб нічого не загубилось.
 * Вибір у підході (P1): choices — регулювання-варіанти тренажера (ручка, хват, стійка), кожне — ряд
 * кнопок; chosen — початковий вибір {adjId: optionId} (новий підхід — formChoices у момент відкриття;
 * правка — вибір цього підходу, initial.adj); chosenFor(date) → вибір | Promise вибору — після зміни
 * дати, якщо ряди ще не чіпали;
 * adjustments — усі регулювання тренажера (перевірка adj у validateSet). Повторний натиск знімає вибір.
 * «Як пройшов підхід» (P2): 5 смайликів (FEELS) з підписом вибраного; новий підхід — без вибору,
 * правка — смайлик цього підходу; повторний натиск знімає; після «Зберегти й додати ще» — знову без вибору.
 */
export function openSetForm({
  weightMode, step = null, repsOnly = false, initial: given = null, title, onSave, onDelete = null, allowAgain = false,
  date: givenDate = null, initialFor = null, deleteText = 'Видалити цей підхід?',
  clientName, contextFor, creditFor = null, line, comparisonFor = null, choices = [], chosen: givenChosen = null, chosenFor = null, adjustments = null,
}) {
  const isNew = !onDelete;
  // Новий підхід: рядок «Дата: сьогодні» (вибір дати, майбутнє заборонено). Зміна дати — підстановка
  // з initialFor(date) (останній підхід до цієї дати). onSave(set, date); після запису на іншу дату — тост.
  const todayStr = today();
  let date = isNew ? (validLogDate(givenDate, todayStr) || todayStr) : null;
  const legacyEdit = weightMode === 'legs' && !isNew && isLegacyHandsSet(given);
  const mode = legacyEdit ? 'perHand' : weightMode;
  const prepare = (g) => {
    if ((mode === 'legs' || mode === 'single') && isLegacyHandsSet(g)) {
      // Новий підхід (або правка в single) після старого «Л/П»: загальна вага — сума сторін.
      const sum = legacyHandsTotal(g);
      return mode === 'legs'
        ? { reps: g.reps, weight: sum || null, leg: null }
        : { reps: g.reps, weight: sum };
    }
    return g;
  };
  let initial = prepare(given);
  // На килимку потрібні лише повторення. Не ховаємо вже записану вагу при редагуванні.
  const fields = (SET_FIELDS[mode] || [])
    .filter(f => f.key !== 'extra' || !repsOnly || (!isNew && given?.extra != null))
    .map(f => step && STEPPED.has(f.key) ? { ...f, step, snap: true } : f);

  // «Дві ноги» (leg = null) | «Одна нога» + сторона.
  let leg = initial && (initial.leg === 'left' || initial.leg === 'right') ? initial.leg : null;
  let side = leg || 'left';
  let legRows = null;
  let refreshComparison = () => {};
  const edited = new Set();
  let legTouched = false;
  const context = h('span', { class: 'log-context' });
  let syncLeg = null;
  if (mode === 'legs') {
    const sideSwitch = segmented('Яка нога', [['left', 'Ліва'], ['right', 'Права']], side, (v) => { legTouched = true; side = v; leg = v; refreshComparison(); });
    const showSide = () => { sideSwitch.el.style.display = leg ? '' : 'none'; };
    const legsSwitch = segmented('Скільки ніг', [['both', 'Дві ноги'], ['one', 'Одна нога']], leg ? 'one' : 'both', (v) => {
      legTouched = true;
      leg = v === 'one' ? side : null;
      showSide();
      refreshComparison();
    });
    syncLeg = (next) => {
      leg = next && (next.leg === 'left' || next.leg === 'right') ? next.leg : null;
      if (leg) side = leg;
      legsSwitch.set(leg ? 'one' : 'both');
      sideSwitch.set(side);
      showSide();
    };
    showSide();
    legRows = h('div', { class: 'log-field' }, legsSwitch.el, sideSwitch.el);
  }
  const startValue = (f) => {
    if (!initial) return '';
    const v = initial[f.key];
    return asText(isNew && f.snap ? snap(v, step) : v);
  };
  const inputs = {};
  const errors = {};
  let busy = false;

  const rows = fields.map((f) => {
    const input = h('input', {
      class: 'input log-input', type: 'text', id: `f-${f.key}`, name: f.key,
      inputmode: f.mode || 'decimal', autocomplete: 'off', enterkeyhint: 'done',
      value: startValue(f),
    });
    inputs[f.key] = input;
    errors[f.key] = h('p', { class: 'field-error', id: `e-${f.key}`, role: 'alert' });
    input.setAttribute('aria-describedby', `e-${f.key}`);
    input.addEventListener('input', () => {
      edited.add(f.key);
      errors[f.key].textContent = '';
      input.removeAttribute('aria-invalid');
      updateLabel();
    });
    const bump = (dir) => {
      const cur = toNumber(input.value);
      const base = cur === null ? 0 : cur;
      // З кроком тренажера — до сусіднього кратного (42,5 → +5 → 45).
      const raw = f.snap
        ? (dir > 0 ? Math.floor(base / f.step + 1e-9) + 1 : Math.ceil(base / f.step - 1e-9) - 1) * f.step
        : base + dir * f.step;
      const next = Math.max(0, Math.round(raw * 100) / 100);
      input.value = formatNumber(next);
      input.dispatchEvent(new Event('input'));
    };
    return h('div', { class: 'log-field log-number' },
      h('label', { class: 'label', for: `f-${f.key}` }, f.label.replace(' (необов\'язково)', ' · за бажанням')),
      h('div', { class: 'log-row' },
        h('button', { class: 'btn log-step', type: 'button', 'aria-label': `Зменшити · ${f.label} на ${formatNumber(f.step)}`, onclick: () => bump(-1) },
          f.snap ? `−${formatNumber(f.step)}` : '−'),
        input,
        h('button', { class: 'btn log-step', type: 'button', 'aria-label': `Збільшити · ${f.label} на ${formatNumber(f.step)}`, onclick: () => bump(1) },
          f.snap ? `+${formatNumber(f.step)}` : '+')),
      mode === 'perHand' && f.key === 'right'
        ? h('button', {
          class: 'btn log-copy', type: 'button',
          onclick: () => { inputs.right.value = inputs.left.value; inputs.right.dispatchEvent(new Event('input')); },
        }, 'П = Л')
        : null,
      errors[f.key]);
  });

  // --- вибір ручки / хвату / стійки: ряд кнопок на кожне регулювання-варіант ---
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  let chosen = { ...(isObj(givenChosen) ? givenChosen : (!isNew && given && isObj(given.adj) ? given.adj : {})) };
  let choicesTouched = false;
  // chosenFor(date) може читати сховище: збереження дочікується останнього вибору дати (choicesSeq).
  let pendingChoices = null;
  let choicesSeq = 0;
  const choiceButtons = [];
  const paintChoices = () => {
    refreshComparison();
    for (const { adjId, optId, btn } of choiceButtons) {
      const on = chosen[adjId] === optId;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  const choiceRows = (choices || []).map((a) => {
    const labelId = `l-adj-${a.id}`;
    const buttons = (a.options || []).filter((o) => o && !o.deleted).map((o) => {
      const btn = h('button', {
        class: 'log-chip', type: 'button', dataset: { adj: a.id, value: o.id },
        onclick: () => {
          choicesTouched = true;
          if (chosen[a.id] === o.id) delete chosen[a.id];
          else chosen[a.id] = o.id;
          paintChoices();
        },
      }, o.color ? h('span', { class: 'swatch', style: { background: o.color } }) : null, o.label);
      choiceButtons.push({ adjId: a.id, optId: o.id, btn });
      return btn;
    });
    if (!buttons.length) return null;
    return h('div', { class: 'log-field log-choice' },
      h('span', { class: 'label', id: labelId }, a.label),
      h('div', { class: 'log-chips', role: 'group', 'aria-labelledby': labelId }, buttons));
  });
  paintChoices();

  // --- «Як пройшов підхід»: 5 смайликів і підпис вибраного ---
  let feel = !isNew && given && feelOf(given.feel) ? given.feel : null;
  const feelText = h('p', { class: 'log-feel-text', 'aria-live': 'polite' });
  const feelButtons = FEELS.map((f) => h('button', {
    class: 'log-feel-btn', type: 'button', title: f.label, 'aria-label': f.label, dataset: { feel: String(f.value) },
    onclick: () => { feel = feel === f.value ? null : f.value; paintFeel(); },
  }, f.emoji));
  function paintFeel() {
    feelButtons.forEach((b, i) => {
      const on = FEELS[i].value === feel;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    feelText.textContent = feel ? feelOf(feel).label : 'Не обов\'язково';
    feelText.classList.toggle('is-set', !!feel);
  }
  paintFeel();
  const feelRow = h('div', { class: 'log-field log-feel' },
    h('span', { class: 'label', id: 'l-feel' }, 'Як пройшов підхід'),
    h('div', { class: 'log-feel-row', role: 'group', 'aria-labelledby': 'l-feel' }, feelButtons),
    feelText);

  // Рядок «Дата: сьогодні» — лише в новому підході. Натиск відкриває нативний вибір дати
  // (прозорий input type=date поверх рядка; showPicker — де браузер його має).
  let dateRow = null;
  if (isNew) {
    const dateText = h('span', { class: 'log-date-value' });
    const dateError = h('p', { class: 'field-error', role: 'alert' });
    const picker = h('input', {
      class: 'log-date-input', type: 'date', id: 'f-date', max: todayStr, value: date,
      'aria-label': 'Дата підходу',
    });
    const showDate = () => {
      dateText.textContent = date === todayStr ? 'Сьогодні' : formatDate(date);
      dateRow.classList.toggle('is-past', date !== todayStr);
    };
    picker.addEventListener('click', () => {
      try { if (typeof picker.showPicker === 'function') picker.showPicker(); } catch { /* немає жесту — браузер відкриє сам */ }
    });
    picker.addEventListener('change', () => {
      const next = validLogDate(picker.value, todayStr);
      dateError.textContent = picker.value && !next ? 'Майбутню дату вибрати не можна' : '';
      const was = date;
      date = next || was;
      picker.value = date;
      showDate();
      if (date !== was && initialFor) {
        initial = prepare(initialFor(date));
        if (syncLeg && !legTouched) syncLeg(initial);
        for (const f of fields) {
          if (edited.has(f.key)) continue;
          inputs[f.key].value = startValue(f);
          errors[f.key].textContent = '';
          inputs[f.key].removeAttribute('aria-invalid');
        }
      }
      // Вибір ручки / хвату — з тієї дати, якщо його ще не змінювали руками.
      refreshComparison();
      if (date !== was && chosenFor && !choicesTouched) {
        const asked = date;
        const seq = ++choicesSeq;
        pendingChoices = Promise.resolve(chosenFor(date)).then((next) => {
          if (seq !== choicesSeq || date !== asked || choicesTouched) return;
          chosen = { ...(isObj(next) ? next : {}) };
          paintChoices();
        }).catch((err) => console.error(err)).finally(() => {
          if (seq === choicesSeq) pendingChoices = null;
        });
      }
    });
    dateRow = h('div', { class: 'log-field log-day' },
      h('label', { class: 'log-date', for: 'f-date' },
        dateText,
        h('span', { class: 'log-date-hint', 'aria-hidden': 'true' }, '▾'),
        picker),
      dateError);
    showDate();
  }

  // → Set | null (null — є помилки, вони вже показані під полями)
  function validate() {
    const raw = {};
    for (const f of fields) raw[f.key] = inputs[f.key].value;
    if (mode === 'legs') raw.leg = leg;
    raw.adj = chosen;
    raw.feel = feel;
    // Правка старого підходу, де вагу не міняли (записано до кроку 5 / 2,5 кг), — не блокуємо.
    const keptOld = !isNew && initial && fields.filter((f) => f.snap)
      .every((f) => toNumber(inputs[f.key].value) === initial[f.key]);
    return validateSet(mode, raw, { step: keptOld ? null : step, adjustments: adjustments || choices || [] });
  }
  function collect() {
    const res = validate();
    for (const f of fields) {
      const msg = res.ok ? '' : (res.errors[f.key] || '');
      errors[f.key].textContent = msg;
      if (msg) inputs[f.key].setAttribute('aria-invalid', 'true');
      else inputs[f.key].removeAttribute('aria-invalid');
    }
    if (res.ok) return res.set;
    const first = fields.find((f) => res.errors[f.key]);
    if (first) inputs[first.key].focus();
    return null;
  }

  const warmup = h('input', { type: 'checkbox', checked: !isNew && given?.warmup === true });
  const creditBox = h('div', { class: 'plan-credit', hidden: true });
  let credit = !isNew ? given?.planFor : null;
  function showCredit() {
    creditBox.hidden = true;
    if (!creditFor || warmup.checked) { credit = null; return; }
    const offers = creditFor(date);
    if (!offers.length) { credit = null; return; }
    creditBox.hidden = false;
    const buttons = offers.map(({ target, label }) => {
      const checked = credit?.date === target.date && credit.exerciseId === target.exerciseId;
      const input = h('input', { type: 'checkbox', checked, name: 'planFor', value: target.exerciseId,
        onchange: () => {
          credit = input.checked ? target : null;
          for (const other of creditBox.querySelectorAll('input')) if (other !== input) other.checked = false;
          updateContext();
        } });
      return h('label', { class: 'gym-check' }, input, h('span', null, label));
    });
    if (credit && !buttons.some(b => b.querySelector('input').checked)) credit = null;
    creditBox.replaceChildren(...buttons);
  }
  function updateContext() { context.textContent = contextFor?.(date, credit) || ''; }
  const compareBox = h('div', { class: 'log-previous' });
  const save = h('button', { class: 'btn btn-primary btn-big', type: 'submit' });
  let pick = null;
  let source = '';
  function updateLabel() {
    const result = validate();
    const summary = result.ok && line ? line({ ...result.set, adj: undefined, feel: null }) : '';
    save.textContent = summary ? 'Зберегти ' + summary : 'Зберегти підхід';
    const caption = compareBox.querySelector('summary');
    if (caption) {
      caption.replaceChildren((edited.size ? 'З історії ' : 'З підходу ') + source,
        h('strong', null, line({ ...pick, adj: undefined, feel: null, leg: null, warmup: false })));
    }
  }
  function fill(previous, info) {
    pick = previous;
    source = info;
    initial = prepare(previous);
    for (const f of fields) {
      if (edited.has(f.key)) continue;
      inputs[f.key].value = startValue(f);
      errors[f.key].textContent = '';
      inputs[f.key].removeAttribute('aria-invalid');
    }
    updateLabel();
  }
  refreshComparison = () => {
    showCredit();
    updateContext();
    if (!comparisonFor) { updateLabel(); return; }
    const match = comparisonFor(date, { leg, adj: chosen, warmup: warmup.checked }, (set, day, n) => {
      edited.clear();
      fill(set, match.caption(day, n));
      match.view.open = false;
      match.view.querySelector('summary').focus({ preventScroll: true });
    });
    compareBox.replaceChildren(...(match.view ? [match.view] : []));
    compareBox.hidden = !match.view;
    fill(match.last, match.source);
  };
  warmup.onchange = refreshComparison;
  refreshComparison();
  async function submit(again) {
    if (busy) return;
    if (pendingChoices) {
      busy = true;
      try {
        // Якщо дату змінили ще раз, поки ми чекали, дочекаємося й нового читання.
        while (pendingChoices) await pendingChoices;
      } finally {
        busy = false;
      }
    }
    const set = collect();
    if (!set) return;
    busy = true;
    try {
      if (weightMode !== 'cardio' && warmup.checked) set.warmup = true;
      if (!set.warmup && credit) set.planFor = { ...credit };
      const record = await onSave(set, date);
      if (record) toast('🏆 Новий особистий рекорд!', { duration: 3600 });
      else if (date && date !== todayStr) toast(`Записано на ${formatDate(date)}`);
      else if (again) toast('Підхід записано');
      if (!again) handle.close();
      // «Додати ще»: оцінку ставлять кожному підходу окремо — смайлик скинуто, решта лишається.
      else {
        edited.clear();
        credit = null;
        warmup.checked = false;
        feel = null;
        paintFeel();
        refreshComparison();
        form.querySelector('.log-fields').scrollTop = 0;
      }
    } catch (err) {
      console.error(err);
      toast(/^(Підхід|Запис) уже/.test(err.message) ? err.message : 'Не вдалося зберегти. Спробуйте ще раз.');
    } finally {
      busy = false;
    }
  }

  const form = h('form', {
    class: 'form log-form', novalidate: true,
    onsubmit: (e) => { e.preventDefault(); submit(false); },
  },
  h('div', { class: 'log-meta' }, context, dateRow),
  h('div', { class: 'log-fields' },
    creditBox,
    comparisonFor ? compareBox : null,
    legRows,
    rows,
    choiceRows,
    weightMode !== 'cardio' ? h('label', { class: 'gym-check' }, warmup, 'Розминковий підхід') : null,
    feelRow),
  h('div', { class: 'log-actions' },
    save,
    allowAgain
      ? h('button', { class: 'btn log-again', type: 'button', onclick: () => submit(true) }, 'Зберегти й додати ще')
      : null,
    onDelete
    ? h('button', {
      class: 'btn btn-danger btn-big', type: 'button',
      onclick: async () => {
        if (busy) return;
        const ok = await confirmDialog(deleteText, { ok: 'Видалити', danger: true });
        if (!ok) return;
        busy = true;
        try {
          await onDelete();
          handle.close();
        } catch (err) {
          console.error(err);
          toast(/^(Підхід|Запис) уже/.test(err.message) ? err.message : 'Не вдалося видалити. Спробуйте ще раз.');
        } finally {
          busy = false;
        }
      },
    }, 'Видалити підхід')
    : null));

  const heading = h('span', { class: 'log-heading' },
    h('small', null, clientName), h('strong', null, title));
  const handle = sheet(form, { title: heading });
  handle.el.classList.add('set-sheet');
  // Клавіатура може зменшити лише видиму частину сторінки.
  const viewport = window.visualViewport;
  const overlay = handle.el.parentElement;
  if (viewport) {
    const resize = () => {
      overlay.style.top = viewport.offsetTop + 'px';
      overlay.style.height = viewport.height + 'px';
      handle.el.classList.toggle('set-small', viewport.height < 480);
      if (form.contains(document.activeElement) && document.activeElement.matches('.log-input')) {
        document.activeElement.scrollIntoView({ block: 'nearest' });
      }
    };
    resize();
    viewport.addEventListener('resize', resize);
    viewport.addEventListener('scroll', resize);
    handle.closed.then(() => {
      viewport.removeEventListener('resize', resize);
      viewport.removeEventListener('scroll', resize);
    });
  }
  return handle;
}

/**
 * Вибір значення регулювання.
 * opts: { adjustment, current, onChoose(value) → Promise, onClear?() → Promise }
 * positions → кнопки 1..count; options → список варіантів (з кольором, якщо є).
 */
export function openSettingPicker({ adjustment, current, onChoose, onClear = null }) {
  const choose = async (value) => {
    try {
      await onChoose(value);
      handle.close();
    } catch (err) {
      console.error(err);
      toast('Не вдалося зберегти. Спробуйте ще раз.');
    }
  };
  let list;
  if (adjustment.kind === 'options') {
    list = h('div', { class: 'pick-list' }, (adjustment.options || []).map((o) => h('button', {
      class: `btn pick-option${current === o.id ? ' is-active' : ''}`, type: 'button',
      'aria-pressed': current === o.id ? 'true' : 'false', onclick: () => choose(o.id),
    }, o.color ? h('span', { class: 'swatch', style: { background: o.color } }) : null, o.label)));
  } else {
    const count = Number(adjustment.count) || 0;
    list = h('div', { class: 'pick-grid' }, Array.from({ length: count }, (_, i) => i + 1).map((n) => h('button', {
      class: `btn pick-pos${Number(current) === n ? ' is-active' : ''}`, type: 'button',
      'aria-pressed': Number(current) === n ? 'true' : 'false', onclick: () => choose(n),
    }, String(n))));
  }
  const body = h('div', { class: 'stack' },
    adjustment.approx || adjustment.unknown ? h('p', { class: 'approx-note' }, APPROX_TEXT) : null,
    list,
    onClear && current !== undefined && current !== null && current !== ''
      ? h('button', {
        class: 'btn', type: 'button',
        onclick: async () => {
          try { await onClear(); handle.close(); } catch (err) { console.error(err); toast('Не вдалося зберегти. Спробуйте ще раз.'); }
        },
      }, 'Скинути значення')
      : null);
  const handle = sheet(body, { title: adjustment.label });
  return handle;
}
