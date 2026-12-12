// Збірка схем «Штанга» (група barbell): 11 вправ зі штангою, кожна — окремий тренажер-вправа
// (interfaces.md, «Межі п'ятої черги»: eq-bb-<slug> / schemeId bb-<slug>).
// Модулі нового контракту (interfaces.md, «T08 — каркас схем»):
//   { id, ADJUSTMENTS, HINTS, art({exerciseId, mini}) → SVG, MARKERS(exerciseId) → {[adj]: {x, y}}, PICKERS? }
// Малюнок — ракурс ¾ (як тренажери ніг і кардіо; 3D-цеглинки — з legs.js): людина зі штангою у вправі,
// без тексту й цифр. mini — один значок штанги (гриф з дисками) для всіх вправ, як значок гантелі.
// Регулювання: «Хват» (narrow/normal/wide) — на жимах лежачи й на похилій, мітка на грифі біля кисті;
// «Стійка» (classic/sumo) — на становій, мітка біля ніг. Вікна вибору: гриф з руками на трьох ширинах;
// ноги й руки для класичної і сумо.

import { C, el, esc, text } from './svg.js';
import { artModule, P, box, beam, cyl, tube, sphere, person, mark, shade, vec } from './legs.js';

const { add, sub, mul, unit } = vec;
const r1 = (n) => Math.round(n * 10) / 10;

/**
 * Значок меню: довгий гриф по діагоналі (ракурс ¾) з дисками на кінцях — щоб не плутався з
 * горизонтальною гантеллю «Гантелей». Один на всі вправи зі штангою.
 */
const iconPlate = (cx, cy, rx, ry) => `<ellipse cx="${r1(cx + 1.2)}" cy="${r1(cy - 0.7)}" rx="${rx}" ry="${ry}" fill="#262c2b"/>`
  + `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#3b4542"/>`;
export const BARBELL_ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 40" data-icon="barbell" aria-hidden="true">'
  + '<path d="M5 31.5L43 9" stroke="#6f7c82" stroke-width="2.8" stroke-linecap="round"/>'
  + iconPlate(38.2, 12, 2.7, 8) + iconPlate(35.2, 13.7, 3.5, 11.6)
  + iconPlate(11.6, 27.7, 3.5, 11.6) + iconPlate(8.2, 29.7, 2.7, 8)
  + '<path d="M5 31.5L7.4 30.1" stroke="#6f7c82" stroke-width="3.2" stroke-linecap="round"/></svg>';

// ======================================================================
// 3D: світ у сантиметрах (X — куди дивиться людина, Y — угору, Z — убік), гриф завжди вздовж Z.
// ======================================================================
const SHAFT = 62;          // півдовжина грифа між упорними втулками
const BAR_END = 95;        // кінець втулки
const PLATES = {
  big: [{ r: 22, t: 6 }, { r: 16, t: 4 }],
  small: [{ r: 14, t: 4 }, { r: 11, t: 3 }],
  light: [{ r: 11, t: 3 }, { r: 9, t: 3 }],
};
const SHOULDER = 17;       // півширина плечей людини з legs.js
// Півширина хвату на грифі (у масштабі людини) — для малюнка; плечі — 17.
const GRIPS = { narrow: 17, normal: 27, wide: 38 };

/**
 * Штанга з центром c уздовж Z. plates — 'big' | 'small' | 'light'; hands — z кистей (кулак поверх грифа);
 * dz — зсув глибини грифа (уперед/назад відносно людини); behind — гриф у межах |z| < behind ховається за людину.
 */
