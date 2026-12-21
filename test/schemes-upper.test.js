import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedEquipment, HANDLES, HANDLE_ADJUSTMENT } from '../src/core/catalog.js';
import { SCHEMES as UPPER } from '../src/schemes/upper.js';
import { schemeFor } from '../src/schemes/registry.js';
import { schemeSvg, schemeMarkers, pickerArt, equipmentIcon } from '../src/schemes/index.js';
import * as leverPulldownModule from '../src/schemes/lever-pulldown.js';
import { renameOption } from '../src/schemes/equipment-edit.js';
import { createHash } from 'node:crypto';

// Очікування — з interfaces.md («T05 — каталог правок», «T08 — каркас схем») і spec.md
// «Правки, друга черга» Q2–Q4, не з коду під тестом.
const MACHINE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'abs'];
const UPPER_IDS = [
  'plate-chest-press', 'lateral-raise', 'plate-shoulder-press', 'ab-station', 'assisted-dip',
  'cable-curl', 'assisted-pullup', 'triceps-press', 'lever-pulldown', 'lever-row', 'cable-pull',
  'lat-pulldown',
];
const DUMBBELL_IDS = [
  'db-curl', 'db-bench-curl', 'db-hammer', 'db-lateral', 'db-front', 'db-front-fly', 'db-press', 'db-fly',
  'db-seated-press', 'db-row', 'db-overhead', 'db-lunge', 'db-squat',
];

const seed = seedEquipment();
const byId = Object.fromEntries(seed.map((e) => [e.id, e]));
const visibleMachines = seed.filter((e) => MACHINE_GROUPS.includes(e.group) && !e.hidden && !e.retired);
const active = (eq) => eq.adjustments.filter((a) => !a.deleted);
const exercises = (eq) => eq.exercises.filter((x) => !x.deleted);
const upperById = Object.fromEntries(UPPER.map((m) => [m.id, m]));
const adj = (eqId, adjId) => byId[eqId].adjustments.find((a) => a.id === adjId);

/** Перевірка, що теги збалансовані (SVG можна вставити в DOM без розриву розмітки). */
function balanced(svg) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g;
  let m;
  while ((m = re.exec(svg))) {
    const [, close, name, , self] = m;
    if (self) continue;
    if (close) {
      if (stack.pop() !== name) return false;
    } else stack.push(name);
  }
  return stack.length === 0;
}
const viewBox = (svg) => {
  const m = /^<svg[^>]*viewBox="([^"]+)"/.exec(svg);
  return m ? m[1].trim().split(/[\s,]+/).map(Number) : null;
};
const ariaLabel = (svg) => (/^<svg[^>]*aria-label="([^"]*)"/.exec(svg) || [])[1] || '';
const ids = (svg) => [...svg.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]);
/** Елемент вибору data-pick="v" вибраний (class … is-on). */
const pickOn = (svg, v) => new RegExp(`data-pick="${v}"[^>]*class="[^"]*is-on`).test(svg);

test('машини верху тіла — новий контракт (art + MARKERS), гантелі — як були (draw)', () => {
  for (const sid of UPPER_IDS) {
    assert.ok(upperById[sid], `немає схеми ${sid}`);
    assert.equal(typeof upperById[sid].art, 'function', `${sid}: немає art`);
    assert.ok(upperById[sid].MARKERS, `${sid}: немає MARKERS`);
  }
  for (const sid of DUMBBELL_IDS) {
    assert.ok(upperById[sid], `немає схеми ${sid}`);
    assert.equal(typeof upperById[sid].draw, 'function', sid);
  }
  for (const eqId of ['eq-03', 'eq-26', 'eq-22', 'eq-21']) {
    assert.equal(typeof schemeFor(byId[eqId]).art, 'function', `${eqId}: у реєстрі старий модуль`);
  }
});

test('кожен видимий тренажер груди/спина/плечі/руки/прес має схему в реєстрі', () => {
  assert.ok(visibleMachines.length >= 13, `видимих тренажерів ${visibleMachines.length}`);
  for (const eq of visibleMachines) {
    const sc = schemeFor(eq);
    assert.ok(sc, `${eq.id} (${eq.name}): немає схеми`);
    assert.equal(sc.id, eq.schemeId, eq.id);
  }
  assert.equal(schemeFor(byId['eq-22']), upperById['lever-row']);
  assert.equal(schemeFor(byId['eq-02']), upperById['plate-chest-press']);
});

