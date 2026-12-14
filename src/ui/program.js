import { h, sheet, toast, confirmDialog } from './dom.js';
import { today, formatNumber } from '../core/model.js';
import { programFor, weekday, planProgress, programOptions, validProgram } from '../core/program.js';

const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const btn = (name, onclick, cls = 'btn') => h('button', { type: 'button', onclick, class: cls }, name);
const href = (clientId, r) => '#/client/' + clientId + '/eq/' + r.equipmentId + '/' + r.exerciseId;
export const prescription = row => row.minutes ? row.minutes + ' хв'
  : row.sets + ' × ' + row.min + (row.max === row.min ? '' : '–' + row.max) + ' повт. · ' + row.rest + ' с відпочинку';

export function plannedToday(meta, clientId, date, exerciseId) {
  return programFor(meta, clientId)[weekday(date)].find(row => row.exerciseId === exerciseId);
}

function schedule(rows, clientId, sessions, options, date, controls, go) {
  const { items, completed, next } = planProgress(rows, sessions, date);
  const list = h('div', { class: 'plan-list' });
  if (date && items.length) list.append(h('div', { class: 'goal-line' },
    h('strong', null, 'Виконано ' + completed + ' з ' + items.length),
    h('small', null, next ? 'Залишилось вправ · ' + (items.length - completed) : 'План виконано ✓')));
  items.forEach((r, i) => {
    const item = options.find(o => o.exerciseId === r.exerciseId && o.equipmentId === r.equipmentId);
    const content = h('div', { class: 'plan-item' + (date && next === r ? ' plan-next' : '') },
      h('span', { class: 'plan-index' }, date && !r.remaining ? '✓' : i + 1),
      h('div', null, h('strong', null, item?.name || 'Вправа недоступна'),
        h('small', null, prescription(r)),
        date ? h('small', null, (next === r ? 'Наступна · ' : '') + formatNumber(r.done) + ' / '
          + (r.minutes || r.sets) + (r.minutes ? ' хв' : ' підх.')
          + (r.remaining ? ' · ще ' + formatNumber(r.remaining) + (r.minutes ? ' хв' : ' підх.') : '')) : null));
    list.append(item ? h('a', { href: href(clientId, r), onclick: go }, content) : content);
    if (controls) list.append(controls(i));
  });
  return list;
}

export function dailyPlan(ctx, common) {
  const { clientId, sessions, todayStr, equipment, onLeave } = common;
  const rows = programFor(ctx.meta, clientId)[weekday(todayStr)];
  if (!rows.length) return null;
  return h('section', { class: 'card' }, h('h2', null, 'Програма на сьогодні'),
    schedule(rows, clientId, sessions, programOptions(equipment), todayStr, null, onLeave));
}