function barbell(S, c, { plates = 'big', hands = [], dz = 0, behind = 0 } = {}) {
  const prev = S.tag;
  S.tag = 'sc-barbell';
  const at = (z) => add(c, [0, 0, z]);
  // гриф частинами — щоб кисті, тулуб і диски перекривали його правильно
  const n = 8;
  for (let i = 0; i < n; i++) {
    const z0 = -SHAFT + (i * 2 * SHAFT) / n;
    const z1 = z0 + (2 * SHAFT) / n;
    const hide = behind && Math.abs((z0 + z1) / 2) < behind;
    tube(S, at(z0), at(z1), 3, P.metal, { dz: hide ? dz - 90 : dz, hl: false });
  }
  for (const s of [-1, 1]) {
    let z = SHAFT;
    cyl(S, at(s * z), at(s * (z + 3)), 3.6, shade(P.metal, -0.08), { dz });
    z += 3;
    for (const p of PLATES[plates]) {
      cyl(S, at(s * z), at(s * (z + p.t)), p.r, P.plate, { rings: S.mini ? [] : [0.84, 0.4], hub: 2.8, dz });
      z += p.t;
    }
    cyl(S, at(s * z), at(s * (z + 3)), 3.8, P.orange, { dz });
    z += 3;
    cyl(S, at(s * z), at(s * BAR_END), 2.6, P.metal, { dz });
  }
  S.tag = prev;
  // кулаки поверх грифа
  if (!S.mini) {
    const ptag = S.tag;
    S.tag = 'sc-person';
    for (const z of hands) sphere(S, at(z), 4.9, P.skin, { dz: dz + 6 });
    S.tag = ptag;
  }
}

/** Пласка лава вздовж X: подушка від x0 до x1, верх — top. */
function flatBench(S, x0, x1, top = 44, hw = 14) {
  box(S, [(x0 + x1) / 2, top - 3, 0], [(x1 - x0) / 2, 0, 0], [0, 3, 0], [0, 0, hw], P.pad, { soft: 2.5 });
  beam(S, [x0 + 8, top - 8, 0], [x1 - 8, top - 8, 0], 6, 5, P.frame);
  for (const x of [x0 + 10, x1 - 10]) {
    beam(S, [x, 2, 0], [x, top - 8, 0], 6, 6, P.frame);
    beam(S, [x, 2, -hw - 2], [x, 2, hw + 2], 6, 4, P.frame);
  }
}

/** Дві стійки зі гаками (за головою на жимі лежачи): x — де стоять, hookY — висота гаків. */
function rack(S, x, hookY, z = 50) {
  for (const s of [-1, 1]) {
    beam(S, [x, 2, s * z], [x, hookY + 14, s * z], 6, 6, P.frame);
    beam(S, [x - 16, 2, s * z], [x + 16, 2, s * z], 6, 4, P.frame);
    beam(S, [x, hookY, s * z], [x + 8, hookY, s * z], 4, 4, P.dark);
    beam(S, [x + 8, hookY, s * z], [x + 8, hookY + 6, s * z], 3.5, 3.5, P.dark);
  }
  beam(S, [x, 2, -z], [x, 2, z], 6, 4, P.frame);
}

const standLegs = (w = 13, x = 0) => ({ ankle: [x, 9, w], toe: [x + 14, 4, w + 1], knee: [1, 0.2, 0.15] });