test('art: SVG 360 у ширину з viewBox від 0 0, без тексту, бейджів, шкал і пунктирних рамок; з людиною', () => {
  for (const eq of visibleMachines) {
    const sc = schemeFor(eq);
    for (const ex of exercises(eq)) {
      const svg = sc.art({ exerciseId: ex.id, mini: false });
      const where = `${eq.id}/${ex.id}`;
      assert.match(svg, /^<svg[\s>]/, where);
      assert.match(svg, /<\/svg>$/, where);
      assert.ok(balanced(svg), `${where}: незбалансовані теги`);
      const vb = viewBox(svg);
      assert.ok(vb, `${where}: немає viewBox`);
      assert.deepEqual(vb.slice(0, 3), [0, 0, 360], where);
      assert.ok(vb[3] > 150 && vb[3] < 480, `${where}: висота ${vb[3]}`);
      assert.ok(!/<text[\s>]/.test(svg), `${where}: текст на малюнку`);
      assert.ok(!/data-badge|data-pos=|data-adj=|stroke-dasharray/.test(svg), `${where}: бейджі, шкали чи рамки`);
      assert.ok(svg.includes('sc-person'), `${where}: немає людини`);
      for (const id of ids(svg)) assert.ok(id.startsWith(`${sc.id}-`) && !id.endsWith('-mini'), `${where}: id «${id}»`);
    }
  }
});

test('art({mini:true}): силует без людини, валідний SVG, id з суфіксом -mini; значок меню бере його', () => {
  for (const eq of visibleMachines) {
    const sc = schemeFor(eq);
    const ex = exercises(eq)[0];
    const full = sc.art({ exerciseId: ex.id, mini: false });
    const mini = sc.art({ exerciseId: ex.id, mini: true });
    assert.match(mini, /^<svg[\s>][\s\S]*<\/svg>$/, eq.id);
    assert.ok(balanced(mini), `${eq.id}: незбалансовані теги значка`);
    assert.deepEqual(viewBox(mini).slice(0, 2), [0, 0], eq.id);
    assert.ok(!mini.includes('sc-person'), `${eq.id}: людина у значку`);
    assert.ok(!/<text[\s>]/.test(mini), eq.id);
    assert.notEqual(mini, full, eq.id);
    for (const id of ids(mini)) assert.ok(id.startsWith(`${sc.id}-`) && id.endsWith('-mini'), `${eq.id}: id «${id}»`);
    assert.equal(equipmentIcon(eq), mini, `${eq.id}: значок у меню — не силует схеми`);
  }
});

test('MARKERS: мітка на кожне регулювання каталогу, у межах малюнка; без регулювань — без міток', () => {
  for (const eq of visibleMachines) {
    const sc = schemeFor(eq);
    for (const ex of exercises(eq)) {
      const markers = schemeMarkers(sc, ex.id);
      const [, , w, h] = viewBox(sc.art({ exerciseId: ex.id, mini: false }));
      for (const a of active(eq)) {
        const p = markers[a.id];
        assert.ok(p, `${eq.id}/${ex.id}: немає мітки ${a.id}`);
        assert.ok(p.x > 0 && p.x < w && p.y > 0 && p.y < h, `${eq.id}: мітка ${a.id} поза малюнком (${p.x}, ${p.y})`);
      }
      const svg = schemeSvg(sc, eq, ex.id, {});
      for (const a of active(eq)) assert.ok(svg.includes(`data-marker="${a.id}"`), `${eq.id}: мітку ${a.id} не намальовано`);
      if (!active(eq).length) assert.ok(!svg.includes('data-marker='), `${eq.id}: зайва мітка`);
    }
  }
});

test('PICKERS: наочність у вікні вибору для кожного регулювання, кожне значення — кнопка data-pick', () => {
  for (const eq of visibleMachines) {
    const sc = schemeFor(eq);
    for (const a of active(eq)) {
      const values = a.kind === 'positions'
        ? Array.from({ length: a.count }, (_, i) => String(i + 1))
        : a.options.map((o) => o.id);
      const empty = pickerArt(sc, a, undefined);
      assert.match(empty, /^<svg[\s>][\s\S]*<\/svg>$/, `${eq.id}: немає PICKER для ${a.id}`);
      assert.ok(balanced(empty), `${eq.id}/${a.id}`);
      for (const v of values) assert.ok(empty.includes(`data-pick="${v}"`), `${eq.id}/${a.id}: немає вибору ${v}`);
      assert.ok(!values.some((v) => pickOn(empty, v)), `${eq.id}/${a.id}: без значення нічого не підсвічено`);
      const last = a.kind === 'positions' ? a.count : a.options.at(-1).id;
      const on = pickerArt(sc, a, last);
      assert.ok(pickOn(on, last), `${eq.id}/${a.id}: вибране ${last} не підсвічено`);
      assert.ok(!values.filter((v) => v !== String(last)).some((v) => pickOn(on, v)), `${eq.id}/${a.id}: підсвічено зайве`);
    }
  }
});

test('позиції сидіння/валика у вікні вибору пояснені: 1 — найнижче … 5 — найвище', () => {
  for (const [eqId, adjId] of [['eq-02', 'seat'], ['eq-12', 'seat'], ['eq-03', 'seat'], ['eq-21', 'roller'], ['eq-25', 'roller']]) {
    const svg = pickerArt(schemeFor(byId[eqId]), adj(eqId, adjId), 2);
    assert.ok(svg.includes('найнижче') && svg.includes('найвище'), `${eqId}/${adjId}`);
  }
  const hp = pickerArt(schemeFor(byId['eq-03']), adj('eq-03', 'handles-pos'), 1);
  assert.ok(hp.includes('ближче до грудей') && hp.includes('найширше розведені'));
});

