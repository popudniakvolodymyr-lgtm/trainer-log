import { glyph, homeHeader } from './home.js';
import { h, sheet, confirmDialog, toast } from './dom.js';
import { programButton } from './program.js';
import { uuid, formatDate, formatNumber, today } from '../core/model.js';
import { activity, goalProgress, weightModeForGoal } from '../core/goals.js';

const action = (text, onclick, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick }, text);
const types = { weight: 'Вага на задану кількість повторень', pullups: 'Підтягування без додаткової ваги', visits: 'Тренування за місяць' };
const unit = mode => mode === 'perHand' ? 'кг на руку' : mode === 'legs' ? 'кг на дві ноги' : 'кг';
const field = (name, input) => h('label', { class: 'goal-field' }, name, input);

function strengthOptions(equipment) {
  return equipment.flatMap(eq => eq.hidden || eq.deleted ? [] : eq.exercises.flatMap(ex => {
    const mode = weightModeForGoal(eq, ex.id);
    if (ex.deleted || !mode) return [];
    return [{ id: ex.id, eq: eq.id, mode, name: eq.name === ex.name ? ex.name : eq.name + ' · ' + ex.name }];
  })).sort((a, b) => a.name.localeCompare(b.name, 'uk'));
}

export function clientHeading(ctx, client, sessions, equipment, exchange = null) {
  const trainer = ctx.meta.role === 'trainer';
  let profile = ctx.meta.goals?.[client.id];
  const items = () => profile?.items || [];
  const caption = () => items().length ? 'Цілі · ' + items().length : 'Цілі';
  const button = action(caption(), open, 'goals-open');

  function open() {
    const options = strengthOptions(equipment);
    const root = h('div', { class: 'stack goals' });
    const panel = sheet(root, { title: 'Цілі · ' + client.name });
    let busy = false;

    async function save(next) {
      if (busy) return;
      busy = true;
      try {
        profile = await ctx.store.updateGym(client.id, old => {
          if (old.updatedAt !== profile?.updatedAt) throw new Error('stale');
          return { items: next };
        }, 'goals');
        button.replaceChildren(...(exchange ? [glyph('goals', 17)] : []), caption());
        show();
        toast('Цілі збережено');
      } catch (err) {
        toast(err.message === 'stale' ? 'Цілі змінилися. Відкрийте картку повторно.' : 'Не вдалося зберегти цілі');
      } finally { busy = false; }
    }

    function edit(goal) {
      const kind = h('select', { class: 'input', name: 'kind' },
        Object.entries(types).map(([id, label]) => h('option', { value: id }, label)));
      kind.value = goal?.type || 'weight';
      const exercise = h('select', { class: 'input', name: 'exercise' },
        h('option', { value: '' }, 'Виберіть вправу'),
        options.map(item => h('option', { value: item.id }, item.name)));
      exercise.value = goal?.exerciseId || '';
      const target = h('input', { class: 'input', name: 'target', inputmode: 'decimal', required: true,
        value: goal ? formatNumber(goal.target) : '' });
      const reps = h('input', { class: 'input', name: 'reps', inputmode: 'numeric', type: 'number',
        min: 1, max: 10000, step: 1, value: goal?.reps || 8 });
      const pick = field('Вправа', exercise);
      const minReps = field('Мінімум повторень за підхід', reps);
      const label = h('span');
      const error = h('div', { class: 'field-error', role: 'alert' });
      const selected = () => options.find(item => item.id === exercise.value);
      function adapt() {
        const weight = kind.value === 'weight';
        pick.hidden = minReps.hidden = !weight;
        exercise.required = reps.required = weight;
        reps.disabled = exercise.disabled = !weight;
        label.textContent = weight ? 'Цільова вага, ' + unit(selected()?.mode)
          : kind.value === 'visits' ? 'Днів тренувань за календарний місяць' : 'Підтягувань за підхід';
        target.inputMode = weight ? 'decimal' : 'numeric';
        error.textContent = '';
      }
      kind.onchange = () => { target.value = ''; adapt(); };
      exercise.onchange = adapt;
      adapt();
      root.replaceChildren(h('form', { class: 'form', onsubmit: e => {
        e.preventDefault();
        const value = target.value.trim().replace(',', '.');
        const n = Number(value);
        const weight = kind.value === 'weight';
        const max = kind.value === 'visits' ? 31 : 10000;
        if (!/^\d+(?:[.]\d{1,2})?$/.test(value) || n <= 0 || n > max || (!weight && !Number.isInteger(n))) {
          error.textContent = weight ? 'Введіть додатну вагу до 10 000 кг, до двох знаків після коми.'
            : 'Введіть ціле число від 1 до ' + max;
          return;
        }
        const next = { type: kind.value, id: goal?.id || uuid(), target: n };
        if (weight) {
          const item = selected();
          if (!item) { error.textContent = 'Виберіть вправу'; return; }
          Object.assign(next, { exerciseId: item.id, equipmentId: item.eq, reps: Number(reps.value) });
        }
        save(goal ? items().map(g => g.id === goal.id ? next : g) : [...items(), next]);
      } },
      field('Тип цілі', kind), pick, field(label, target), minReps, error,
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Зберегти ціль'),
      action('Назад до цілей', show),
      goal ? action('Видалити ціль', async () => {
        if (await confirmDialog('Видалити цю ціль? Записи тренувань залишаться.', { ok: 'Видалити', danger: true })) {
          await save(items().filter(item => item.id !== goal.id));
        }
      }, 'btn-danger') : null));
      panel.el.scrollTop = 0;
    }

    function card(g) {
      const result = goalProgress(g, sessions, equipment, today());
      const eq = equipment.find(e => e.id === g.equipmentId);
      const ex = eq?.exercises.find(x => x.id === g.exerciseId);
      const name = g.type === 'weight' ? ex?.name || 'Вправа поза каталогом' : types[g.type];
      const suffix = g.type === 'weight' ? unit(weightModeForGoal(eq, g.exerciseId)) + ' × ' + g.reps + '+'
        : g.type === 'visits' ? 'днів' : 'повт.';
      const value = result.hasData ? formatNumber(result.value) : '—';
      const detail = g.type === 'visits' ? 'Поточний місяць'
        : result.date ? 'Результат за ' + formatDate(result.date) : 'Ще немає відповідного підходу';
      return h('section', { class: 'goal-card' },
        h('h2', null, name),
        h('div', { class: 'goal-line' },
          h('span', null, value + ' / ' + formatNumber(g.target) + ' ' + suffix),
          h('strong', null, (result.done ? '✓ ' : '') + formatNumber(result.percent) + '%')),
        h('progress', { max: 100, value: result.percent, 'aria-label': name }),
        h('div', { class: 'goal-line' }, h('small', { class: 'muted' }, detail),
          trainer ? action('Змінити', () => edit(g), 'goal-edit') : null));
    }

    function show() {
      root.replaceChildren(...items().map(card));
      if (!items().length) root.append(h('p', { class: 'muted' }, trainer
        ? 'Додайте ціль для клієнта. Прогрес оновлюватиметься за записами тренувань.'
        : 'Цілей ще немає. Вони з’являться після імпорту файлу від тренера з цілями.'));
      if (trainer) root.append(action('+ Додати ціль', () => edit(), 'btn-primary'),
        h('small', { class: 'muted' }, 'Щоб передати зміни, надішліть клієнту оновлений файл.'));
      if (items().length) root.append(h('details', null, h('summary', null, 'Як рахуємо прогрес'),
        h('p', null, 'Один день із записами — одне відвідування. Для силових цілей беремо найкращий підхід останнього дня, коли виконано умови. Розминку пропускаємо. Для двох рук беремо меншу вагу, для ніг — лише підходи на дві ноги.')));
      panel.el.scrollTop = 0;
    }
    show();
  }
  const program = programButton(ctx, client, sessions, equipment);
  if (exchange) {
    const { count } = activity(sessions, today());
    const word = [1, 2, 3, 4].includes(count % 10) && (count < 11 || count > 14) ? 'тренування' : 'тренувань';
    const toggle = h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': exchange.id,
      onclick: () => {
        exchange.hidden = !exchange.hidden;
        exchange.dispatchEvent(new Event('refresh'));
        toggle.setAttribute('aria-expanded', String(!exchange.hidden));
      } }, glyph('exchange', 17), 'Обмін');
    program.prepend(glyph('program', 17));
    button.prepend(glyph('goals', 17));
    return homeHeader(client.name, count + ' ' + word + ' цього місяця',
      h('div', { class: 'hero-actions' }, program, button, toggle));
  }
  return h('div', { class: 'client-heading' }, h('h1', null, client.name), program, button);
}