// ======================================================================
// Пози вправ
// ======================================================================
const BUILD = {
  // Жим лежачи: пласка лава, стійки за головою, штанга на прямих руках над грудьми; хват звичайний.
  bench(S) {
    flatBench(S, -66, 54);
    rack(S, -76, 100);
    const neck = [-26, 54, 0];
    const top = [-20, 104, 0];
    person(S, {
      pelvis: [26, 53.5, 0], neck, face: [0, 1, 0],
      leg: { ankle: [74, 9, 24], toe: [88, 4, 27], knee: [0.3, 1, 0.2] },
      arm: { hand: add(top, [0, 0, GRIPS.normal]), elbow: [0, -0.2, 1] },
    });
    barbell(S, top, { hands: [GRIPS.normal, -GRIPS.normal] });
    mark(S, 'grip', top);
  },
  // Жим на похилій лаві: спинка ~40°, штанга вертикально над плечима.
  incline(S) {
    const d = unit([-0.77, 0.64, 0]);          // уздовж спинки, угору
    const n = unit([0.64, 0.77, 0]);           // від спинки до людини
    const pelvis = [0, 58, 0];
    const neck = add(pelvis, mul(d, 52));
    // сидіння, спинка, рама
    box(S, [14, 45, 0], [18, 0, 0], [0, 3.5, 0], [0, 0, 14], P.pad, { soft: 2.5 });
    const back0 = add(add(pelvis, mul(d, -6)), mul(n, -13.5));
    const back1 = add(add(neck, mul(d, 22)), mul(n, -13.5));
    box(S, mul(add(back0, back1), 0.5), mul(sub(back1, back0), 0.5), mul(n, 3.5), [0, 0, 14], P.pad, { soft: 2.5 });
    beam(S, [10, 2, 0], [10, 40, 0], 6, 6, P.frame);
    beam(S, add(back0, mul(n, -6)), [-46, 2, 0], 6, 6, P.frame);
    beam(S, add(mul(add(back0, back1), 0.5), mul(n, -6)), [-62, 2, 0], 5, 5, P.frame);
    for (const x of [10, -54]) beam(S, [x, 2, -16], [x, 2, 16], 6, 4, P.frame);
    beam(S, [-54, 2, 0], [10, 2, 0], 6, 4, P.frame);
    const sh = add(neck, mul(d, -4));
    const top = [sh[0] + 4, sh[1] + 52, 0];
    rack(S, -84, top[1] - 6);
    person(S, {
      pelvis, neck, face: n,
      leg: { ankle: [52, 9, 22], toe: [66, 4, 25], knee: [0.3, 1, 0.2] },
      arm: { hand: add(top, [0, 0, GRIPS.normal]), elbow: [0, -0.2, 1] },
    });
    barbell(S, top, { hands: [GRIPS.normal, -GRIPS.normal] });
    mark(S, 'grip', top);
  },
  // Станова тяга (класична, старт): штанга на підлозі над серединою стопи, таз вище колін, руки зовні ніг.
  deadlift(S) {
    const bar = [10, 22, 0];
    const hands = 24;
    person(S, {
      pelvis: [-36, 60, 0], neck: [6, 84, 0], face: [1, -0.3, 0],
      leg: { ankle: [-2, 9, 12], toe: [12, 4, 13], knee: [1, 0.3, 0.1] },
      arm: { hand: add(bar, [0, 0, hands]), elbow: [-0.3, 0, 1] },
    });
    barbell(S, bar, { hands: [hands, -hands], dz: 14 });
    mark(S, 'stance', [22, 2, 20]);
  },
  // Румунська тяга: ноги майже прямі, таз назад, спина рівна, штанга вздовж стегон біля колін.
  romanian(S) {
    const bar = [-4, 66, 0];
    person(S, {
      pelvis: [-38, 88, 0], neck: [-2, 126, 0], face: [1, -0.6, 0],
      leg: { ankle: [-4, 9, 12], toe: [10, 4, 13], knee: [1, 0.15, 0.05] },
      arm: { hand: add(bar, [0, 0, 22]), elbow: [-0.3, 0, 1] },
    });
    barbell(S, bar, { hands: [22, -22], dz: 6 });
  },
  // Присідання: штанга на верху спини за шиєю, руки широко, присід до паралелі.
  squat(S) {
    const pelvis = [-30, 58, 0];
    const neck = [-4, 103, 0];
    const up = unit(sub(neck, pelvis));
    const back = unit([-up[1], up[0], 0]);
    const bar = add(add(neck, mul(up, -3)), mul(back, -10));
    person(S, {
      pelvis, neck, face: [1, -0.2, 0],
      leg: { ankle: [2, 9, 17], toe: [15, 4, 22], knee: [1, 0.3, 0.45] },
      arm: { hand: add(bar, [0, 0, 32]), elbow: [-0.6, -1, 0.5] },
    });
    barbell(S, bar, { hands: [32, -32], behind: 24 });
  },
  // Тяга в нахилі: корпус майже горизонтально, коліна трохи зігнуті, штанга підтягнута до живота.
  row(S) {
    const pelvis = [-34, 86, 0];
    const neck = [14, 106, 0];
    const bar = [0, 64, 0];
    person(S, {
      pelvis, neck, face: [1, -0.3, 0],
      leg: { ankle: [-4, 9, 13], toe: [10, 4, 14], knee: [1, 0.2, 0.1] },
      arm: { hand: add(bar, [0, 0, 24]), elbow: [-1, 0, 0.6] },
    });
    barbell(S, bar, { hands: [24, -24] });
  },
  // Тяга до підборіддя: стоячи, хват вужчий за плечі, штанга вздовж тіла піднята до верху грудей,
  // лікті розведені в боки й вище кистей; диски менші.
  'upright-row'(S) {
    const bar = [16, 135, 0];
    person(S, {
      pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
      leg: standLegs(13),
      arm: { hand: add(bar, [0, 0, 13]), elbow: [-0.15, 0.45, 1] },
    });
    barbell(S, bar, { plates: 'small', hands: [13, -13] });
  },
  // Жим стоячи: штанга над головою на прямих руках.
  ohp(S) {
    const bar = [2, 196, 0];
    person(S, {
      pelvis: [0, 96, 0], neck: [0, 148, 0], face: [1, 0, 0],
      leg: standLegs(13),
      arm: { hand: add(bar, [0, 0, 25]), elbow: [0, 0, 1] },
    });
    barbell(S, bar, { hands: [25, -25] });
  },
  // Біцепс: лікті притиснуті до боків, штанга піднята до середини руху; диски менші.
  curl(S) {
    const bar = [24, 126, 0];
    person(S, {
      pelvis: [0, 96, 0], neck: [-1, 148, 0], face: [1, 0, 0],
      leg: standLegs(13),
      arm: { hand: add(bar, [0, 0, 19]), elbow: [-0.3, -1, 0.1] },
    });
    barbell(S, bar, { plates: 'small', hands: [19, -19] });
  },
  // Французький жим лежачи: плечі вертикально, передпліччя опущені — штанга над лобом; хват вузький.
  skull(S) {
    flatBench(S, -66, 54);
    const bar = [-40, 79, 0];
    person(S, {
      pelvis: [26, 53.5, 0], neck: [-26, 54, 0], face: [0, 1, 0],
      leg: { ankle: [74, 9, 24], toe: [88, 4, 27], knee: [0.3, 1, 0.2] },
      arm: { hand: add(bar, [0, 0, 12]), elbow: [0.4, 1, 0.2] },
    });
    barbell(S, bar, { plates: 'light', hands: [12, -12] });
  },
  // Ягідний міст: лопатки на лаві (поперек), стопи на підлозі, таз піднято, штанга на тазі.
  'hip-thrust'(S) {
    box(S, [-52, 39, 0], [13, 0, 0], [0, 3, 0], [0, 0, 46], P.pad, { soft: 2.5 });
    for (const z of [-34, 34]) {
      beam(S, [-52, 2, z], [-52, 34, z], 6, 6, P.frame);
      beam(S, [-64, 2, z], [-40, 2, z], 6, 4, P.frame);
    }
    beam(S, [-52, 34, -38], [-52, 34, 38], 5, 5, P.frame);
    const pelvis = [6, 62, 0];
    const bar = [8, 76, 0];
    person(S, {
      pelvis, neck: [-45, 54, 0], face: [0, 1, 0],
      leg: { ankle: [48, 9, 20], toe: [62, 4, 22], knee: [0.2, 1, 0.2] },
      arm: { hand: add(bar, [0, 0, 30]), elbow: [0, 0.2, 1] },
    });
    barbell(S, bar, { hands: [30, -30] });
  },
};