test('№22 — хват: три кольорові зони на ручці (зелена, червона, помаранчева), назви з каталогу', () => {
  const grip = adj('eq-22', 'grip');
  const svg = pickerArt(schemeFor(byId['eq-22']), grip, 'red');
  for (const color of ['#2e9d4f', '#d63b3b', '#f08a1c']) assert.ok(svg.includes(color), color);
  for (const label of ['Верх', 'Вигин', 'Низ']) assert.ok(svg.includes(label), label);
  assert.ok(pickOn(svg, 'red') && !pickOn(svg, 'green') && !pickOn(svg, 'orange'));
});

test('ручки блоків (№25, №26): 5 малюнків ручок у вікні вибору, вибрана підсвічена', () => {
  for (const eqId of ['eq-25', 'eq-26']) {
    const handle = adj(eqId, 'handle');
    const svg = pickerArt(schemeFor(byId[eqId]), handle, 'rope');
    for (const hd of HANDLES) assert.ok(svg.includes(`data-handle="${hd.id}"`), `${eqId}: немає малюнка ${hd.id}`);
    assert.ok(pickOn(svg, 'rope') && !pickOn(svg, 'v-bar'), eqId);
  }
});

test('позиції ручок (№14, №21): обидві у вікні вибору; перейменована — нова назва, текст екранується', () => {
  for (const eqId of ['eq-14', 'eq-21']) {
    const eq = renameOption(byId[eqId], 'grip-pos', 'pos-1', 'Широко <зовні>');
    const a = eq.adjustments.find((x) => x.id === 'grip-pos');
    const svg = pickerArt(schemeFor(eq), a, 'pos-1');
    assert.ok(svg.includes('Широко &lt;зовні&gt;'), eqId);
    assert.ok(!svg.includes('<зовні>'), eqId);
    assert.ok(pickOn(svg, 'pos-1') && !pickOn(svg, 'pos-2'), eqId);
  }
});

test('«Прес»: дві вправи — два різні малюнки (ротація і скручування)', () => {
  const sc = schemeFor(byId['eq-15']);
  const rot = sc.art({ exerciseId: 'eq-15-a', mini: false });
  const crunch = sc.art({ exerciseId: 'eq-15-b', mini: false });
  assert.notEqual(rot, crunch);
  assert.match(ariaLabel(rot), /Ротація/);
  assert.match(ariaLabel(crunch), /Скручування/);
});

test('«Метелик»: зведення і відведення рук назад — різні пози, ті самі мітки', () => {
  const sc = schemeFor(byId['eq-03']);
  assert.notEqual(sc.art({ exerciseId: 'eq-03-a' }), sc.art({ exerciseId: 'eq-03-b' }));
  for (const ex of ['eq-03-a', 'eq-03-b']) {
    assert.deepEqual(Object.keys(schemeMarkers(sc, ex)).sort(), ['handles-pos', 'seat']);
  }
});

test('lever-pulldown.js — та сама схема, що в upper.js', () => {
  const sc = schemeFor(byId['eq-21']);
  assert.equal(sc.id, 'lever-pulldown');
  assert.equal(leverPulldownModule.id, 'lever-pulldown');
  assert.equal(leverPulldownModule.art, sc.art);
  assert.match(ariaLabel(sc.art({ exerciseId: 'eq-21-a' })), /вертикальн/i);
  assert.match(ariaLabel(schemeFor(byId['eq-22']).art({ exerciseId: 'eq-22-a' })), /горизонтальн/i);
});

test('гантелі: різні схеми, у підписі — назва вправи з каталогу, без регулювань і бейджів', () => {
  const dbs = seed.filter((e) => e.group === 'dumbbells');
  assert.deepEqual(dbs.map(e => e.schemeId), DUMBBELL_IDS);
  const svgs = new Set();
  for (const eq of dbs) {
    const svg = schemeFor(eq).draw({}, eq.adjustments);
    assert.ok(balanced(svg), eq.id);
    assert.ok(ariaLabel(svg).includes(eq.name), `${eq.id}: «${ariaLabel(svg)}» без «${eq.name}»`);
    assert.ok(!svg.includes('data-adj=') && !svg.includes('data-badge'), eq.id);
    svgs.add(svg);
  }
  assert.equal(svgs.size, DUMBBELL_IDS.length, 'усі малюнки різні');
});

test('усі схеми тренажерів різні (жодна не підмінена іншою)', () => {
  const drawn = visibleMachines.map((eq) => schemeFor(eq).art({ exerciseId: exercises(eq)[0].id, mini: false }));
  assert.equal(new Set(drawn).size, visibleMachines.length);
  const minis = visibleMachines.map((eq) => schemeFor(eq).art({ exerciseId: exercises(eq)[0].id, mini: true }));
  assert.ok(new Set(minis).size >= visibleMachines.length - 1, 'гравітрон може мати один силует на двох');
});

