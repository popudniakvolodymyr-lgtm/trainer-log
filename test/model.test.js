import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  uuid, today, GROUPS, WEIGHT_MODES, validateSet, formatSet, formatDate,
} from '../src/core/model.js';

// --- uuid / today / довідники -------------------------------------------

test('uuid дає різні рядки формату UUID', () => {
  const a = uuid();
  const b = uuid();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});

test('today — локальна дата YYYY-MM-DD', () => {
  assert.equal(today(new Date(2026, 9, 7, 23, 59)), '2026-10-07');
  assert.equal(today(new Date(2026, 0, 1, 0, 1)), '2026-01-01');
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('GROUPS — 10 груп у порядку меню з українськими назвами', () => {
  assert.deepEqual(Object.keys(GROUPS),
    ['chest', 'legs', 'shoulders', 'abs', 'arms', 'back', 'dumbbells', 'barbell', 'bar', 'cardio']);
  assert.deepEqual(Object.values(GROUPS),
    ['Груди', 'Ноги', 'Плечі', 'Прес', 'Руки', 'Спина', 'Гантелі', 'Штанга', 'Турнік', 'Кардіо']);
});

test('WEIGHT_MODES — пʼять типів ваги (W2: «Дві ноги / одна нога»)', () => {
  assert.deepEqual(Object.keys(WEIGHT_MODES).sort(), ['bodyweight', 'cardio', 'legs', 'perHand', 'single']);
  for (const label of Object.values(WEIGHT_MODES)) assert.ok(label.length > 0);
});

// --- validateSet: single --------------------------------------------------

test('single: звичайний підхід, кома в вазі', () => {
  assert.deepEqual(validateSet('single', { reps: '10', weight: '42,5' }),
    { ok: true, set: { reps: 10, weight: 42.5 } });
  assert.deepEqual(validateSet('single', { reps: 8, weight: 40 }),
    { ok: true, set: { reps: 8, weight: 40 } });
  assert.deepEqual(validateSet('single', { reps: ' 12 ', weight: '37.5' }),
    { ok: true, set: { reps: 12, weight: 37.5 } });
});

test('single: порожні поля — помилки українською на кожному полі', () => {
  const r = validateSet('single', { reps: '', weight: '' });
  assert.equal(r.ok, false);
  assert.match(r.errors.reps, /повтор/i);
  assert.match(r.errors.weight, /ваг/i);
});

test('single: 0 повторень, від\'ємна вага, букви, дробові повторення', () => {
  const zero = validateSet('single', { reps: '0', weight: '20' });
  assert.equal(zero.ok, false);
  assert.match(zero.errors.reps, /більше 0/);

  const neg = validateSet('single', { reps: '10', weight: '-5' });
  assert.equal(neg.ok, false);
  assert.match(neg.errors.weight, /від'ємн/);

  const letters = validateSet('single', { reps: 'десять', weight: '20кг' });
  assert.equal(letters.ok, false);
  assert.match(letters.errors.reps, /числ/);
  assert.match(letters.errors.weight, /числ/);

  const frac = validateSet('single', { reps: '7,5', weight: '20' });
  assert.equal(frac.ok, false);
  assert.match(frac.errors.reps, /ціл/);

  const negReps = validateSet('single', { reps: '-3', weight: '20' });
  assert.equal(negReps.ok, false);
  assert.ok(negReps.errors.reps);
});

test('single: помилки мають лише поля з помилкою', () => {
  const r = validateSet('single', { reps: '10', weight: '' });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors), ['weight']);
});

// --- validateSet: perHand -------------------------------------------------

test('perHand: ліва і права різні, кома', () => {
  assert.deepEqual(validateSet('perHand', { reps: '10', left: '20', right: '22,5' }),
    { ok: true, set: { reps: 10, left: 20, right: 22.5 } });
});

test('perHand: обидві руки обов\'язкові, не від\'ємні', () => {
  const r = validateSet('perHand', { reps: '10', left: '', right: '-1' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.left);
  assert.match(r.errors.right, /від'ємн/);
  assert.equal(r.errors.reps, undefined);
  const z = validateSet('perHand', { reps: '0', left: '10', right: '10' });
  assert.equal(z.ok, false);
  assert.ok(z.errors.reps);
});

// --- validateSet: bodyweight ----------------------------------------------

test('bodyweight: додаткова вага необов\'язкова', () => {
  assert.deepEqual(validateSet('bodyweight', { reps: '12', extra: '' }),
    { ok: true, set: { reps: 12, extra: null } });
  assert.deepEqual(validateSet('bodyweight', { reps: '12' }),
    { ok: true, set: { reps: 12, extra: null } });
  assert.deepEqual(validateSet('bodyweight', { reps: '6', extra: '7,5' }),
    { ok: true, set: { reps: 6, extra: 7.5 } });
});

test('bodyweight: помилки повторень і додаткової ваги', () => {
  const r = validateSet('bodyweight', { reps: '', extra: 'abc' });
  assert.equal(r.ok, false);
  assert.ok(r.errors.reps);
  assert.match(r.errors.extra, /числ/);
  const z = validateSet('bodyweight', { reps: '0' });
  assert.equal(z.ok, false);
  assert.ok(z.errors.reps);
});

// --- validateSet: cardio --------------------------------------------------

test('cardio: тривалість обов\'язкова, км і ккал необов\'язкові', () => {
  assert.deepEqual(validateSet('cardio', { minutes: '30', km: '5,2', kcal: '' }),
    { ok: true, set: { minutes: 30, km: 5.2, kcal: null } });
  assert.deepEqual(validateSet('cardio', { minutes: '20' }),
    { ok: true, set: { minutes: 20, km: null, kcal: null } });
  assert.deepEqual(validateSet('cardio', { minutes: '45', km: '', kcal: '310' }),
    { ok: true, set: { minutes: 45, km: null, kcal: 310 } });
});

test('cardio: порожня/нульова тривалість, від\'ємні км, букви в ккал', () => {
  const e = validateSet('cardio', { minutes: '' });
  assert.equal(e.ok, false);
  assert.match(e.errors.minutes, /тривал/i);
  const z = validateSet('cardio', { minutes: '0' });
  assert.equal(z.ok, false);
  assert.match(z.errors.minutes, /більше 0/);
  const r = validateSet('cardio', { minutes: '30', km: '-2', kcal: 'багато' });
  assert.equal(r.ok, false);
  assert.match(r.errors.km, /від'ємн/);
  assert.match(r.errors.kcal, /числ/);
});

test('невідомий тип ваги — помилка, а не виняток', () => {
  const r = validateSet('rocket', { reps: '1' });
  assert.equal(r.ok, false);
});

// --- formatSet --------------------------------------------------------------

test('formatSet для всіх типів', () => {
  assert.equal(formatSet('single', { reps: 10, weight: 40 }), '10 × 40 кг');
  assert.equal(formatSet('single', { reps: 8, weight: 42.5 }), '8 × 42,5 кг');
  assert.equal(formatSet('perHand', { reps: 10, left: 20, right: 22.5 }), '10 × Л 20 / П 22,5 кг');
  assert.equal(formatSet('bodyweight', { reps: 12, extra: null }), '12 повт.');
  assert.equal(formatSet('bodyweight', { reps: 6, extra: 7.5 }), '6 × +7,5 кг');
  assert.equal(formatSet('cardio', { minutes: 30, km: 5, kcal: null }), '30 хв · 5 км');
  assert.equal(formatSet('cardio', { minutes: 20, km: null, kcal: null }), '20 хв');
  assert.equal(formatSet('cardio', { minutes: 45, km: 6.4, kcal: 310 }), '45 хв · 6,4 км · 310 ккал');
});

// --- formatDate -------------------------------------------------------------

test('formatDate: YYYY-MM-DD → ДД.ММ.РРРР', () => {
  assert.equal(formatDate('2026-10-17'), '17.10.2026');
  assert.equal(formatDate('2026-01-05'), '05.01.2026');
});

// --- крок ваги (spec «Правки» П1) ------------------------------------------

import { weightStep } from '../src/core/model.js';

test('weightStep: блок 5 кг, диски 2,5 кг, гантелі/турнік/кардіо без кроку', () => {
  assert.equal(weightStep({ weightMode: 'single', group: 'chest' }), 5);
  assert.equal(weightStep({ weightMode: 'single', group: 'legs' }), 5);
  assert.equal(weightStep({ weightMode: 'perHand', group: 'back' }), 2.5);
  assert.equal(weightStep({ weightMode: 'perHand', group: 'dumbbells' }), null);
  assert.equal(weightStep({ weightMode: 'bodyweight', group: 'bar' }), null);
  assert.equal(weightStep({ weightMode: 'cardio', group: 'cardio' }), null);
  assert.equal(weightStep(null), null);
});

test('validateSet зі step 5: кратне 5 — так, 42,5 — підказка блоку', () => {
  assert.deepEqual(validateSet('single', { reps: '10', weight: '45' }, { step: 5 }),
    { ok: true, set: { reps: 10, weight: 45 } });
  assert.deepEqual(validateSet('single', { reps: '10', weight: '42,5' }, { step: 5 }),
    { ok: false, errors: { weight: 'На блоці вага кроком 5 кг' } });
  assert.equal(validateSet('single', { reps: 10, weight: 0 }, { step: 5 }).ok, true);
});

test('validateSet зі step 2,5: 2,5 / 17,5 — так, 3 — підказка дисків на кожній руці', () => {
  assert.deepEqual(validateSet('perHand', { reps: 8, left: '2,5', right: '17,5' }, { step: 2.5 }),
    { ok: true, set: { reps: 8, left: 2.5, right: 17.5 } });
  assert.deepEqual(validateSet('perHand', { reps: 8, left: '3', right: '21' }, { step: 2.5 }),
    { ok: false, errors: { left: 'На дисках вага кроком 2,5 кг', right: 'На дисках вага кроком 2,5 кг' } });
});

test('validateSet без step (гантелі) — будь-яка вага, як і раніше', () => {
  assert.equal(validateSet('perHand', { reps: 8, left: '3', right: '7,25' }).ok, true);
  assert.equal(validateSet('perHand', { reps: 8, left: '3', right: '7' }, { step: null }).ok, true);
  assert.equal(validateSet('single', { reps: 8, weight: '42,5' }).ok, true);
});

// --- дві ноги / одна нога (spec «Правки, третя черга» W2) --------------------

test('legs: дві ноги — одна загальна вага, leg:null; кома приймається', () => {
  assert.deepEqual(validateSet('legs', { reps: '10', weight: '120' }),
    { ok: true, set: { reps: 10, weight: 120, leg: null } });
  assert.deepEqual(validateSet('legs', { reps: 10, weight: '122,5', leg: '' }, { step: 2.5 }),
    { ok: true, set: { reps: 10, weight: 122.5, leg: null } });
});

test('legs: одна нога — ліва або права, інше — помилка', () => {
  assert.deepEqual(validateSet('legs', { reps: '10', weight: '60', leg: 'left' }),
    { ok: true, set: { reps: 10, weight: 60, leg: 'left' } });
  assert.deepEqual(validateSet('legs', { reps: '8', weight: '55', leg: 'right' }),
    { ok: true, set: { reps: 8, weight: 55, leg: 'right' } });
  const bad = validateSet('legs', { reps: '8', weight: '55', leg: 'middle' });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.leg);
});

test('legs: вага обовʼязкова, крок дисків 2,5 кг', () => {
  const r = validateSet('legs', { reps: '10', weight: '' });
  assert.deepEqual(Object.keys(r.errors), ['weight']);
  assert.deepEqual(validateSet('legs', { reps: '10', weight: '121' }, { step: 2.5 }),
    { ok: false, errors: { weight: 'На дисках вага кроком 2,5 кг' } });
  assert.equal(weightStep({ weightMode: 'legs', group: 'legs' }), 2.5);
});

test('legs: історія — «10 × 120 кг», «10 × 60 кг · ліва нога»; старий Л/П — як був', () => {
  assert.equal(formatSet('legs', { reps: 10, weight: 120, leg: null }), '10 × 120 кг');
  assert.equal(formatSet('legs', { reps: 10, weight: 60, leg: 'left' }), '10 × 60 кг · ліва нога');
  assert.equal(formatSet('legs', { reps: 12, weight: 57.5, leg: 'right' }), '12 × 57,5 кг · права нога');
  // записано до перемикача, коли тренажер був «ліва/права рука»
  assert.equal(formatSet('legs', { reps: 10, left: 20, right: 22.5 }), '10 × Л 20 / П 22,5 кг');
});

// --- п'ята черга: хват і смайлик у підході, вага вправи (spec «Правки, п'ята черга» P1–P4) ----

import { FEELS, exerciseWeightMode, formatSetLine } from '../src/core/model.js';

// Тренажер як у каталозі: «Ручка» (варіанти) і «Висота блока» (позиції) — позиції в підхід не пишуться.
const HANDLE = {
  id: 'handle', label: 'Ручка', kind: 'options',
  options: [{ id: 'v-bar', label: 'V-подібна' }, { id: 'rope', label: 'Канат' }, { id: 'd-handle', label: 'Одинарна D-ручка' }],
};
const CROSS = {
  id: 'eq-crossover', name: 'Кросовер', group: 'chest', weightMode: 'single', step: 5,
  exercises: [
    { id: 'eq-crossover-a', name: 'Зведення рук у кросовері', weightMode: 'perHand' },
    { id: 'eq-crossover-c', name: 'Тяга каната до обличчя', weightMode: 'single' },
    { id: 'eq-crossover-x', name: 'Своя вправа тренера' },
  ],
  adjustments: [{ id: 'height', label: 'Висота блока', kind: 'positions', count: 5, approx: true }, HANDLE],
};
const GRIPS = {
  id: 'grip', label: 'Хват', kind: 'options',
  options: [{ id: 'green', label: 'Верх' }, { id: 'red', label: 'Вигин' }, { id: 'orange', label: 'Низ' }],
};
const ROW = {
  id: 'eq-22', name: 'Горизонтальна тяга', group: 'back', weightMode: 'perHand',
  exercises: [{ id: 'eq-22-a', name: 'Горизонтальна тяга' }],
  adjustments: [{ id: 'seat', label: 'Висота сидіння', kind: 'positions', count: 5 }, GRIPS],
};

test('GROUPS: «Штанга» одразу після «Гантелі» (P3)', () => {
  const keys = Object.keys(GROUPS);
  assert.equal(keys[keys.indexOf('dumbbells') + 1], 'barbell');
  assert.equal(GROUPS.barbell, 'Штанга');
});

test('FEELS — пʼять смайликів від «Дуже легко» до «Дуже важко», значення 1..5', () => {
  assert.deepEqual(FEELS.map((f) => [f.value, f.emoji, f.label]), [
    [1, '🥱', 'Дуже легко'], [2, '🙂', 'Легко'], [3, '😐', 'Нормально'], [4, '😣', 'Важко'], [5, '😤', 'Дуже важко'],
  ]);
});

test('exerciseWeightMode: вправа з власним типом ваги — її, без нього — тренажера', () => {
  assert.equal(exerciseWeightMode(CROSS, 'eq-crossover-a'), 'perHand');
  assert.equal(exerciseWeightMode(CROSS, 'eq-crossover-c'), 'single');
  assert.equal(exerciseWeightMode(CROSS, 'eq-crossover-x'), 'single', 'своя вправа тренера — тип тренажера');
  assert.equal(exerciseWeightMode(CROSS, 'немає-такої'), 'single');
  assert.equal(exerciseWeightMode(ROW, 'eq-22-a'), 'perHand');
  assert.equal(exerciseWeightMode({ ...CROSS, exercises: [{ id: 'q', name: 'q', weightMode: 'rocket' }] }, 'q'), 'single',
    'невідомий тип у вправі — тип тренажера');
});

test('weightStep: явний крок тренажера (штанга 2,5, кросовер 5 і для Л/П)', () => {
  assert.equal(weightStep(CROSS), 5);
  assert.equal(weightStep({ ...CROSS, weightMode: 'perHand' }), 5);
  assert.equal(weightStep({ weightMode: 'single', group: 'barbell', step: 2.5 }), 2.5);
  assert.equal(weightStep({ weightMode: 'single', group: 'barbell' }), 2.5, 'своя штанга тренера — диски');
  assert.equal(weightStep({ weightMode: 'single', group: 'chest' }), 5, 'без кроку — як раніше');
});

test('validateSet: adj (лише варіанти) і feel 1..5 зберігаються разом з підходом', () => {
  const r = validateSet('single', { reps: '10', weight: '40', adj: { handle: 'rope' }, feel: 4 }, { adjustments: CROSS.adjustments });
  assert.deepEqual(r, { ok: true, set: { reps: 10, weight: 40, adj: { handle: 'rope' }, feel: 4 } });
  // feel з кнопки може прийти рядком
  assert.deepEqual(validateSet('cardio', { minutes: '20', feel: '2' }),
    { ok: true, set: { minutes: 20, km: null, kcal: null, feel: 2 } });
});

test('validateSet: без вибору й смайлика — підхід як раніше (полів немає)', () => {
  assert.deepEqual(validateSet('single', { reps: '10', weight: '40', adj: {}, feel: null }),
    { ok: true, set: { reps: 10, weight: 40 } });
  assert.deepEqual(validateSet('single', { reps: '10', weight: '40', adj: { handle: null, grip: '' } }, { adjustments: CROSS.adjustments }),
    { ok: true, set: { reps: 10, weight: 40 } });
});

test('validateSet: сміття в adj і feel не зберігається', () => {
  const r = validateSet('perHand', {
    reps: 8, left: 20, right: 20, feel: 9,
    adj: { handle: 'rope', height: 3, grip: 'green', ghost: 'x', bad: { a: 1 } },
  }, { adjustments: CROSS.adjustments });
  assert.deepEqual(r, { ok: true, set: { reps: 8, left: 20, right: 20, adj: { handle: 'rope' } } },
    'позиції (height), чуже регулювання, невідомий варіант і смайлик поза 1..5 — відкинуто');
  for (const feel of [0, 6, 2.5, 'дуже', -1, true]) {
    assert.equal('feel' in validateSet('single', { reps: 1, weight: 5, feel }).set, false, String(feel));
  }
  assert.equal('adj' in validateSet('single', { reps: 1, weight: 5, adj: 'rope' }).set, false);
  assert.equal('adj' in validateSet('single', { reps: 1, weight: 5, adj: { handle: 'rope' } },
    { adjustments: CROSS.adjustments.filter((a) => a.kind === 'positions') }).set, false);
  // помилка ваги лишається помилкою — вибір її не ховає
  assert.equal(validateSet('single', { reps: 1, weight: '', adj: { handle: 'rope' }, feel: 3 }).ok, false);
});

test('validateSet: без списку регулювань — приймає лише id-рядки', () => {
  assert.deepEqual(validateSet('single', { reps: 5, weight: 10, adj: { handle: 'rope', 'x|y': 'a', grip: 'a/b' } }).set,
    { reps: 5, weight: 10, adj: { handle: 'rope' } });
});

test('formatSetLine: «10 × 40 кг · Канат · 😣»', () => {
  assert.equal(formatSetLine(CROSS, 'eq-crossover-c', { reps: 10, weight: 40, adj: { handle: 'rope' }, feel: 4 }),
    '10 × 40 кг · Канат · 😣');
});

test('formatSetLine: Л/П за типом вправи; хват без смайлика; смайлик без хвату', () => {
  assert.equal(formatSetLine(ROW, 'eq-22-a', { reps: 10, left: 22.5, right: 22.5, adj: { grip: 'orange' } }),
    '10 × Л 22,5 / П 22,5 кг · Низ');
  assert.equal(formatSetLine(CROSS, 'eq-crossover-a', { reps: 12, left: 10, right: 15, feel: 1 }),
    '12 × Л 10 / П 15 кг · 🥱');
});

test('formatSetLine: старий підхід без вибору — як formatSet', () => {
  assert.equal(formatSetLine(ROW, 'eq-22-a', { reps: 10, left: 20, right: 22.5 }), '10 × Л 20 / П 22,5 кг');
  assert.equal(formatSetLine(null, 'x', { reps: 3, weight: 1 }), '3 × 1 кг', 'невідомий тренажер — одна вага');
});

test('formatSetLine: назви в порядку регулювань тренажера; прибране тренером — з назвою, зникле — пропускається', () => {
  const two = { ...ROW, adjustments: [GRIPS, HANDLE] };
  assert.equal(formatSetLine(two, 'eq-22-a', { reps: 5, left: 10, right: 10, adj: { handle: 'v-bar', grip: 'red' }, feel: 3 }),
    '5 × Л 10 / П 10 кг · Вигин · V-подібна · 😐');
  // тренер прибрав регулювання (deleted) — підхід так і зроблено, назва лишається
  const removed = { ...ROW, adjustments: [ROW.adjustments[0], { ...GRIPS, deleted: true }] };
  assert.equal(formatSetLine(removed, 'eq-22-a', { reps: 5, left: 10, right: 10, adj: { grip: 'red' } }),
    '5 × Л 10 / П 10 кг · Вигин');
  // варіанта / регулювання на тренажері вже немає — без сміттєвих id
  const gone = { ...ROW, adjustments: [ROW.adjustments[0], { ...GRIPS, options: GRIPS.options.slice(0, 1) }] };
  assert.equal(formatSetLine(gone, 'eq-22-a', { reps: 5, left: 10, right: 10, adj: { grip: 'red', handle: 'rope' }, feel: 5 }),
    '5 × Л 10 / П 10 кг · 😤');
});

test('formatSet / formatSetLine: старий запис Л/П у тренажері з single показується сумою обох рук', () => {
  const chestPress = { id: 'eq-02', name: 'Жим у тренажері', weightMode: 'single', step: 2.5, exercises: [{ id: 'eq-02-a', name: 'Жим у тренажері' }], adjustments: [] };
  assert.equal(formatSet('single', { reps: 10, left: 20, right: 20 }), '10 × 40 кг');
  assert.equal(formatSet('single', { reps: 5, left: 22.5, right: 25 }), '5 × 47,5 кг');
  assert.equal(formatSetLine(chestPress, 'eq-02-a', { reps: 5, left: 40, right: 40, feel: 3 }), '5 × 80 кг · 😐');
});