export function programButton(ctx, client, sessions, equipment) {
  return btn('Програма', () => {
    const trainer = ctx.meta.role === 'trainer';
    const date = today(), current = weekday(date);
    let day = current, busy = false;
    const options = programOptions(equipment);
    const root = h('div', { class: 'stack plan-week' });
    const panel = sheet(root, { title: 'Програма · ' + client.name });
    const rows = () => programFor(ctx.meta, client.id)[day];
    const go = e => {
      e.preventDefault();
      const url = e.currentTarget.getAttribute('href');
      panel.close();
      ctx.navigate(url);
    };
    async function save(next) {
      if (busy) return;
      busy = true;
      const index = day;
      try {
        const profile = await ctx.store.updateGym(client.id, old => {
          if (old.updatedAt !== ctx.meta.programs?.[client.id]?.updatedAt) throw new Error('stale');
          const days = programFor(ctx.meta, client.id).slice();
          days[index] = next;
          if (!validProgram({ updatedAt: 1, days }, Boolean)) throw new Error('invalid');
          return { days };
        }, 'programs');
        ctx.meta.programs = { ...ctx.meta.programs, [client.id]: profile };
        draw();
        toast('Програму збережено');
        await ctx.rerender();
      } catch (err) {
        toast(err.message === 'stale' ? 'Відкрийте картку повторно. Програму вже змінено.' : 'Не вдалося зберегти програму');
      } finally { busy = false; }
    }
    function edit(i) {
      const old = rows()[i];
      const choices = options.filter(o => !rows().some((r, j) => j !== i && r.exerciseId === o.exerciseId));
      const select = h('select', { class: 'input', required: true, name: 'exercise' },
        h('option', { value: '' }, 'Виберіть вправу'), choices.map(o => h('option', { value: o.exerciseId }, o.name)));
      select.value = old?.exerciseId || '';
      const fields = {};
      const field = (name, label, fallback, max, min = 1) => {
        const input = h('input', { type: 'number', inputmode: 'numeric', class: 'input', name,
          required: true, min, max, value: old?.[name] ?? fallback });
        fields[name] = input;
        return h('label', { class: 'goal-field' }, label, input);
      };
      const strength = h('div', { class: 'plan-fields' },
        field('sets', 'Підходи', 3, 100), field('rest', 'Відпочинок, с', 90, 3600, 5),
        field('min', 'Повторів від', 8, 10000), field('max', 'Повторів до', 12, 10000));
      const minutes = field('minutes', 'Тривалість, хв', 15, 1440);
      const selected = () => choices.find(o => o.exerciseId === select.value);
      const adapt = () => {
        const cardio = !!selected()?.cardio;
        strength.hidden = cardio;
        minutes.hidden = !cardio;
        for (const [key, input] of Object.entries(fields)) input.disabled = (key === 'minutes') !== cardio;
      };
      select.onchange = adapt;
      adapt();
      const error = h('div', { class: 'field-error', role: 'alert' });
      root.replaceChildren(h('form', { class: 'form', onsubmit: e => {
        e.preventDefault();
        const chosen = selected();
        if (!chosen) return;
        const row = { equipmentId: chosen.equipmentId, exerciseId: chosen.exerciseId };
        for (const [k, input] of Object.entries(fields)) if (!input.disabled) row[k] = Number(input.value);
        if (row.min > row.max) { error.textContent = 'Верхня межа має бути не меншою за нижню.'; return; }
        const next = rows().slice();
        next[i] = row;
        save(next);
      } }, h('label', { class: 'goal-field' }, names[day] + ' · Вправа', select), strength, minutes, error,
      h('button', { type: 'submit', class: 'btn btn-primary' }, 'Зберегти вправу'),
      btn('Назад до програми', draw),
      old ? btn('Вилучити з програми', async () => {
        if (await confirmDialog('Вилучити вправу з цього дня? Записи збережуться.', { ok: 'Вилучити' })) {
          await save(rows().filter((_, j) => j !== i));
        }
      }, 'btn btn-danger') : null));
      panel.el.scrollTop = 0;
    }
    function controls(i) {
      const move = j => {
        const next = rows().slice();
        [next[i], next[j]] = [next[j], next[i]];
        save(next);
      };
      return h('div', { class: 'plan-controls' },
        i > 0 ? btn('↑ Вище', () => move(i - 1)) : null,
        i < rows().length - 1 ? btn('↓ Нижче', () => move(i + 1)) : null,
        btn('Змінити', () => edit(i)));
    }
    function draw() {
      root.replaceChildren(h('div', { class: 'plan-days' }, names.map((name, i) =>
        h('button', { type: 'button', 'aria-pressed': String(day === i), class: programFor(ctx.meta, client.id)[i].length ? 'planned' : '',
          onclick: () => { if (!busy) { day = i; draw(); } } }, name))),
      h('h2', null, day === current ? 'Сьогодні' : ['Понеділок','Вівторок','Середа','Четвер','П’ятниця','Субота','Неділя'][day]),
      rows().length ? schedule(rows(), client.id, sessions, options, day === current ? date : null, trainer ? controls : null, go)
        : h('p', { class: 'muted' }, 'На цей день вправ немає. Можна тренуватись у вільному режимі.'));
      if (trainer) root.append(btn('+ Додати вправу', () => edit(rows().length), 'btn btn-primary'),
        h('small', { class: 'muted' }, 'День повторюється щотижня. Надішліть клієнту файл після змін.'));
      root.append(h('small', { class: 'muted' }, 'Зараховуємо всі записані робочі підходи. Діапазон повторів — орієнтир.'));
    }
    draw();
  }, 'btn program-open');
}