// --- третя черга (таск 14): ручки-Г (№14, №21) і турнік — spec «Правки, третя черга» W4, W6 ---

test('ручка-Г (№14, №21): у вікні вибору дві зони — «Прямий» (долоні вперед) і «Під 90°» (долоні одна до одної)', () => {
  for (const eqId of ['eq-14', 'eq-21']) {
    const a = adj(eqId, 'grip-pos');
    const sc = schemeFor(byId[eqId]);
    for (const v of [undefined, 'pos-1', 'pos-2']) {
      const svg = pickerArt(sc, a, v);
      assert.ok(balanced(svg), `${eqId}/${v}`);
      assert.ok(svg.includes('Прямий') && svg.includes('Під 90°'), `${eqId}: назви варіантів з каталогу`);
      assert.ok(svg.includes('долоні вперед') && svg.includes('долоні одна до одної'), `${eqId}: як тримати`);
      assert.ok(svg.includes('data-grip-zone="pos-1"') && svg.includes('data-grip-zone="pos-2"'), `${eqId}: дві зони на ручці`);
    }
    const on = pickerArt(sc, a, 'pos-2');
    assert.ok(pickOn(on, 'pos-2') && !pickOn(on, 'pos-1'), eqId);
  }
});

// --- четверта черга (таск 16): ручка-L на №14 — gym/my-photos/ruchka-g-pravka-4.png ---

/** Точки шляху зони хвату data-grip-zone="v" (перший <path d> у групі). */
function zonePoints(svg, v) {
  const m = new RegExp(`data-grip-zone="${v}"[^>]*>(?:(?!</g>).)*?<path[^>]*\\sd="([^"]+)"`, 's').exec(svg);
  assert.ok(m, `немає шляху зони ${v}`);
  const nums = m[1].match(/-?\d+(?:\.\d+)?/g).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return pts;
}

test('ручка-L (№14): важіль на всю ширину вгорі, «Під 90°» — вертикальна зліва, «Прямий» — горизонтальна внизу', () => {
  const a = adj('eq-14', 'grip-pos');
  const sc = schemeFor(byId['eq-14']);
  for (const v of [undefined, 'pos-1', 'pos-2']) {
    const svg = pickerArt(sc, a, v);
    const [, , w] = viewBox(svg);
    const lever = /<rect[^>]*data-part="lever"[^>]*>/.exec(svg);
    assert.ok(lever, 'важіль позначено');
    const lx = Number(/\sx="([^"]+)"/.exec(lever[0])[1]);
    const lw = Number(/\swidth="([^"]+)"/.exec(lever[0])[1]);
    assert.ok(lx <= w * 0.1 && lx + lw >= w * 0.85, `важіль на всю ширину: x=${lx}, w=${lw}`);
    const vert = zonePoints(svg, 'pos-2');
    const hor = zonePoints(svg, 'pos-1');
    assert.ok(vert.every((p) => p[0] === vert[0][0]) && vert[0][1] !== vert[1][1], '«Під 90°» — вертикальна');
    assert.ok(hor.every((p) => p[1] === hor[0][1]) && hor[0][0] !== hor[1][0], '«Прямий» — горизонтальна');
    const vx = vert[0][0];
    assert.ok(vx < w * 0.25, 'вертикальна частина — під лівим кінцем важеля');
    assert.ok(hor[0][1] > Math.max(...vert.map((p) => p[1])), '«Прямий» нижче вертикальної частини (L, не Г)');
    assert.ok(Math.min(...hor.map((p) => p[0])) > vx, 'горизонтальна йде від кута вправо');
  }
  const on = pickerArt(sc, a, 'pos-1');
  assert.ok(pickOn(on, 'pos-1') && !pickOn(on, 'pos-2'));
});

test('ручка-Г вертикальної тяги (№21): вікно вибору не змінилося', () => {
  const a = adj('eq-21', 'grip-pos');
  const sc = schemeFor(byId['eq-21']);
  const expected = {
    none: '90ba07bf1eafc90548a64179f2337a83d75aad27ac7d1191026fcc74afcbc9b6',
    'pos-1': '10f68dc636097c9912422337669a739f6bf6fec716cc73a595ec2a634325e3ab',
    'pos-2': '8c2534b4230f3c2d599ea029f33f3b90f4698999aa11be9220ee677fd070f57b',
  };
  for (const [k, hash] of Object.entries(expected)) {
    const svg = pickerArt(sc, a, k === 'none' ? undefined : k);
    assert.equal(createHash('sha256').update(svg).digest('hex'), hash, k);
  }
});