const META = {
  bench: { name: 'Жим штанги лежачи', view: [-55, 24], adj: 'grip' },
  incline: { name: 'Жим штанги на похилій лаві', view: [-52, 20], adj: 'grip' },
  deadlift: { name: 'Станова тяга', view: [-34, 12], adj: 'stance' },
  romanian: { name: 'Румунська тяга', view: [-36, 14] },
  squat: { name: 'Присідання зі штангою', view: [-50, 10] },
  row: { name: 'Тяга штанги в нахилі', view: [-40, 6] },
  'upright-row': { name: 'Тяга штанги до підборіддя', view: [-40, 12] },
  ohp: { name: 'Жим штанги стоячи', view: [-40, 12] },
  curl: { name: 'Біцепс зі штангою', view: [-40, 12] },
  skull: { name: 'Французький жим лежачи', view: [-28, 14] },
  'hip-thrust': { name: 'Ягідний міст зі штангою', view: [-22, 30] },
};

// ======================================================================
// PICKERS — наочність у вікні вибору (тут можна й підписи)
// ======================================================================
const ACC = C.accent;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SKIN = P.skin;
const SKIN_D = shade(P.skin, -0.28);

function pickerSvg(w, h, label, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="picker-svg" role="img"`
    + ` aria-label="${esc(label)}" font-family="${FONT}">${el('rect', { x: 0, y: 0, width: w, height: h, fill: '#f8faf9' })}${inner}</svg>`;
}
/** Кнопка вибору: data-pick і клас is-on для вибраного. */
const pickG = (value, on, label, inner) => el('g', { 'data-pick': value, class: on ? 'pk is-on' : 'pk', 'aria-label': label },
  el('title', {}, esc(label)) + inner);
const fit = (s, room, max) => r1(Math.max(10, Math.min(max, room / (String(s).length * 0.58))));
const seg = (x1, y1, x2, y2, w, stroke, extra = {}) => el('line', {
  x1: r1(x1), y1: r1(y1), x2: r1(x2), y2: r1(y2), stroke, 'stroke-width': w, 'stroke-linecap': 'round', ...extra,
});
const card = (x, y, w, h, on) => el('rect', {
  x, y, width: w, height: h, rx: 14, fill: on ? '#e7f0fa' : '#ffffff', stroke: on ? ACC : '#c5cdc9', 'stroke-width': on ? 3 : 1.5,
});

/** Гриф з дисками (вигляд спереду/згори): від x0 до x1 на висоті y; диски — торцем. */
function flatBar(x0, x1, y, big = 22) {
  const parts = [seg(x0, y, x1, y, 4.5, shade(P.metal, -0.5)), seg(x0, y, x1, y, 3, P.metal)];
  for (const [xa, dir] of [[x0, 1], [x1, -1]]) {
    const plate = (from, w, hh) => el('rect', {
      x: r1(dir > 0 ? xa + from : xa - from - w), y: r1(y - hh), width: w, height: r1(hh * 2), rx: 2, fill: P.plate,
    });
    parts.push(plate(6, 4, big * 0.72), plate(10, 6, big));
    parts.push(el('rect', { x: r1(dir > 0 ? xa + 16 : xa - 19), y: r1(y - 3.5), width: 3, height: 7, rx: 1, fill: P.orange }));
  }
  return parts.join('');
}

/** Кулак на грифі тильним боком до глядача: видно кісточки і великий палець з внутрішнього боку. */
function fist(x, y, side, w = 16, h = 18) {
  return el('rect', { x: r1(x - w / 2), y: r1(y - h / 2), width: w, height: h, rx: 5, fill: SKIN, stroke: SKIN_D, 'stroke-width': 1.3 })
    + [-0.28, 0, 0.28].map((k) => seg(x + k * w, y - h / 2 + 1.5, x + k * w, y - h / 2 + 6.5, 1.3, SKIN_D)).join('')
    + el('ellipse', { cx: r1(x - side * (w / 2 - 1)), cy: r1(y + h / 2 - 3), rx: 4, ry: 3, fill: SKIN, stroke: SKIN_D, 'stroke-width': 1.1 });
}

const GRIP_HOW = {
  narrow: ['кисті на ширині', 'плечей'],
  normal: ['трохи ширше', 'плечей'],
  wide: ['значно ширше', 'плечей'],
};

/** PICKER «Хват» жиму лежачи: три картки одна під одною — гриф угорі, плечі й руки до грифа на своїй ширині. */
function gripPicker(value, adj) {
  const opts = (adj.options || []).filter((o) => !o.deleted);
  const cardH = 84;
  const gap = 8;
  const H = 8 + opts.length * (cardH + gap);
  const k = 1.45;                                   // px на сантиметр людини
  const out = opts.map((o, i) => {
    const on = value === o.id;
    const y = 8 + i * (cardH + gap);
    const cx = 120;
    const by = y + 22;
    const shY = y + 66;
    const half = GRIPS[o.id];
    const parts = [card(8, y, 344, cardH, on), flatBar(cx - 104, cx + 104, by, 19)];
    let fig = '';
    if (half) {
      const sx = SHOULDER * k;
      const hx = half * k;
      // ширина плечей — тонкі напрямні до грифа
      for (const s of [-1, 1]) fig += seg(cx + s * sx, shY - 4, cx + s * sx, by + 10, 1.4, '#9aa6a1', { 'stroke-dasharray': '3 3' });
      // тулуб і голова (вигляд від ніг)
      fig += el('path', { d: `M${r1(cx - sx - 4)} ${y + cardH - 2} L${r1(cx - sx)} ${shY - 2} Q${cx} ${shY - 10} ${r1(cx + sx)} ${shY - 2} L${r1(cx + sx + 4)} ${y + cardH - 2} Z`, fill: P.shirt });
      fig += el('circle', { cx, cy: shY - 13, r: 10, fill: P.hair });
      for (const s of [-1, 1]) {
        const ax = cx + s * sx;
        const hxs = cx + s * hx;
        fig += seg(ax, shY, hxs, by + 9, 10, P.shirt);
        fig += seg(r1(ax + (hxs - ax) * 0.5), r1(shY + (by + 9 - shY) * 0.5), hxs, by + 9, 7.5, SKIN);
        fig += fist(hxs, by, s);
      }
      fig = el('g', { 'data-hands': `${r1(cx - hx)} ${r1(cx + hx)}`, 'data-shoulders': `${r1(cx - sx)} ${r1(cx + sx)}` }, fig);
    }
    parts.push(fig);
    parts.push(text(244, y + 32, o.label, { 'font-size': fit(o.label, 100, 16), 'font-weight': on ? 800 : 700, fill: on ? ACC : C.ink }));
    (GRIP_HOW[o.id] || []).forEach((line, j) => parts.push(text(244, y + 52 + j * 16, line, { 'font-size': 12.5, fill: on ? ACC : C.muted })));
    return pickG(o.id, on, `${adj.label}: ${o.label}`, parts.join(''));
  });
  return pickerSvg(360, H, `${adj.label}: де брати гриф`, out.join(''));
}

// Стійка на становій (вигляд спереду, старт): півширина стоп, колін і кистей у пікселях картки.
const STANCES = {
  classic: { feet: 13, knees: 15, hands: 31, toe: 0, how: ['ноги вузько,', 'руки зовні'] },
  sumo: { feet: 50, knees: 46, hands: 16, toe: 32, how: ['ноги широко,', 'руки всередині'] },
};

/** PICKER «Стійка» станової: дві картки поруч — людина спереду на старті, штанга на підлозі. */
function stancePicker(value, adj) {
  const opts = (adj.options || []).filter((o) => !o.deleted);
  const cols = Math.min(2, Math.max(1, opts.length));
  const cw = cols === 1 ? 344 : 168;
  const ch = 236;
  const rows = Math.ceil(opts.length / cols);
  const H = 8 + rows * (ch + 8);
  const out = opts.map((o, i) => {
    const on = value === o.id;
    const x = 8 + (i % cols) * (cw + 8);
    const y = 8 + Math.floor(i / cols) * (ch + 8);
    const cx = x + cw / 2;
    const st = STANCES[o.id];
    const parts = [card(x, y, cw, ch, on)];
    const floor = y + 176;
    parts.push(seg(x + 10, floor + 2, x + cw - 10, floor + 2, 3, '#d5dcd8'));
    let fig = '';
    if (st) {
      const by = floor - 21;
      const hipY = y + 98;
      const kneeY = y + 134;
      const ankY = floor - 7;
      // ноги: стегно, гомілка, взуття (у сумо носки назовні)
      for (const s of [-1, 1]) {
        const hx = cx + s * 10;
        const kx = cx + s * st.knees;
        const ax = cx + s * st.feet;
        fig += seg(hx, hipY, kx, kneeY, 15, P.pants) + seg(kx, kneeY, ax, ankY, 12, shade(P.pants, 0.1));
        fig += el('ellipse', {
          cx: r1(ax + s * (st.toe ? 4 : 0)), cy: r1(floor - 3), rx: 8, ry: 4.5, fill: P.shoe, stroke: '#9aa4a3', 'stroke-width': 1.2,
          transform: st.toe ? `rotate(${s * st.toe} ${r1(ax)} ${r1(floor - 3)})` : null,
        });
      }
      // штанга на підлозі (диски торцем)
      fig += flatBar(x + 6, x + cw - 6, by, 21);
      // тулуб у нахилі (видно скорочено), голова дивиться вперед
      const shY = y + 70;
      fig += el('path', { d: `M${r1(cx - 21)} ${shY} Q${cx} ${shY - 8} ${r1(cx + 21)} ${shY} L${r1(cx + 15)} ${hipY + 2} L${r1(cx - 15)} ${hipY + 2} Z`, fill: P.shirt });
      fig += el('circle', { cx, cy: shY - 16, r: 11, fill: SKIN, stroke: SKIN_D, 'stroke-width': 1.1 });
      const hy = shY - 16;
      fig += el('path', { d: `M${r1(cx - 11)} ${hy - 1} A11 11 0 0 1 ${r1(cx + 11)} ${hy - 1} Q${cx} ${hy - 6} ${r1(cx - 11)} ${hy - 1} Z`, fill: P.hair });
      // руки прямі вниз до грифа
      for (const s of [-1, 1]) {
        const sx = cx + s * 19;
        const hx = cx + s * st.hands;
        fig += seg(sx, shY + 2, r1(sx + (hx - sx) * 0.35), r1(shY + 2 + (by - shY) * 0.35), 9.5, P.shirt);
        fig += seg(r1(sx + (hx - sx) * 0.3), r1(shY + 2 + (by - shY) * 0.3), hx, by - 4, 7, SKIN);
        fig += fist(hx, by, s, 11, 13);
      }
      fig = el('g', {
        'data-feet': `${r1(cx - st.feet)} ${r1(cx + st.feet)}`, 'data-hands': `${r1(cx - st.hands)} ${r1(cx + st.hands)}`,
      }, fig);
    }
    parts.push(fig);
    parts.push(text(cx, y + 202, o.label, { 'font-size': fit(o.label, cw - 16, 16), 'font-weight': on ? 800 : 700, 'text-anchor': 'middle', fill: on ? ACC : C.ink }));
    if (st) parts.push(text(cx, y + 222, `${st.how[0]} ${st.how[1]}`, { 'font-size': fit(`${st.how[0]} ${st.how[1]}`, cw - 14, 12.5), 'text-anchor': 'middle', fill: on ? ACC : C.muted }));
    return pickG(o.id, on, `${adj.label}: ${o.label}`, parts.join(''));
  });
  return pickerSvg(360, H, `${adj.label}: як ставити ноги і де брати гриф`, out.join(''));
}

const PICKERS_OF = { grip: { grip: gripPicker }, stance: { stance: stancePicker } };

const BB_IMAGES = {
  bench: { href: 'images/schemes/bb-bench.webp', markers: { grip: { x: 190, y: 101 } } },
  incline: { href: 'images/schemes/bb-incline.webp', markers: { grip: { x: 200, y: 77 } } },
  deadlift: { href: 'images/schemes/bb-deadlift.webp', markers: { stance: { x: 186, y: 226 } } },
  romanian: { href: 'images/schemes/bb-romanian.webp' },
  squat: { href: 'images/schemes/bb-squat.webp' },
  row: { href: 'images/schemes/bb-row.webp' },
  'upright-row': { href: 'images/schemes/bb-upright-row.webp' },
  ohp: { href: 'images/schemes/bb-ohp.webp' },
  curl: { href: 'images/schemes/bb-curl.webp' },
  skull: { href: 'images/schemes/bb-skull.webp' },
  'hip-thrust': { href: 'images/schemes/bb-hip-thrust.webp' },
};

// ======================================================================
// Модулі
// ======================================================================
function barbellModule(slug) {
  const meta = META[slug];
  const img = BB_IMAGES[slug];
  const m = artModule({
    id: `bb-${slug}`,
    label: `Схема вправи «${meta.name}»: людина зі штангою`,
    image: img ? img.href : null,
    imageMarkers: img ? img.markers : undefined,
    imageTag: img ? 'sc-barbell' : null,
    view: meta.view,
    ADJUSTMENTS: meta.adj ? [meta.adj] : [],
    PICKERS: meta.adj ? PICKERS_OF[meta.adj] : undefined,
    build(S) { BUILD[slug](S); },
  });
  const full = m.art;
  // значок меню — штанга, однаковий для всіх вправ (як гантеля в «Гантелях»)
  m.art = ({ exerciseId = null, mini = false } = {}) => (mini ? BARBELL_ICON : full({ exerciseId, mini: false }));
  return m;
}

export const SCHEMES = Object.keys(META).map(barbellModule);