test('«Турнік» (eq-bar): схема pullup-bar — людина на перекладині, мітка хвату, значок без людини', () => {
  const eq = byId['eq-bar'];
  const sc = schemeFor(eq);
  assert.ok(sc, 'немає схеми турніка');
  assert.equal(sc.id, 'pullup-bar');
  assert.ok(upperById['pullup-bar'], 'pullup-bar — у SCHEMES upper.js');
  const ex = exercises(eq)[0];
  const svg = sc.art({ exerciseId: ex.id, mini: false });
  assert.ok(balanced(svg));
  assert.deepEqual(viewBox(svg).slice(0, 3), [0, 0, 360]);
  assert.ok(svg.includes('sc-person'), 'людина висить');
  assert.match(ariaLabel(svg), /турнік/i);
  assert.ok(!/<text[\s>]/.test(svg) && !/data-badge|data-adj=|stroke-dasharray/.test(svg));
  for (const id of ids(svg)) assert.ok(id.startsWith('pullup-bar-'), id);
  const [, , w, h] = viewBox(svg);
  const p = schemeMarkers(sc, ex.id).grip;
  assert.ok(p && p.x > 0 && p.x < w && p.y > 0 && p.y < h, 'мітка хвату на малюнку');
  assert.ok(schemeSvg(sc, eq, ex.id, {}).includes('data-marker="grip"'));
  const mini = sc.art({ exerciseId: ex.id, mini: true });
  assert.ok(balanced(mini) && !mini.includes('sc-person'));
  assert.equal(equipmentIcon(eq), mini);
});

test('«Турнік»: у вікні вибору три хвати з руками на перекладині, вибраний підсвічений', () => {
  const eq = byId['eq-bar'];
  const a = adj('eq-bar', 'grip');
  const sc = schemeFor(eq);
  const empty = pickerArt(sc, a, undefined);
  assert.ok(balanced(empty));
  for (const [v, label] of [['normal', 'Звичайний'], ['wide', 'Широкий'], ['reverse', 'Обратний']]) {
    assert.ok(empty.includes(`data-pick="${v}"`), v);
    assert.ok(empty.includes(label), label);
    assert.ok(!pickOn(empty, v), `${v}: без значення нічого не підсвічено`);
  }
  assert.ok(empty.includes('долоні від себе') && empty.includes('долоні до себе'));
  assert.equal((empty.match(/data-hand-grip=/g) || []).length, 6, 'по дві руки на кожен хват');
  const on = pickerArt(sc, a, 'reverse');
  assert.ok(pickOn(on, 'reverse') && !pickOn(on, 'normal') && !pickOn(on, 'wide'));
});

// --- п'ята черга (таск 19): «Кросовер» — spec «Правки, п'ята черга» P4, interfaces.md «Межі п'ятої черги».
// Каталог (eq-crossover) додає таск 17 — тут тренажер зібрано з контракту interfaces.md, щоб тести
// схеми не залежали від порядку приземлення.

const CROSS_EXERCISES = [
  ['eq-crossover-a', 'Зведення рук у кросовері'],
  ['eq-crossover-b', 'Зведення рук знизу вгору'],
  ['eq-crossover-c', 'Тяга каната до обличчя'],
  ['eq-crossover-d', 'Розгинання на трицепс'],
  ['eq-crossover-e', 'Згинання на біцепс'],
  ['eq-crossover-f', 'Тяга одною рукою'],
];
// Шоста черга (S1, G48): висота блока — 23 позиції, точно (каталог оновлює таск 20; тут — напряму).
const CROSS_N = 23;
const CROSS_HEIGHT = { id: 'height', label: 'Висота блока', kind: 'positions', count: CROSS_N };
const CROSS_HANDLE = { ...HANDLE_ADJUSTMENT, options: HANDLES.map((h) => ({ ...h })) };
const CROSS_EQ = {
  id: 'eq-crossover', name: 'Кросовер', group: 'chest', schemeId: 'crossover',
  exercises: CROSS_EXERCISES.map(([id, name]) => ({ id, name })),
  adjustments: [CROSS_HEIGHT, CROSS_HANDLE],
};
const crossover = () => upperById.crossover;

test('«Кросовер»: модуль crossover у SCHEMES upper.js — новий контракт art + MARKERS + PICKERS', () => {
  const sc = crossover();
  assert.ok(sc, 'немає схеми crossover');
  assert.equal(typeof sc.art, 'function');
  assert.ok(sc.MARKERS, 'немає MARKERS');
  assert.equal(typeof sc.PICKERS.height, 'function', 'немає PICKERS.height');
  assert.equal(typeof sc.PICKERS.handle, 'function', 'немає PICKERS.handle');
});

test('«Кросовер»: art — людина в кожній з шести вправ, шість різних малюнків; невідома вправа — рама без людини', () => {
  const sc = crossover();
  const drawn = new Set();
  for (const [exId, name] of CROSS_EXERCISES) {
    const svg = sc.art({ exerciseId: exId, mini: false });
    assert.match(svg, /^<svg[\s>][\s\S]*<\/svg>$/, exId);
    assert.ok(balanced(svg), `${exId}: незбалансовані теги`);
    const vb = viewBox(svg);
    assert.deepEqual(vb.slice(0, 3), [0, 0, 360], exId);
    assert.ok(vb[3] > 150 && vb[3] < 480, `${exId}: висота ${vb[3]}`);
    assert.ok(!/<text[\s>]/.test(svg), `${exId}: текст на малюнку`);
    assert.ok(!/data-badge|data-pos=|data-adj=|stroke-dasharray/.test(svg), `${exId}: бейджі, шкали чи рамки`);
    assert.ok(svg.includes('sc-person'), `${exId}: немає людини`);
    assert.ok(ariaLabel(svg).includes(name), `${exId}: у підписі «${ariaLabel(svg)}» немає «${name}»`);
    for (const id of ids(svg)) assert.ok(id.startsWith('crossover-') && !id.endsWith('-mini'), `${exId}: id «${id}»`);
    drawn.add(svg);
  }
  assert.equal(drawn.size, CROSS_EXERCISES.length, 'кожна вправа — свій малюнок');
  for (const exId of [null, 'eq-crossover-zzz']) {
    const svg = sc.art({ exerciseId: exId, mini: false });
    assert.ok(balanced(svg) && /^<svg[\s>]/.test(svg), String(exId));
    assert.ok(!svg.includes('sc-person'), `${exId}: людина без вправи`);
    assert.match(ariaLabel(svg), /Кросовер/);
  }
});

/** cy отворів data-hole="k" у вікні вибору висоти. */
const holeYs = (svg) => Object.fromEntries([...svg.matchAll(/data-hole="(\d+)"[^>]*\scy="([-\d.]+)"/g)].map((m) => [m[1], Number(m[2])]));
/** Вміст групи каретки (data-part="carriage") або ''. */
const carriagePart = (svg) => (/<g data-part="carriage"[^>]*>([\s\S]*?)<\/g>/.exec(svg) || [])[1] || '';
/** Центр жовтого фіксатора на каретці (cy кола #f5c518) або null. */
function pinY(svg) {
  const m = /<circle[^>]*\scy="([-\d.]+)"[^>]*fill="#f5c518"/i.exec(carriagePart(svg));
  return m ? Number(m[1]) : null;
}
/** Підпис-число k у вікні вибору (не на каретці) → розмір шрифту або null. */
function numberLabel(svg, k) {
  const rest = svg.replace(/<g data-part="carriage"[\s\S]*?<\/g>/, '');
  const m = new RegExp(`<text[^>]*font-size="([\\d.]+)"[^>]*>${k}</text>`).exec(rest);
  return m ? Number(m[1]) : null;
}
/** Масштаб малюнка у вікні вибору на телефоні 360px: ширина 326px, висота не більше 260px (css/schemes.css). */
const pickerScale = (svg) => {
  const [, , w, h] = viewBox(svg);
  return Math.min(326 / w, 260 / h);
};

test('«Кросовер»: вікно вибору висоти — стійка з 23 отворами (1 — внизу), кожен — кнопка, без вибору нічого не підсвічено', () => {
  const sc = crossover();
  const empty = pickerArt(sc, CROSS_HEIGHT, undefined);
  assert.match(empty, /^<svg[\s>][\s\S]*<\/svg>$/);
  assert.ok(balanced(empty), 'незбалансовані теги');
  const ys = holeYs(empty);
  assert.equal(Object.keys(ys).length, CROSS_N, `отворів на стійці: ${Object.keys(ys).length}`);
  for (let k = 1; k < CROSS_N; k++) assert.ok(ys[k] > ys[k + 1], `отвір ${k} (${ys[k]}) не нижче за ${k + 1} (${ys[k + 1]})`);
  for (let k = 1; k <= CROSS_N; k++) {
    assert.equal(empty.split(`data-pick="${k}"`).length - 1, 1, `${k}: кнопка вибору має бути одна`);
    assert.ok(!pickOn(empty, k), `${k}: підсвічено без вибору`);
  }
  assert.ok(!empty.includes(`data-pick="${CROSS_N + 1}"`) && !empty.includes('data-pick="0"'), 'зайві позиції');
  assert.ok(!empty.toLowerCase().includes('#f5c518'), 'без вибору — без жовтого фіксатора');
  assert.ok(empty.includes('найнижче') && empty.includes('найвище'), 'пояснено 1 і 23');
  for (const id of ids(empty)) assert.ok(id.startsWith('crossover-'), `id «${id}» без префікса`);
});

test('«Кросовер»: вибрана висота — каретка з номером на своєму отворі, жовтий фіксатор, підсвічена лише вона', () => {
  const sc = crossover();
  for (let k = 1; k <= CROSS_N; k++) {
    const svg = pickerArt(sc, CROSS_HEIGHT, k);
    assert.ok(balanced(svg), `${k}: незбалансовані теги`);
    assert.ok(pickOn(svg, k), `${k}: вибране не підсвічене`);
    for (let j = 1; j <= CROSS_N; j++) if (j !== k) assert.ok(!pickOn(svg, j), `${k}: підсвічено ще ${j}`);
    const car = carriagePart(svg);
    assert.ok(car, `${k}: немає каретки`);
    assert.ok(car.toLowerCase().includes('#f5c518'), `${k}: на каретці немає жовтого фіксатора`);
    assert.match(car, new RegExp(`<text[^>]*>${k}</text>`), `${k}: на каретці немає номера`);
    const py = pinY(svg);
    assert.ok(py !== null && Math.abs(py - holeYs(svg)[k]) < 0.6, `${k}: фіксатор на ${py}, отвір на ${holeYs(svg)[k]}`);
    for (const id of ids(svg)) assert.ok(id.startsWith('crossover-'), `${k}: id «${id}» без префікса`);
  }
});

test('«Кросовер»: номери позицій читаються на телефоні — через один на стійці, вибраний — крупно на каретці', () => {
  const sc = crossover();
  for (const sel of [undefined, 1, 12, 23]) {
    const svg = pickerArt(sc, CROSS_HEIGHT, sel);
    const s = pickerScale(svg);
    for (let k = 1; k <= CROSS_N; k += 2) {
      if (sel && Math.abs(k - sel) <= 1) continue; // вибраний і поруч із ним — плашка вибраного
      const fs = numberLabel(svg, k);
      assert.ok(fs !== null, `${sel}: біля отвору ${k} немає номера`);
      assert.ok(fs * s >= 11, `${sel}: номер ${k} — ${Math.round(fs * s * 10) / 10}px на екрані, дрібно`);
    }
    if (sel) {
      const fs = numberLabel(svg, sel);
      assert.ok(fs !== null && fs * s >= 11, `${sel}: вибраний номер біля отвору не видно`);
      const m = /<text[^>]*font-size="([\d.]+)"[^>]*>(\d+)<\/text>/.exec(carriagePart(svg));
      assert.ok(m && Number(m[2]) === sel && Number(m[1]) * s >= 14, `${sel}: номер на каретці дрібний`);
    }
  }
});

test('«Кросовер»: вікно вибору ручки — ті самі 5 ручок, що на блокових тягах', () => {
  const sc = crossover();
  const svg = pickerArt(sc, CROSS_HANDLE, 'v-bar');
  for (const hd of HANDLES) {
    assert.ok(svg.includes(`data-handle="${hd.id}"`), `немає малюнка ${hd.id}`);
    assert.ok(svg.includes(`data-pick="${hd.id}"`), `немає кнопки ${hd.id}`);
  }
  assert.ok(pickOn(svg, 'v-bar') && !pickOn(svg, 'rope'));
  assert.equal(svg, pickerArt(upperById['lat-pulldown'], CROSS_HANDLE, 'v-bar'), 'як на тязі вертикального блоку');
});

test('«Кросовер»: мітки висоти й ручки на малюнку кожної вправи; висота — там, де блок у цій вправі', () => {
  const sc = crossover();
  const at = {};
  for (const exId of [...CROSS_EXERCISES.map(([id]) => id), null]) {
    const [, , w, h] = viewBox(sc.art({ exerciseId: exId, mini: false }));
    const m = schemeMarkers(sc, exId);
    for (const adjId of ['height', 'handle']) {
      const p = m[adjId];
      assert.ok(p, `${exId}: немає мітки ${adjId}`);
      assert.ok(p.x > 0 && p.x < w && p.y > 0 && p.y < h, `${exId}: мітка ${adjId} поза малюнком (${p.x}, ${p.y})`);
    }
    assert.ok(Math.hypot(m.height.x - m.handle.x, m.height.y - m.handle.y) > 18, `${exId}: мітки злиплися`);
    const svg = schemeSvg(sc, CROSS_EQ, exId, {});
    assert.ok(svg.includes('data-marker="height"') && svg.includes('data-marker="handle"'), `${exId}: мітки не намальовано`);
    at[exId] = m.height.y;
  }
  const [a, b, c, d, e, f] = CROSS_EXERCISES.map(([id]) => at[id]);
  assert.ok(a < b, 'зведення зверху — блок вище, ніж у зведенні знизу');
  // обличчям до стійки: трицепс (5) вище за тягу каната (4), тягу одною рукою (3) і біцепс (1)
  assert.ok(d < c && c < f && f < e, `висоти блока: d ${d}, c ${c}, f ${f}, e ${e}`);
});

// F6 (S1, G48): каретка й мітка висоти стоять на позиції, вибраній клієнту; без вибору — типова для
// вправи, лише малюнок (мітка порожня, значення не показується).
test('«Кросовер»: каретка й мітка висоти — на вибраній позиції (1 нижче за 23), без вибору — типова для вправи', () => {
  const sc = crossover();
  const markerTag = (svg) => /<g[^>]*data-marker="height"[^>]*>/.exec(svg)?.[0] || '';
  const dotAt = (svg) => {
    const m = /data-marker="height"[\s\S]*?<circle[^>]*class="sc-marker-dot"[^>]*cx="([-\d.]+)"[^>]*cy="([-\d.]+)"/.exec(svg);
    return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
  };
  for (const exId of [...CROSS_EXERCISES.map(([id]) => id), null]) {
    const typical = schemeMarkers(sc, exId);
    assert.deepEqual(schemeMarkers(sc, exId, {}), typical, `${exId}: без вибору — типова висота`);
    const ys = [];
    for (let k = 1; k <= CROSS_N; k++) ys.push(schemeMarkers(sc, exId, { height: k }).height.y);
    for (let k = 1; k < CROSS_N; k++) assert.ok(ys[k - 1] > ys[k], `${exId}: мітка на ${k} (${ys[k - 1]}) не нижче, ніж на ${k + 1} (${ys[k]})`);
    assert.ok(ys[0] - ys[CROSS_N - 1] > 100, `${exId}: від 1 до 23 мітка зсунулась лише на ${ys[0] - ys[CROSS_N - 1]}`);
    const vb = viewBox(sc.art({ exerciseId: exId, mini: false }));
    for (const k of [1, 12, 23]) {
      assert.deepEqual(viewBox(sc.art({ exerciseId: exId, mini: false, values: { height: k } })), vb, `${exId}: малюнок не стрибає на ${k}`);
      const p = schemeMarkers(sc, exId, { height: k }).height;
      assert.ok(p.x > 0 && p.x < vb[2] && p.y > 0 && p.y < vb[3], `${exId}: мітка на ${k} поза малюнком`);
      if (exId) assert.deepEqual(schemeMarkers(sc, exId, { height: k }).handle, typical.handle, `${exId}: ручка лишається в руці`);
    }
    // каретку намальовано на вибраній висоті
    const a3 = sc.art({ exerciseId: exId, mini: false, values: { height: 3 } });
    const a20 = sc.art({ exerciseId: exId, mini: false, values: { height: 20 } });
    assert.notEqual(a3, a20, `${exId}: каретка не пересунулась`);
    // недійсне значення — типова висота
    for (const bad of [0, 24, 2.5, 'x', null]) {
      assert.equal(sc.art({ exerciseId: exId, mini: false, values: { height: bad } }), sc.art({ exerciseId: exId, mini: false }), `${exId}: ${bad}`);
    }
    // через renderScheme-шлях: мітка на каретці вибраної позиції, з номером у data-value
    const set3 = schemeSvg(sc, CROSS_EQ, exId, { height: 3 });
    assert.match(markerTag(set3), /is-set/);
    assert.match(markerTag(set3), /data-value="3"/);
    assert.deepEqual(dotAt(set3), schemeMarkers(sc, exId, { height: 3 }).height);
    // без вибору — мітка на типовій висоті, порожня: типове положення не видається за значення клієнта
    const none = schemeSvg(sc, CROSS_EQ, exId, {});
    assert.match(markerTag(none), /is-empty/);
    assert.match(markerTag(none), /data-value=""/);
    assert.deepEqual(dotAt(none), typical.height);
    assert.deepEqual(dotAt(schemeSvg(sc, CROSS_EQ, exId, { height: 40 })), typical.height, `${exId}: поза 1…23 — типова`);
    assert.equal(sc.art({ exerciseId: exId, mini: true, values: { height: 1 } }), sc.art({ exerciseId: exId, mini: true }), 'значок не залежить від висоти');
  }
  // старі значення на 5-позиційній шкалі лишаються дійсними і стоять на своєму номері
  const ex = 'eq-crossover-a';
  assert.ok(schemeMarkers(sc, ex, { height: 5 }).height.y > schemeMarkers(sc, ex).height.y, 'зведення зверху: 5 нижче за типову 23');
});

test('«Кросовер»: значок art({mini:true}) — силует рами без людини, однаковий для всіх вправ', () => {
  const sc = crossover();
  const minis = new Set();
  for (const exId of [...CROSS_EXERCISES.map(([id]) => id), null]) {
    const mini = sc.art({ exerciseId: exId, mini: true });
    assert.match(mini, /^<svg[\s>][\s\S]*<\/svg>$/, String(exId));
    assert.ok(balanced(mini), `${exId}: незбалансовані теги`);
    assert.deepEqual(viewBox(mini).slice(0, 2), [0, 0]);
    assert.ok(!mini.includes('sc-person') && !/<text[\s>]/.test(mini), `${exId}: людина чи текст у значку`);
    for (const id of ids(mini)) assert.ok(id.startsWith('crossover-') && id.endsWith('-mini'), `id «${id}»`);
    assert.notEqual(mini, sc.art({ exerciseId: exId, mini: false }));
    minis.add(mini);
  }
  assert.equal(minis.size, 1, 'значок не залежить від вправи (без кареток, тросів і ручок)');
  assert.equal(equipmentIcon(CROSS_EQ, sc), [...minis][0], 'меню бере силует схеми');
});
