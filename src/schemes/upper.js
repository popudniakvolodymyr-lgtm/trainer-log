// Збірка схем верхньої частини тіла: груди, спина, плечі, руки, прес, гантелі.
// Тренажери — модулі нового контракту (interfaces.md «T08 — каркас схем»):
//   { id, ADJUSTMENTS, HINTS, art({exerciseId, mini}) → SVG, MARKERS(exerciseId) → {[adj]: {x, y}}, PICKERS }.
// Малюнок art — об'ємний, у ракурсі ¾ (~45° згори-спереду): тренажер будується в 3D (сантиметри,
// x — праворуч від людини, y — куди людина дивиться, z — угору), проєктується ортографічно й
// малюється від дальнього до ближнього. Жодного тексту, бейджів, шкал — лише тренажер і людина;
// мітки регулювань (MARKERS) — 3D-точки на деталях, які регулюють; шкали позицій — у PICKERS.
// Малюнки — за фото gym/my-photos/ (з залу) і gym/photos/ (з сайту), номер — у коментарі.
// Модулі гантелей із власними рендерами й мініатюрами підтягуються з dumbbells.js.
// 3D-цеглинки експортуються для butterfly.js і low-row.js; lever-pulldown.js реекспортує свою схему звідси.
// Сховані в каталозі (№1, №13, №23) схем не мають — для них заглушка.

import { C, el, esc, text, imageArt, imageMiniArt } from './svg.js';
const img = (mini, href, label, markers = {}) => ({
  svg: mini ? imageMiniArt(href) : imageArt(href, label),
  markers,
});
import { handleArt } from './handles.js';
import { DUMBBELLS } from './dumbbells.js';
import { gripPicker } from './barbell.js';

// --- спільні 2D-хелпери для PICKERS ---
const r1 = (n) => Math.round(n * 10) / 10;
const pts = (list) => list.map((p) => `${r1(p[0])},${r1(p[1])}`).join(' ');
const line = (a, b, w, color, extra = {}) => el('line', {
  x1: r1(a[0]), y1: r1(a[1]), x2: r1(b[0]), y2: r1(b[1]),
  stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', ...extra,
});
const path = (d, w, color, extra = {}) => el('path', {
  d, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...extra,
});
const dot = (p, r, fill, stroke = null, sw = 2) => el('circle', {
  cx: r1(p[0]), cy: r1(p[1]), r, fill, stroke, 'stroke-width': stroke ? sw : null,
});

// ======================================================================
// 3D-цеглинки для малюнків у ракурсі ¾
// ======================================================================
const RAD = Math.PI / 180;
export const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const vMul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vLen = (a) => Math.hypot(a[0], a[1], a[2]);
const vNorm = (a) => {
  const l = vLen(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const vLerp = (a, b, t) => vAdd(a, vMul(vSub(b, a), t));
const vAvg = (list) => vMul(list.reduce(vAdd, [0, 0, 0]), 1 / list.length);
/** Точка з дзеркальної сторони: s = 1 — праворуч від людини (x > 0), s = −1 — ліворуч. */
export const sx = (p, s) => [p[0] * s, p[1], p[2]];

function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** Світліше (k > 0) або темніше (k < 0) на частку k. */
export function tone(hex, k) {
  const to = k >= 0 ? 255 : 0;
  const t = Math.min(1, Math.abs(k));
  return `#${rgb(hex).map((c) => Math.round(c + (to - c) * t).toString(16).padStart(2, '0')).join('')}`;
}

// Палітра (єдина з legs.js): студійний графіт, фірмовий оранжевий ARP, глибокий хвойний SHUA, спортивний атлет.
export const P3 = {
  bg: '#f4f7fa',
  floor: '#dfe6ec',
  frame: '#37414a',
  panel: '#c5cfd6',      // матова панель стійки з вагою SHUA
  panelArp: '#bcc7cf',   // матова панель ARP
  padShua: '#2d4740',
  pad: '#252c33',        // вугільна шкіра подушок ARP
  orange: '#f26a1b',
  metal: '#d5dde3',
  rubber: '#1f252a',
  plate: '#23292f',
  plateGreen: '#2f9e44',
  cable: '#5a6672',
  pin: '#d64545',
  shirt: '#266378',
  pants: '#2f3844',
  skin: '#e6bc9a',
  hair: '#2b2420',
  shoe: '#eef2f5',
};
const FR = P3.frame;
let activeSchemeId = null;

/**
 * Сцена: yaw — поворот камери від «прямо спереду» до правого боку людини, pitch — кут згори.
 * Елементи збираються як 3D-примітиви й малюються від дальнього до ближнього (layer, потім глибина).
 */
export function scene3d({ yaw = 32, pitch = 22, mini = false } = {}) {
  const a = yaw * RAD;
  const p = pitch * RAD;
  const R = [-Math.cos(a), Math.sin(a), 0];
  const U = [-Math.sin(a) * Math.sin(p), -Math.cos(a) * Math.sin(p), Math.cos(p)];
  const D = [Math.sin(a) * Math.cos(p), Math.cos(a) * Math.cos(p), Math.sin(p)];
  const L = vNorm(vAdd(vAdd(vMul(R, -0.55), vMul(U, 0.8)), vMul(D, 0.5)));
  const S = {
    mini, D, L, items: [], markers: {},
    P: (q) => [vDot(q, R), -vDot(q, U)],
    Z: (q) => vDot(q, D),
    add: (it) => {
      S.items.push({ layer: 1, z: 0, m: 0, ...it });
      return it;
    },
    mark: (id, q) => { S.markers[id] = q; },
  };
  return S;
}

const lit = (S, n, color) => {
  const k = vDot(n, S.L);
  return tone(color, k >= 0 ? k * 0.28 + 0.03 : k * 0.34);
};
const ptsT = (T, list) => list.map((p) => `${T.X(p)},${T.Y(p)}`).join(' ');

const HEX_FACES = [[0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 5, 4], [2, 3, 7, 6], [0, 1, 3, 2], [4, 5, 7, 6]];

/** Опукле тіло з 8 вершин (біт 1 — вісь a, біт 2 — вісь b, біт 4 — вісь c): видимі грані з освітленням. */
export function hexa(S, c8, color, o = {}) {
  const center = vAvg(c8);
  const faces = [];
  for (const f of HEX_FACES) {
    const q = f.map((i) => c8[i]);
    let n = vNorm(vCross(vSub(q[1], q[0]), vSub(q[3], q[0])));
    if (vDot(n, vSub(vAvg(q), center)) < 0) n = vMul(n, -1);
    if (vDot(n, S.D) > 0.015) faces.push({ p: q.map(S.P), fill: lit(S, n, color) });
  }
  const edge = o.edge || tone(color, -0.42);
  // soft — м'які обриси (тулуб людини): обведення кольором грані, заокруглені кути
  const sw = (T) => (T.mini ? T.grow : o.soft ? r1(o.soft * T.s) : 0.7);
  return S.add({
    pts: c8.map(S.P), m: o.soft ? o.soft / 2 : 0, z: S.Z(center) + (o.bias || 0), layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => faces.map((f) => el('polygon', {
      points: ptsT(T, f.p), fill: f.fill,
      stroke: T.mini || o.soft ? f.fill : edge,
      'stroke-width': sw(T),
      'stroke-opacity': T.mini || o.soft ? null : 0.38,
      'stroke-linejoin': 'round',
    })).join(''),
  });
}

/** Брусок за центром і трьома півосями. */
export function obox(S, c, ax, ay, az, color, o = {}) {
  const c8 = [];
  for (let i = 0; i < 8; i++) {
    c8.push(vAdd(vAdd(vAdd(c, vMul(ax, i & 1 ? 1 : -1)), vMul(ay, i & 2 ? 1 : -1)), vMul(az, i & 4 ? 1 : -1)));
  }
  return hexa(S, c8, color, o);
}

/** Брусок за двома кутами (осі — як у світу). */
export function box(S, lo, hi, color, o = {}) {
  const c = vLerp(lo, hi, 0.5);
  return obox(S, c, [(hi[0] - lo[0]) / 2, 0, 0], [0, (hi[1] - lo[1]) / 2, 0], [0, 0, (hi[2] - lo[2]) / 2], color, o);
}

/** Прямокутна труба/балка від a до b, перетин w (убік) × h (товщина). */
export function beam(S, a, b, w, h, color, o = {}) {
  const ab = vSub(b, a);
  const len = vLen(ab) || 1;
  const u = vMul(ab, 1 / len);
  let side = vCross(u, [0, 0, 1]);
  if (vLen(side) < 0.35) side = vCross(u, [0, 1, 0]);
  side = vNorm(side);
  const third = vNorm(vCross(side, u));
  const ext = o.ext ?? Math.min(w, h) / 2;
  return obox(S, vLerp(a, b, 0.5), vMul(u, len / 2 + ext), vMul(side, w / 2), vMul(third, h / 2), color, o);
}

/** Ламана з брусків. */
export function beams(S, list, w, h, color, o = {}) {
  for (let i = 0; i < list.length - 1; i++) beam(S, list[i], list[i + 1], w, h, color, o);
}

/** Кругла труба (ручки, троси, рами) — зі студійним бліком, без грубого чорного контуру. */
export function tube(S, q, w, color, o = {}) {
  const p = q.map(S.P);
  return S.add({
    pts: p, m: w / 2, z: (o.at ? S.Z(o.at) : q.reduce((m, x) => m + S.Z(x), 0) / q.length) + (o.bias || 0),
    layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => {
      const W = r1(Math.max(w * T.s * (T.mini ? 1.5 : 1), T.mini ? 2.2 : 1));
      const d = `M${p.map((x) => `${T.X(x)} ${T.Y(x)}`).join(' L')}`;
      let out = (o.edge === false || T.mini ? '' : path(d, r1(W + 0.9), o.edgeColor || tone(color, -0.42), { 'stroke-opacity': 0.36 }))
        + path(d, W, color);
      if (!T.mini && W >= 3.2 && o.shine !== false) {
        const shD = `M${p.map((x) => `${r1(T.X(x) + W * 0.16)} ${r1(T.Y(x) + W * 0.16)}`).join(' L')}`;
        out += path(shD, r1(W * 0.28), tone(color, -0.22), { 'stroke-opacity': 0.4 });
        const dx = -W * 0.2;
        const dy = -W * 0.18;
        const d2 = `M${p.map((x) => `${r1(T.X(x) + dx)} ${r1(T.Y(x) + dy)}`).join(' L')}`;
        out += path(d2, r1(W * 0.25), tone(color, 0.36), { 'stroke-opacity': 0.62 });
      }
      return out;
    },
  });
}

/** Конічна анатомічна ланка (від a шириною w1 до b шириною w2) зі студійною світлотінню. */
function taper3(S, a, b, w1, w2, color, o = {}) {
  const pa = S.P(a);
  const pb = S.P(b);
  return S.add({
    pts: [pa, pb], m: Math.max(w1, w2) / 2,
    z: (o.at ? S.Z(o.at) : (S.Z(a) + S.Z(b)) / 2) + (o.bias || 0),
    layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => {
      const A = [T.X(pa), T.Y(pa)];
      const B = [T.X(pb), T.Y(pb)];
      const R1 = (w1 * T.s) / 2;
      const R2 = (w2 * T.s) / 2;
      const dx = B[0] - A[0];
      const dy = B[1] - A[1];
      const l = Math.hypot(dx, dy);
      if (l < 0.8) return el('circle', { cx: r1(A[0]), cy: r1(A[1]), r: r1(Math.max(R1, R2)), fill: color });
      let nx = -dy / l;
      let ny = dx / l;
      if (ny > 0 || (Math.abs(ny) < 1e-3 && nx > 0)) { nx = -nx; ny = -ny; }
      const polyPts = (list) => list.map((pt) => `${r1(pt[0])},${r1(pt[1])}`).join(' ');
      const q = [
        [A[0] + nx * R1, A[1] + ny * R1],
        [B[0] + nx * R2, B[1] + ny * R2],
        [B[0] - nx * R2, B[1] - ny * R2],
        [A[0] - nx * R1, A[1] - ny * R1],
      ];
      const edge = tone(color, -0.4);
      const out = [
        el('circle', { cx: r1(A[0]), cy: r1(A[1]), r: r1(R1 + 0.35), fill: edge, 'fill-opacity': 0.24 }),
        el('circle', { cx: r1(B[0]), cy: r1(B[1]), r: r1(R2 + 0.35), fill: edge, 'fill-opacity': 0.24 }),
        el('polygon', { points: polyPts(q), fill: color, stroke: edge, 'stroke-width': 0.65, 'stroke-opacity': 0.22, 'stroke-linejoin': 'round' }),
        el('circle', { cx: r1(A[0]), cy: r1(A[1]), r: r1(R1), fill: color }),
        el('circle', { cx: r1(B[0]), cy: r1(B[1]), r: r1(R2), fill: color }),
      ];
      if (!T.mini && o.shine !== false && Math.max(R1, R2) > 2.2) {
        const a2 = [A[0] + dx * 0.08, A[1] + dy * 0.08];
        const b2 = [B[0] - dx * 0.08, B[1] - dy * 0.08];
        const shQ = [
          [a2[0] - nx * R1 * 0.24, a2[1] - ny * R1 * 0.24],
          [b2[0] - nx * R2 * 0.24, b2[1] - ny * R2 * 0.24],
          [b2[0] - nx * R2 * 0.88, b2[1] - ny * R2 * 0.88],
          [a2[0] - nx * R1 * 0.88, a2[1] - ny * R1 * 0.88],
        ];
        out.push(el('polygon', { points: polyPts(shQ), fill: tone(color, -0.18), 'fill-opacity': 0.24 }));
        const hlQ = [
          [a2[0] + nx * R1 * 0.72, a2[1] + ny * R1 * 0.72],
          [b2[0] + nx * R2 * 0.72, b2[1] + ny * R2 * 0.72],
          [b2[0] + nx * R2 * 0.26, b2[1] + ny * R2 * 0.26],
          [a2[0] + nx * R1 * 0.26, a2[1] + ny * R1 * 0.26],
        ];
        out.push(el('polygon', { points: polyPts(hlQ), fill: tone(color, 0.28), 'fill-opacity': 0.2 }));
      }
      return out.join('');
    },
  });
}

/** Диск (млинець, шків, поворотна платформа): нормаль n, радіус r, товщина thick. */
export function disc(S, c, n, r, color, o = {}) {
  let nn = vNorm(n);
  if (vDot(nn, S.D) < 0) nn = vMul(nn, -1);
  const e1 = vNorm(Math.abs(nn[2]) < 0.9 ? vCross(nn, [0, 0, 1]) : vCross(nn, [1, 0, 0]));
  const e2 = vCross(nn, e1);
  const N = 30;
  const th = o.thick ?? 3;
  const ring = (cc, rr) => Array.from({ length: N }, (_, i) => {
    const t = (i / N) * Math.PI * 2;
    return vAdd(cc, vAdd(vMul(e1, Math.cos(t) * rr), vMul(e2, Math.sin(t) * rr)));
  });
  const front = ring(c, r);
  const back = ring(vSub(c, vMul(nn, th)), r);
  const band = [];
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) / N) * Math.PI * 2;
    const m = vAdd(vMul(e1, Math.cos(t)), vMul(e2, Math.sin(t)));
    if (th > 0 && vDot(m, S.D) > -0.05) band.push([front[i], front[(i + 1) % N], back[(i + 1) % N], back[i]].map(S.P));
  }
  const fp = front.map(S.P);
  const inner = o.plate ? ring(vAdd(c, vMul(nn, 0.2)), r * 0.7).map(S.P) : null;
  const hub = o.plate ? ring(vAdd(c, vMul(nn, 0.4)), Math.max(2.4, r * 0.2)).map(S.P) : null;
  const side = tone(color, -0.38);
  return S.add({
    pts: [...fp, ...back.map(S.P)], z: S.Z(c) + (o.bias || 0), layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => band.map((q) => el('polygon', {
      points: ptsT(T, q), fill: side, stroke: side, 'stroke-width': T.mini ? T.grow : 0.6, 'stroke-linejoin': 'round',
    })).join('')
      + el('polygon', {
        points: ptsT(T, fp), fill: lit(S, nn, color), stroke: T.mini ? color : tone(color, -0.45),
        'stroke-width': T.mini ? T.grow : 0.7, 'stroke-opacity': T.mini ? null : 0.45, 'stroke-linejoin': 'round',
      })
      + (inner && !T.mini ? el('polygon', { points: ptsT(T, inner), fill: 'none', stroke: tone(color, 0.22), 'stroke-width': 1.1, 'stroke-opacity': 0.65 }) : '')
      + (hub ? el('polygon', { points: ptsT(T, hub), fill: P3.metal, stroke: tone(P3.metal, -0.4), 'stroke-width': T.mini ? 0.5 : 0.7, 'stroke-opacity': 0.6 }) : ''),
  });
}

/** Куля (голова, кисть, плече, ручка-фіксатор) зі студійним об'ємом. */
export function ball(S, c, r, color, o = {}) {
  const p = S.P(c);
  return S.add({
    pts: [p], m: r, z: S.Z(c) + (o.bias || 0), layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => {
      const cx = T.X(p);
      const cy = T.Y(p);
      const R = r1(r * T.s * (T.mini ? 1.3 : 1));
      let out = el('circle', {
        cx, cy, r: R, fill: color,
        stroke: o.edge === false || T.mini ? null : tone(color, -0.4),
        'stroke-width': o.edge === false || T.mini ? null : 0.65,
        'stroke-opacity': o.edge === false || T.mini ? null : 0.3,
      });
      if (!T.mini && o.shine !== false && R >= 3) {
        out += el('circle', { cx: r1(cx + R * 0.14), cy: r1(cy + R * 0.18), r: r1(R * 0.72), fill: tone(color, -0.18), 'fill-opacity': 0.22 })
          + el('circle', { cx: r1(cx - R * 0.28), cy: r1(cy - R * 0.3), r: r1(R * 0.4), fill: tone(color, 0.36), 'fill-opacity': 0.46 });
      }
      return out;
    },
  });
}

/** Плаский многокутник (тінь на підлозі, панель). */
export function flat(S, q, fill, o = {}) {
  const p = q.map(S.P);
  return S.add({
    pts: p, z: (o.at ? S.Z(o.at) : S.Z(vAvg(q))) + (o.bias || 0), layer: o.layer ?? 1, kind: o.kind,
    svg: (T) => el('polygon', {
      points: ptsT(T, p), fill, stroke: o.stroke || null, 'stroke-width': o.stroke ? 0.7 : null,
      'stroke-opacity': o.stroke ? 0.45 : null, 'stroke-linejoin': 'round',
    }),
  });
}

/** М'яка студійна тінь під тренажером (подвійний розмитий еліпс на підлозі). */
export function floorShadow(S, cx, cy, rx, ry) {
  const ring = (kx, ky) => Array.from({ length: 28 }, (_, i) => {
    const t = (i / 28) * Math.PI * 2;
    return [cx + Math.cos(t) * rx * kx, cy + Math.sin(t) * ry * ky, 0];
  });
  const outer = ring(1.06, 1.06).map(S.P);
  const inner = ring(0.74, 0.74).map(S.P);
  return S.add({
    pts: outer, z: S.Z([cx, cy, 0]), layer: 0,
    svg: (T) => (T.mini
      ? el('polygon', { points: ptsT(T, outer), fill: P3.floor })
      : el('polygon', { points: ptsT(T, outer), fill: '#182430', 'fill-opacity': 0.09, filter: T.shadow })
        + el('polygon', { points: ptsT(T, inner), fill: '#182430', 'fill-opacity': 0.08, filter: T.shadow })),
  });
}

/** Трос — тонка лінія. */
export function cable(S, a, b) {
  const p = [S.P(a), S.P(b)];
  return S.add({
    pts: p, z: (S.Z(a) + S.Z(b)) / 2, kind: 'detail',
    svg: (T) => el('line', {
      x1: T.X(p[0]), y1: T.Y(p[0]), x2: T.X(p[1]), y2: T.Y(p[1]), stroke: P3.cable, 'stroke-width': 1.4,
    }),
  });
}

/** Стійка з вагою: графітовий корпус і сірі панелі на видимих бічних гранях. */
export function tower(S, lo, hi, panel = P3.panel) {
  box(S, lo, hi, FR);
  const inset = 5;
  const faces = [
    { n: [1, 0, 0], q: (e) => [[hi[0] + e, lo[1] + inset, lo[2] + 14], [hi[0] + e, hi[1] - inset, lo[2] + 14], [hi[0] + e, hi[1] - inset, hi[2] - inset], [hi[0] + e, lo[1] + inset, hi[2] - inset]] },
    { n: [-1, 0, 0], q: (e) => [[lo[0] - e, lo[1] + inset, lo[2] + 14], [lo[0] - e, hi[1] - inset, lo[2] + 14], [lo[0] - e, hi[1] - inset, hi[2] - inset], [lo[0] - e, lo[1] + inset, hi[2] - inset]] },
    { n: [0, 1, 0], q: (e) => [[lo[0] + inset, hi[1] + e, lo[2] + 14], [hi[0] - inset, hi[1] + e, lo[2] + 14], [hi[0] - inset, hi[1] + e, hi[2] - inset], [lo[0] + inset, hi[1] + e, hi[2] - inset]] },
    { n: [0, -1, 0], q: (e) => [[lo[0] + inset, lo[1] - e, lo[2] + 14], [hi[0] - inset, lo[1] - e, lo[2] + 14], [hi[0] - inset, lo[1] - e, hi[2] - inset], [lo[0] + inset, lo[1] - e, hi[2] - inset]] },
  ];
  for (const f of faces) {
    if (vDot(f.n, S.D) <= 0.05) continue;
    const q = f.q(0.4);
    flat(S, q, lit(S, f.n, panel), { stroke: tone(panel, -0.35), bias: 0.6 });
    // проріз з направляючою і плитками стека — деталь (у значку не потрібна)
    const bot = vLerp(vLerp(q[0], q[1], 0.5), vLerp(q[3], q[2], 0.5), 0.12);
    const top = vLerp(vLerp(q[0], q[1], 0.5), vLerp(q[3], q[2], 0.5), 0.86);
    const p = [S.P(bot), S.P(top)];
    const plates = 8;
    const plines = [];
    for (let i = 0; i < plates; i++) {
      const t = 0.16 + (i / (plates - 1)) * 0.66;
      const l = vLerp(q[0], q[3], t);
      const r = vLerp(q[1], q[2], t);
      plines.push([S.P(vLerp(l, r, 0.16)), S.P(vLerp(l, r, 0.84))]);
    }
    S.add({
      pts: p, z: S.Z(vAvg(q)) + 0.8, kind: 'detail',
      svg: (T) => plines.map(([a, b]) => el('line', {
        x1: T.X(a), y1: T.Y(a), x2: T.X(b), y2: T.Y(b),
        stroke: tone(panel, -0.35), 'stroke-width': 1.2, 'stroke-opacity': 0.65,
      })).join('')
        + el('line', { x1: T.X(p[0]), y1: T.Y(p[0]), x2: T.X(p[1]), y2: T.Y(p[1]), stroke: tone(panel, -0.58), 'stroke-width': 2.2, 'stroke-linecap': 'round' }),
    });
  }
}

/** Млинець на втулці: c — центр, axis — напрям втулки назовні (одиничний). */
export function plateOn(S, c, axis, r, color = P3.plate) {
  tube(S, [vSub(c, vMul(axis, 7)), vAdd(c, vMul(axis, 9))], 4.5, P3.metal);
  disc(S, c, axis, r, color, { thick: 4, plate: true });
}

/** Ручка (гумовий хват). */
export const grip = (S, q, o = {}) => tube(S, q, o.w ?? 4.6, P3.rubber, o);

/**
 * Сидіння на стійці з фіксатором (шпилька збоку) — регулювання висоти.
 * c — центр подушки [x, y], top — висота верху подушки; повертає точку фіксатора (для мітки).
 */
export function seatOnPost(S, { x = 0, y = 0, top = 46, w = 38, d = 36, color = P3.pad, pin = true }) {
  box(S, [x - 5, y - 5, 2], [x + 5, y + 5, 26], FR);
  box(S, [x - 3.4, y - 3.4, 24], [x + 3.4, y + 3.4, top - 6], P3.metal);
  box(S, [x - w / 2, y - d / 2, top - 7], [x + w / 2, y + d / 2, top], color);
  const knob = [x + 8.5, y + 3, 18];
  if (pin) {
    tube(S, [[x + 4, y + 3, 18], knob], 2.4, P3.metal, { kind: 'detail' });
    ball(S, knob, 3, P3.pin, { kind: 'detail' });
  }
  return knob;
}

/** Інверсна кінематика двох ланок: суглоб між a і b, зігнутий у бік pole. */
function ik(a, b, l1, l2, pole) {
  const ab = vSub(b, a);
  const d = Math.max(0.1, Math.min(vLen(ab), l1 + l2 - 0.01));
  const u = vNorm(ab);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const q = vNorm(vSub(pole, vMul(u, vDot(pole, u))));
  return vAdd(vAdd(a, vMul(u, x)), vMul(q, h));
}

/**
 * Людина (у значку не малюється). Обидві сторони будуються однаково — поза симетрична.
 * o: pelvis — центр таза; face — куди дивиться (горизонтально); lean — нахил тулуба вперед (−назад);
 *    hand(s), ankle(s) — точки кистей і кісточок (s = 1 праворуч, x > 0); elbowPole(s), kneePole(s) —
 *    куди згинаються лікті й коліна; elbow(s)/knee(s) — задати суглоб явно; toe(s) — напрям стопи.
 */
export function human(S, o) {
  const up = [0, 0, 1];
  const f = vNorm(o.face || [0, 1, 0]);
  let right = vNorm(vCross(f, up));
  if (right[0] < 0) right = vMul(right, -1);   // s = 1 завжди з боку x > 0
  const t = vNorm(vAdd(up, vMul(f, o.lean || 0)));
  const fwd = vNorm(vCross(t, vNorm(vCross(f, up))));
  const pel = o.pelvis;
  const at = (k) => vAdd(pel, vMul(t, k));
  const chest = at(46);
  const neckBase = at(49);
  const head = vAdd(at(64), vMul(fwd, 1.5));
  const kind = 'person';
  const torsoCenter = at(22);
  const zTorso = S.Z(torsoCenter);
  const shade = (q, color) => (S.Z(q) < zTorso - 6 ? tone(color, -0.16) : color);

  // таз (штани) і атлетичний V-подібний тулуб (футболка) — м'які обриси
  const corner = (base, hw, hd, i) => vAdd(vAdd(base, vMul(right, i & 1 ? hw : -hw)), vMul(fwd, i & 2 ? hd : -hd));
  const hexOf = (b0, b1, w0, w1, d0, d1) => Array.from({ length: 8 }, (_, i) => (i & 4 ? corner(b1, w1, d1, i) : corner(b0, w0, d0, i)));
  hexa(S, hexOf(at(-6), at(10), 12.2, 12.6, 8.8, 8.8), P3.pants, { kind, soft: 4 });
  hexa(S, hexOf(at(7), at(47), 12.4, 16.4, 8.4, 9.2), P3.shirt, { kind, bias: 0.5, soft: 4.5 });

  for (const s of [1, -1]) {
    const side = vMul(right, s);
    const sh = vAdd(vAdd(chest, vMul(side, 16.2)), vMul(t, -2.2));
    const hip = vAdd(pel, vMul(side, 8.6));
    const hand = o.hand(s);
    const ankle = o.ankle(s);
    const elbow = o.elbow ? o.elbow(s) : ik(sh, hand, 28, 27, o.elbowPole ? o.elbowPole(s) : [s, 0, -1]);
    const knee = o.knee ? o.knee(s) : ik(hip, ankle, 45, 44, o.kneePole ? o.kneePole(s) : [0, 0.4, 1]);
    const toeDir = vNorm(o.toe ? o.toe(s) : f);
    const toe = vAdd(ankle, vMul(toeDir, 15));
    // ноги: конічні стегно й гомілка, світлі кросівки з темною підошвою
    taper3(S, hip, knee, 15.2, 10.8, shade(vLerp(hip, knee, 0.5), P3.pants), { kind });
    taper3(S, knee, ankle, 10.6, 6.8, shade(vLerp(knee, ankle, 0.5), P3.pants), { kind });
    const heel = vSub(ankle, vMul(toeDir, 3));
    taper3(S, vAdd(heel, [0, 0, -1.6]), vAdd(toe, [0, 0, -1.6]), 8.0, 6.8, '#22282e', { kind, shine: false });
    taper3(S, heel, toe, 8.2, 6.6, shade(ankle, P3.shoe), { kind, shine: false });
    // руки: округла дельта, короткий рукав, конічні плече й передпліччя, кисть
    const sleeve = vLerp(sh, elbow, 0.42);
    const shCol = shade(sh, P3.shirt);
    ball(S, sh, 5.6, shCol, { kind, edge: false, shine: false, bias: 0.3 });
    taper3(S, sh, sleeve, 11.0, 9.2, shCol, { kind, bias: 0.4 });
    taper3(S, sleeve, elbow, 8.8, 7.6, shade(elbow, P3.skin), { kind });
    taper3(S, elbow, hand, 7.6, 5.4, shade(vLerp(elbow, hand, 0.5), P3.skin), { kind });
    ball(S, hand, 4.3, shade(hand, P3.skin), { kind, bias: 2 });
  }
  // шия і скульптурна голова (волосся ззаду — видно, куди дивиться людина)
  taper3(S, neckBase, at(57.5), 8.6, 7.4, P3.skin, { kind, shine: false });
  ball(S, vAdd(vAdd(head, vMul(fwd, -2.5)), vMul(t, 1.7)), 10.6, P3.hair, { kind, edge: false });
  ball(S, vAdd(head, vMul(fwd, 1.2)), 9.6, P3.skin, { kind, bias: 0.2 });
}

/**
 * Малюнок сцени: SVG і мітки. Повний — 360 у ширину; значок (mini) — 120×100 без людини й дрібниць.
 */
export function renderScene(S, label, { maxH = 340, id: givenId = null } = {}) {
  const mini = S.mini;
  const sid = givenId || S.id || activeSchemeId;
  const items = S.items.filter((it) => !(mini && (it.kind === 'person' || it.kind === 'detail')));
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const it of items) {
    for (const p of it.pts) {
      x0 = Math.min(x0, p[0] - it.m);
      y0 = Math.min(y0, p[1] - it.m);
      x1 = Math.max(x1, p[0] + it.m);
      y1 = Math.max(y1, p[1] + it.m);
    }
  }
  const bw = Math.max(1, x1 - x0);
  const bh = Math.max(1, y1 - y0);
  const Wd = mini ? 120 : 360;
  const pad = mini ? 4 : 14;
  const Hmax = mini ? 100 : maxH;
  const s = Math.min(mini ? 10 : 1.75, (Wd - 2 * pad) / bw, (Hmax - 2 * pad) / bh);
  const H = mini ? 100 : Math.round(bh * s + 2 * pad);
  const ox = (Wd - bw * s) / 2;
  const oy = (H - bh * s) / 2;
  const shadow = !mini && sid ? `url(#${sid}-sh)` : null;
  const T = {
    X: (p) => r1((p[0] - x0) * s + ox), Y: (p) => r1((p[1] - y0) * s + oy), s, mini, grow: mini ? 2.2 : 0, shadow,
  };
  const sorted = items.map((it, i) => ({ it, i }))
    .sort((a, b) => (a.it.layer - b.it.layer) || (a.it.z - b.it.z) || (a.i - b.i))
    .map((x) => x.it);
  const body = sorted.map((it) => (it.kind === 'person' ? `<g class="sc-person">${it.svg(T)}</g>` : it.svg(T))).join('');
  const studioBg = !mini && sid
    ? `<defs>`
      + `<linearGradient id="${sid}-bg" x1="0" y1="0" x2="0" y2="1">`
      + '<stop offset="0" stop-color="#ffffff"/><stop offset="0.62" stop-color="#f4f7fa"/><stop offset="1" stop-color="#e8eef3"/></linearGradient>'
      + `<radialGradient id="${sid}-spot" cx="24%" cy="18%" r="72%">`
      + '<stop offset="0" stop-color="#ffffff" stop-opacity="0.9"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient>'
      + `<filter id="${sid}-sh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>`
      + `</defs>`
      + el('rect', { x: 0, y: 0, width: Wd, height: H, rx: 16, fill: `url(#${sid}-bg)` })
      + el('rect', { x: 0, y: 0, width: Wd, height: H, rx: 16, fill: `url(#${sid}-spot)` })
    : el('rect', { x: 0, y: 0, width: Wd, height: H, rx: 16, fill: P3.bg });
  const head = mini
    ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd} ${H}" class="scheme-mini" aria-hidden="true">`
    : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd} ${H}" class="scheme-svg scheme-art" role="img" aria-label="${esc(label)}">`
      + studioBg;
  const markers = {};
  for (const [id, q] of Object.entries(S.markers)) {
    const p = S.P(q);
    markers[id] = { x: T.X(p), y: T.Y(p) };
  }
  return { svg: `${head}${body}</svg>`, markers };
}

/**
 * Модуль схеми нового контракту. build(exerciseId, mini, values) → {svg, markers} (renderScene).
 * USES — id регулювань, від вибраних значень яких залежить повний малюнок (F6: каретка кросовера);
 * build отримує лише їх ({} для значка і для модулів без USES). Малюнок і мітки кешуються на
 * вправу і ці значення.
 */
export function artModule({ id, ADJUSTMENTS = [], HINTS = {}, PICKERS = {}, USES = [], build }) {
  const cache = new Map();
  const get = (exerciseId, mini, values) => {
    const used = {};
    if (!mini && values) for (const k of USES) if (values[k] !== undefined && values[k] !== null) used[k] = values[k];
    const key = `${exerciseId}|${mini ? 1 : 0}|${USES.map((k) => String(used[k] ?? '')).join('|')}`;
    if (!cache.has(key)) {
      const prev = activeSchemeId;
      activeSchemeId = id;
      try {
        cache.set(key, build(exerciseId ?? null, !!mini, used));
      } finally {
        activeSchemeId = prev;
      }
    }
    return cache.get(key);
  };
  return {
    id, ADJUSTMENTS, HINTS, PICKERS,
    art: ({ exerciseId = null, mini = false, values = null } = {}) => get(exerciseId, mini, values).svg,
    MARKERS: (exerciseId, values = null) => get(exerciseId ?? null, false, values).markers,
  };
}

// ======================================================================
// PICKERS — наочність у вікні вибору (тут можна й підписи)
// ======================================================================
const ACC = C.accent;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
function pickerSvg(w, h, label, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="picker-svg" role="img"`
    + ` aria-label="${esc(label)}" font-family="${FONT}">${el('rect', { x: 0, y: 0, width: w, height: h, fill: P3.bg })}${inner}</svg>`;
}
/** Кнопка вибору: data-pick і клас is-on для вибраного. */
const pickG = (value, on, label, inner) => el('g', { 'data-pick': value, class: on ? 'pk is-on' : 'pk', 'aria-label': label },
  el('title', {}, esc(label)) + inner);
const fit = (s, room, max) => r1(Math.max(10, Math.min(max, room / (String(s).length * 0.58))));

export const SEAT_HINTS = { seat: { first: 'найнижче', last: 'найвище' } };
export const ROLLER_HINTS = { roller: { first: 'найнижче', last: 'найвище' } };

/**
 * Висота на стійці з отворами: kind 'seat' — подушка сидіння, 'roller' — притискний валік над стегном.
 * Праворуч — рядки 1…N (N угорі) з поясненням крайніх.
 */
export function heightPicker(kind, hints) {
  return (value, adj) => {
    const n = Math.max(1, Math.min(12, Number(adj.count) || 5));
    const h = hints[adj.id] || { first: 'найнижче', last: 'найвище' };
    const sel = Number(value) >= 1 && Number(value) <= n && Number.isInteger(Number(value)) ? Number(value) : null;
    const W = 330;
    const H = 230;
    const rowH = Math.min(38, 196 / n);
    const yOf = (k) => 16 + (n - k) * rowH + rowH / 2;
    const out = [];
    const px = 84;
    // стійка з отворами
    out.push(el('rect', { x: px - 7, y: yOf(n) - 16, width: 14, height: H - yOf(n) + 6, rx: 3, fill: P3.metal, stroke: tone(P3.metal, -0.45) }));
    out.push(el('rect', { x: px - 12, y: H - 46, width: 24, height: 40, rx: 4, fill: FR }));
    out.push(el('rect', { x: 24, y: H - 10, width: 130, height: 6, rx: 3, fill: FR }));
    for (let k = 1; k <= n; k++) {
      out.push(el('circle', { cx: px, cy: yOf(k), r: 3.6, fill: sel === k ? P3.pin : '#59636a' }));
    }
    const at = sel ? yOf(sel) : yOf((n + 1) / 2);
    const ghost = sel ? 1 : 0.35;
    if (kind === 'seat') {
      out.push(el('rect', { x: 30, y: at - 30, width: 108, height: 18, rx: 9, fill: P3.pad, opacity: ghost }));
      out.push(el('rect', { x: px - 4, y: at - 14, width: 8, height: 14, fill: tone(P3.metal, -0.2), opacity: ghost }));
    } else {
      // стегно сидячої людини і валік над ним
      out.push(el('rect', { x: 26, y: H - 64, width: 120, height: 22, rx: 11, fill: P3.pants, opacity: 0.85 }));
      out.push(el('rect', { x: px - 4, y: at, width: 8, height: 14, fill: tone(P3.metal, -0.2), opacity: ghost }));
      out.push(el('circle', { cx: px, cy: at - 13, r: 13, fill: P3.pad, opacity: ghost }));
    }
    if (sel) {
      out.push(el('circle', { cx: px + 13, cy: yOf(sel), r: 4.5, fill: P3.pin, stroke: '#8f2525' }));
      out.push(el('line', { x1: px + 20, y1: yOf(sel), x2: 168, y2: yOf(sel), stroke: ACC, 'stroke-width': 2 }));
    }
    for (let k = 1; k <= n; k++) {
      const on = sel === k;
      const y = yOf(k);
      const word = k === 1 ? h.first : k === n ? h.last : '';
      out.push(pickG(k, on, `${k}${word ? ` — ${word}` : ''}`,
        el('rect', { x: 170, y: r1(y - rowH / 2 + 3), width: 150, height: r1(rowH - 6), rx: 10, fill: on ? ACC : '#ffffff', stroke: on ? ACC : '#c5cdc9', 'stroke-width': 1.5 })
        + text(190, r1(y + 6), k, { 'font-size': r1(Math.min(18, rowH * 0.55)), 'font-weight': 800, 'text-anchor': 'middle', fill: on ? '#ffffff' : C.ink })
        + (word ? text(208, r1(y + 5), word, { 'font-size': r1(Math.min(14, rowH * 0.42)), fill: on ? '#dbe8f5' : C.muted }) : '')));
    }
    return pickerSvg(W, H, `${adj.label}: позиції 1…${n}`, out.join(''));
  };
}

/** 5 ручок блоку малюнками (gym/my-photos/ruchky-stiyka.png). */
export function handlePicker(value, adj) {
  const opts = (adj.options || []).filter((o) => !o.deleted);
  const cols = 3;
  const cw = 100;
  const ch = 92;
  const rows = Math.ceil(opts.length / cols);
  const W = 330;
  const H = rows * (ch + 8) + 8;
  const out = opts.map((o, i) => {
    const on = value === o.id;
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, opts.length - row * cols);
    const x = r1((W - inRow * cw - (inRow - 1) * 10) / 2 + (i % cols) * (cw + 10));
    const y = 8 + row * (ch + 8);
    const art = handleArt(o.id);
    return pickG(o.id, on, `${adj.label}: ${o.label}`,
      el('rect', { x, y, width: cw, height: ch, rx: 12, fill: on ? '#e7f0fa' : '#ffffff', stroke: on ? ACC : '#c5cdc9', 'stroke-width': on ? 3 : 1.5 })
      + (art ? `<svg x="${x + 8}" y="${y + 4}" width="${cw - 16}" height="56" viewBox="0 0 120 80" data-handle="${esc(o.id)}">${art}</svg>` : '')
      + text(r1(x + cw / 2), y + ch - 12, o.label, {
        'font-size': fit(o.label, cw - 10, 12.5), 'font-weight': on ? 800 : 600, 'text-anchor': 'middle', fill: on ? ACC : C.ink,
      }));
  });
  return pickerSvg(W, H, `${adj.label}: яку ручку чіпляти на карабін`, out.join(''));
}

// ======================================================================
// Спільні частини тренажерів
// ======================================================================
const SEAT_TOP = 46;

/** Рама-основа: поздовжні бруски на підлозі й поперечки. */
function baseFrame(S, { x = 40, y0 = -55, y1 = 50, cross = [], mid = null }) {
  for (const s of [-1, 1]) beam(S, [s * x, y0, 3], [s * x, y1, 3], 7, 6, FR);
  for (const y of cross) beam(S, [-x, y, 3], [x, y, 3], 7, 6, FR);
  if (mid) beam(S, [0, mid[0], 3], [0, mid[1], 3], 7, 6, FR);
}

/** Сидить обличчям уперед (+y): стопи на підлозі. */
const seatedLegs = (y = 44, w = 17) => ({ ankle: (s) => [s * w, y, 9], kneePole: () => [0, 0.35, 1] });

// ======================================================================
// №2 «Жим у тренажері» (груди, диски) — фото gym/my-photos/zhym-u-trenazheri-*.png і сайту 02:
// сидиш обличчям уперед, помаранчеві важелі від осі вгорі позаду заходять згори, ручки біля грудей,
// млинці на кінцях важелів; жим уперед-угору по дузі. Регулювання: висота сидіння.
// ======================================================================
const plateChestPress = artModule({
  id: 'plate-chest-press',
  ADJUSTMENTS: ['seat'],
  HINTS: SEAT_HINTS,
  PICKERS: { seat: heightPicker('seat', SEAT_HINTS) },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/plate-chest-press.webp', 'Тренажер «Жим у тренажері»: сидячи, ручки біля грудей — жим уперед', { seat: { x: 198, y: 211 } });
    const S = scene3d({ yaw: 28, pitch: 24, mini });
    floorShadow(S, 0, -4, 82, 74);
    baseFrame(S, { x: 42, y0: -62, y1: 54, cross: [-58, 48], mid: [-58, 0] });
    for (const s of [-1, 1]) beam(S, [s * 42, -58, 2], [s * 44, -50, 174], 8, 8, FR);
    beam(S, [-48, -50, 174], [48, -50, 174], 8, 8, FR);
    // спинка (трохи відхилена)
    beam(S, [0, -56, 5], [0, -40, 118], 7, 7, FR);
    beam(S, [0, -26, 56], [0, -34, 128], 36, 8, P3.pad);
    S.mark('seat', seatOnPost(S, { top: SEAT_TOP }));
    for (const s of [-1, 1]) {
      // вісь угорі позаду, важіль уперед і вниз до ручки
      box(S, [s * 44 - 5, -55, 166], [s * 44 + 5, -45, 178], FR);
      beams(S, [[s * 47, -48, 170], [s * 50, 2, 160], [s * 46, 27, 118]], 7, 6, P3.orange);
      beam(S, [s * 46, 27, 116], [s * 40, 27, 115], 5, 5, P3.orange);
      grip(S, [[s * 40, 27, 94], [s * 40, 28, 116]]);
      plateOn(S, [s * 59, 8, 152], [s, 0, 0], 21);
    }
    human(S, {
      pelvis: [0, -6, SEAT_TOP + 9], lean: -0.14,
      hand: (s) => [s * 40, 27, 104],
      elbowPole: (s) => [s, -0.4, -0.7],
      ...seatedLegs(46, 19),
    });
    return renderScene(S, 'Тренажер «Жим у тренажері»: сидячи, ручки біля грудей — жим уперед');
  },
});

// ======================================================================
// №12 Відведення рук сидячи (ARP) — фото gym/my-photos/vidvedennya-ruk-*.png і сайту 12:
// стійка з вагою позаду, помаранчеві важелі від осей позаду плечей, подушки під лікті;
// руки (лікті) йдуть у сторони вгору. Регулювання — лише висота сидіння.
// ======================================================================
const lateralRaise = artModule({
  id: 'lateral-raise',
  ADJUSTMENTS: ['seat'],
  HINTS: SEAT_HINTS,
  PICKERS: { seat: heightPicker('seat', SEAT_HINTS) },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/lateral-raise.webp', 'Тренажер «Відведення рук сидячи»: лікті на подушках важелів ідуть у сторони вгору', { seat: { x: 126, y: 204 } });
    const S = scene3d({ yaw: 24, pitch: 24, mini });
    floorShadow(S, 0, -30, 80, 72);
    baseFrame(S, { x: 34, y0: -96, y1: 40, cross: [34], mid: [-70, 0] });
    tower(S, [-30, -100, 0], [30, -68, 150], P3.panelArp);
    // спинка на стійці
    beam(S, [0, -66, 70], [0, -32, 70], 7, 7, FR);
    beam(S, [0, -28, 58], [0, -30, 116], 34, 8, P3.pad);
    // кронштейн осей важелів на рівні плечей
    beam(S, [-26, -60, 108], [26, -60, 108], 8, 8, FR);
    beam(S, [0, -68, 108], [0, -60, 108], 8, 8, FR);
    S.mark('seat', seatOnPost(S, { top: SEAT_TOP }));
    const sh = (s) => [s * 16, -8, 101];
    const a = 46 * RAD;
    const elbow = (s) => vAdd(sh(s), [s * Math.sin(a) * 28, 0, -Math.cos(a) * 28]);
    const hand = (s) => vAdd(elbow(s), [s * 2, 25, 3]);
    for (const s of [-1, 1]) {
      const pivot = [s * 20, -48, 104];
      beam(S, [s * 20, -60, 104], pivot, 6, 6, FR);
      disc(S, pivot, [0, 1, 0], 9, P3.orange, { thick: 4 });
      // важіль паралельно плечу позаду, далі вперед до подушки під лікоть і ручки
      const low = vAdd(pivot, [s * Math.sin(a) * 30, 0, -Math.cos(a) * 30]);
      beams(S, [pivot, low, vAdd(elbow(s), [s * 8, -4, 0])], 7, 6, P3.orange);
      obox(S, vAdd(elbow(s), [s * 8, -2, 1]), [s * 3, 0, 0], [0, 11, 0], [0, 0, 6.5], P3.pad);
      beam(S, vAdd(elbow(s), [s * 8, 8, 0]), vAdd(hand(s), [s * 6, 0, -3]), 5, 5, P3.orange);
      grip(S, [vAdd(hand(s), [s * 1, 0, -8]), vAdd(hand(s), [s * 1, 0, 8])]);
    }
    human(S, {
      pelvis: [0, -8, SEAT_TOP + 9],
      hand, elbow,
      ...seatedLegs(42, 18),
    });
    return renderScene(S, 'Тренажер «Відведення рук сидячи»: лікті на подушках важелів ідуть у сторони вгору');
  },
});

// ======================================================================
// Ручка буквою Г (№14 жим сидячи, №21 вертикальна тяга) — фото gym/my-photos/zhym-sydyachy-ruchka-g.png,
// vertykalna-tyaga-zal.png: від важеля ручка йде горизонтально всередину, на куті — вниз.
// «Прямий» (pos-1) — за горизонтальну частину, долоні вперед; «Під 90°» (pos-2) — за вертикальну,
// долоні одна до одної. Вікно вибору: ручка-Г крупно, дві кольорові зони, на вибраній — кисть.
// ======================================================================
const L_ZONES = {
  'pos-1': { d: 'M272 98 L140 98', color: '#1c7ed6', how: 'долоні вперед' },
  'pos-2': { d: 'M106 132 L106 176', color: '#ae3ec9', how: 'долоні одна до одної' },
};
const L_HANDLE = 'M300 98 L130 98 Q106 98 106 122 L106 182';
const SKIN_P = P3.skin;
const SKIN_D = tone(P3.skin, -0.28);

/** Передпліччя — кругла ланка від кисті (a) до краю малюнка (b). */
const forearm = (ax, ay, bx, by) => path(`M${ax} ${ay} L${bx} ${by}`, 27, SKIN_D) + path(`M${ax} ${ay} L${bx} ${by}`, 23, tone(P3.skin, -0.06));

/** Кисть на горизонтальній частині (долоні вперед — видно тильний бік і кісточки). */
function fistOnBar(cx, cy) {
  return forearm(cx, cy + 8, cx + 4, 190)
    + el('rect', { x: cx - 25, y: cy - 17, width: 50, height: 34, rx: 11, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 2 })
    + [-12.5, 0, 12.5].map((dx) => el('line', { x1: cx + dx, y1: cy - 15, x2: cx + dx, y2: cy - 3, stroke: SKIN_D, 'stroke-width': 2, 'stroke-linecap': 'round' })).join('')
    + el('ellipse', { cx: cx - 22, cy: cy + 9, rx: 8, ry: 6, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 1.6 });
}
/** Кисть на вертикальній частині (долоні одна до одної — пальці обхоплюють ручку збоку). */
function fistOnPost(cx, cy) {
  return forearm(cx + 6, cy + 4, cx + 70, cy + 38)
    + el('rect', { x: cx - 17, y: cy - 24, width: 34, height: 48, rx: 11, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 2 })
    + [-11, 0, 11].map((dy) => el('line', { x1: cx - 15, y1: cy + dy, x2: cx - 4, y2: cy + dy, stroke: SKIN_D, 'stroke-width': 2, 'stroke-linecap': 'round' })).join('')
    + el('ellipse', { cx: cx + 2, cy: cy - 25, rx: 7, ry: 6, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 1.6 });
}

/** PICKER «Хват» для ручки-Г; plate — колір млинця на важелі. */
function lGripPicker(plate) {
  return (value, adj) => {
    const opts = (adj.options || []).filter((o) => !o.deleted);
    const sel = opts.find((o) => o.id === value) || null;
    const pic = [];
    const out = [];
    // важіль з млинцем і кронштейн ручки
    pic.push(el('circle', { cx: 326, cy: 38, r: 30, fill: plate, stroke: tone(plate, -0.45), 'stroke-width': 2 })
      + el('circle', { cx: 326, cy: 38, r: 20, fill: 'none', stroke: tone(plate, 0.18), 'stroke-width': 2 })
      + el('circle', { cx: 326, cy: 38, r: 7, fill: P3.metal, stroke: tone(P3.metal, -0.45) }));
    pic.push(el('rect', { x: 132, y: 24, width: 196, height: 28, rx: 14, fill: P3.orange, stroke: tone(P3.orange, -0.4), 'stroke-width': 1.5 })
      + el('rect', { x: 140, y: 42, width: 180, height: 7, rx: 3.5, fill: tone(P3.orange, -0.18) }));
    pic.push(el('rect', { x: 278, y: 46, width: 16, height: 46, rx: 3, fill: FR }));
    // ручка-Г (гума), торець металевий
    pic.push(path(L_HANDLE, 23, tone(P3.rubber, -0.3)) + path(L_HANDLE, 19, P3.rubber)
      + path('M286 92 L134 92', 3, tone(P3.rubber, 0.35), { opacity: 0.8 })
      + el('rect', { x: 94, y: 180, width: 24, height: 9, rx: 3, fill: P3.metal, stroke: tone(P3.metal, -0.45) }));
    // дві зони хвату — кожна кнопка; обидві підсвічені, вибрана — яскраво й з кистю
    for (const o of opts) {
      const z = L_ZONES[o.id];
      if (!z) continue;
      const on = !!sel && sel.id === o.id;
      pic.push(el('g', { 'data-pick': o.id, 'data-grip-zone': o.id, class: on ? 'pk is-on' : 'pk', 'aria-label': `${adj.label}: ${o.label}` },
        el('title', {}, esc(`${o.label} — ${z.how}`))
        + path(z.d, 44, z.color, { opacity: on ? 0.3 : 0.14 })
        + path(z.d, on ? 10 : 7, z.color, { opacity: on || !sel ? 1 : 0.5 })));
    }
    if (sel && sel.id === 'pos-1') pic.push(fistOnBar(206, 98));
    if (sel && sel.id === 'pos-2') pic.push(fistOnPost(106, 152));
    out.push(el('g', { transform: 'translate(-24 0)' }, pic.join('')));
    out.push(...gripButtons(opts, sel, adj, L_ZONES));
    return pickerSvg(360, 262, `${adj.label}: ручка буквою Г — за яку частину брати`, out.join(''));
  };
}

/** Назви варіантів хвату і як тримати — під малюнком, кнопками (y 200…254). */
function gripButtons(opts, sel, adj, zones) {
  const gap = 8;
  const n = Math.max(1, opts.length);
  const w = (340 - gap * (n - 1)) / n;
  return opts.map((o, i) => {
    const on = !!sel && sel.id === o.id;
    const z = zones[o.id];
    const color = z ? z.color : ACC;
    const x = r1(10 + i * (w + gap));
    return el('g', { 'data-pick': o.id, class: on ? 'pk is-on' : 'pk', 'aria-label': `${adj.label}: ${o.label}` },
      el('title', {}, esc(z ? `${o.label} — ${z.how}` : o.label))
      + el('rect', { x, y: 200, width: r1(w), height: 54, rx: 14, fill: on ? color : '#ffffff', stroke: color, 'stroke-width': on ? 3 : 2 })
      + el('circle', { cx: x + 18, cy: 220, r: 8, fill: on ? '#ffffff' : color })
      + text(x + 32, 225.5, o.label, { 'font-size': fit(o.label, w - 40, 16), 'font-weight': on ? 800 : 700, fill: on ? '#ffffff' : C.ink })
      + (z ? text(x + 12, 245, z.how, { 'font-size': fit(z.how, w - 20, 12.5), fill: on ? '#ffffff' : C.muted }) : ''));
  });
}

// Ручка буквою L (№14, правка четвертої черги — gym/my-photos/ruchka-g-pravka-4.png): важіль на всю
// ширину вгорі (млинець праворуч), від лівого кінця важеля ручка йде вниз, унизу — вправо.
// «Під 90°» (pos-2) — вертикальна частина, «Прямий» (pos-1) — нижня горизонтальна.
const LL_X = 44;            // вертикальна частина під лівим кінцем важеля
const LL_Y = 164;           // нижня горизонтальна частина
const LL_ZONES = {
  'pos-1': { d: `M86 ${LL_Y} L218 ${LL_Y}`, color: L_ZONES['pos-1'].color, how: L_ZONES['pos-1'].how },
  'pos-2': { d: `M${LL_X} 74 L${LL_X} 132`, color: L_ZONES['pos-2'].color, how: L_ZONES['pos-2'].how },
};
const LL_HANDLE = `M${LL_X} 44 L${LL_X} ${LL_Y - 24} Q${LL_X} ${LL_Y} ${LL_X + 24} ${LL_Y} L240 ${LL_Y}`;

/** PICKER «Хват» для ручки-L; plate — колір млинця на важелі. */
function lShapeGripPicker(plate) {
  return (value, adj) => {
    const opts = (adj.options || []).filter((o) => !o.deleted);
    const sel = opts.find((o) => o.id === value) || null;
    const pic = [];
    // важіль на всю ширину з млинцем праворуч
    pic.push(el('rect', { x: 14, y: 18, width: 312, height: 28, rx: 14, fill: P3.orange, stroke: tone(P3.orange, -0.4), 'stroke-width': 1.5, 'data-part': 'lever' })
      + el('rect', { x: 22, y: 36, width: 296, height: 7, rx: 3.5, fill: tone(P3.orange, -0.18) }));
    pic.push(el('circle', { cx: 324, cy: 32, r: 30, fill: plate, stroke: tone(plate, -0.45), 'stroke-width': 2 })
      + el('circle', { cx: 324, cy: 32, r: 20, fill: 'none', stroke: tone(plate, 0.18), 'stroke-width': 2 })
      + el('circle', { cx: 324, cy: 32, r: 7, fill: P3.metal, stroke: tone(P3.metal, -0.45) }));
    // кріплення ручки до лівого кінця важеля
    pic.push(el('rect', { x: LL_X - 9, y: 38, width: 18, height: 18, rx: 3, fill: FR }));
    // ручка-L (гума), торець металевий
    pic.push(path(LL_HANDLE, 23, tone(P3.rubber, -0.3)) + path(LL_HANDLE, 19, P3.rubber)
      + path(`M${LL_X - 6} 60 L${LL_X - 6} ${LL_Y - 26}`, 3, tone(P3.rubber, 0.35), { opacity: 0.8 })
      + path(`M${LL_X + 26} ${LL_Y - 6} L236 ${LL_Y - 6}`, 3, tone(P3.rubber, 0.35), { opacity: 0.8 })
      + el('rect', { x: 238, y: LL_Y - 12, width: 9, height: 24, rx: 3, fill: P3.metal, stroke: tone(P3.metal, -0.45) }));
    for (const o of opts) {
      const z = LL_ZONES[o.id];
      if (!z) continue;
      const on = !!sel && sel.id === o.id;
      pic.push(el('g', { 'data-pick': o.id, 'data-grip-zone': o.id, class: on ? 'pk is-on' : 'pk', 'aria-label': `${adj.label}: ${o.label}` },
        el('title', {}, esc(`${o.label} — ${z.how}`))
        + path(z.d, 44, z.color, { opacity: on ? 0.3 : 0.14 })
        + path(z.d, on ? 10 : 7, z.color, { opacity: on || !sel ? 1 : 0.5 })));
    }
    if (sel && sel.id === 'pos-1') pic.push(fistOnBar(152, LL_Y));
    if (sel && sel.id === 'pos-2') pic.push(fistOnPost(LL_X, 104));
    const out = [pic.join(''), ...gripButtons(opts, sel, adj, LL_ZONES)];
    return pickerSvg(360, 262, `${adj.label}: ручка буквою L — за яку частину брати`, out.join(''));
  };
}

/** Ручка-Г у 3D: від важеля (a) горизонтально до кута (b), далі вниз (c). */
function lHandle(S, a, b, c) {
  grip(S, [a, b, c], { w: 5 });
}

// ======================================================================
// №14 Жим у тренажері сидячи (плечі, диски) — фото gym/my-photos/zhym-sydyachy-*.png і сайту 14:
// сидіння між двома похилими стійками, на них осі помаранчевих важелів з ручками-Г біля плечей і
// млинцями; жим угору. Регулювання: хват (ручка-Г, 2 варіанти) і висота сидіння.
// ======================================================================
const plateShoulderPress = artModule({
  id: 'plate-shoulder-press',
  ADJUSTMENTS: ['grip-pos', 'seat'],
  HINTS: SEAT_HINTS,
  PICKERS: {
    'grip-pos': lShapeGripPicker(P3.plateGreen),
    seat: heightPicker('seat', SEAT_HINTS),
  },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/plate-shoulder-press.webp', 'Тренажер «Жим у тренажері сидячи» (плечі): ручки біля плечей — жим угору', { 'grip-pos': { x: 186, y: 84 }, seat: { x: 232, y: 224 } });
    const S = scene3d({ yaw: 26, pitch: 24, mini });
    floorShadow(S, 0, -2, 86, 66);
    baseFrame(S, { x: 60, y0: -42, y1: 44, cross: [-38, 38], mid: [-38, 38] });
    for (const s of [-1, 1]) beam(S, [s * 60, 36, 3], [s * 50, -30, 112], 8, 8, FR);
    beam(S, [0, -40, 4], [0, -36, 104], 7, 7, FR);
    beam(S, [0, -24, 56], [0, -28, 134], 34, 8, P3.pad);
    S.mark('seat', seatOnPost(S, { top: SEAT_TOP }));
    for (const s of [-1, 1]) {
      box(S, [s * 50 - 6, -38, 108], [s * 50 + 6, -26, 120], FR);
      beams(S, [[s * 50, -32, 114], [s * 47, 4, 120], [s * 46, 19, 121]], 7, 7, P3.orange);
      // ручка-Г перед важелем: горизонтально всередину, на куті — вниз
      box(S, [s * 47 - 2, 17, 118], [s * 47 + 2, 22, 124], FR);
      lHandle(S, [s * 48, 22, 121], [s * 29, 22, 121], [s * 31, 23, 101]);
      plateOn(S, [s * 60, 4, 124], [s, 0, 0], 20, P3.plateGreen);
    }
    S.mark('grip-pos', [40, 22, 121]);
    human(S, {
      pelvis: [0, -6, SEAT_TOP + 9],
      hand: (s) => [s * 36, 22, 121],
      elbowPole: (s) => [s, 0.25, -1],
      ...seatedLegs(42, 20),
    });
    return renderScene(S, 'Тренажер «Жим у тренажері сидячи» (плечі): ручки біля плечей — жим угору');
  },
});

// ======================================================================
// «Прес» (№15 Ротація, №16 Скручування) — фото сайту 15, 16; регулювань немає.
// Ротація: сидиш на поворотній платформі, тримаєш помаранчеву дугу перед грудьми, поворот корпусу.
// Скручування: спина до спинки, стопи за валиками, руки на помаранчевих ручках біля голови.
// ======================================================================
const abStation = artModule({
  id: 'ab-station',
  build(exerciseId, mini) {
    const crunch = exerciseId === 'eq-15-b';
    return img(
      mini,
      crunch ? 'images/schemes/ab-crunch.webp' : 'images/schemes/ab-rotation.webp',
      crunch
        ? 'Тренажер «Прес» — Скручування: ручки біля голови, корпус уперед-униз'
        : 'Тренажер «Прес» — Ротація: поворот корпусу вліво-вправо на поворотному сидінні',
    );
    const S = scene3d({ yaw: 28, pitch: 24, mini });
    floorShadow(S, -8, -6, 96, 70);
    tower(S, [-86, -48, 0], [-58, 30, 152], P3.panelArp);
    beam(S, [-56, -40, 3], [56, -40, 3], 7, 6, FR);
    beam(S, [0, -40, 3], [0, 58, 3], 7, 6, FR);
    beam(S, [-60, 58, 3], [60, 58, 3], 7, 6, FR);
    if (!crunch) {
      // рама попереду (поперечка на рівні колін) і поворотна платформа
      beam(S, [-60, 58, 0], [-60, 58, 58], 9, 9, FR);
      beam(S, [-64, 58, 56], [60, 58, 56], 10, 9, FR);
      disc(S, [0, 0, 22], [0, 0, 1], 28, P3.metal, { thick: 6 });
      box(S, [-4, -4, 4], [4, 4, 16], FR);
      beam(S, [0, 0, 22], [0, 0, SEAT_TOP - 6], 8, 8, FR);
      box(S, [-18, -16, SEAT_TOP - 7], [18, 18, SEAT_TOP], P3.pad);
      // помаранчева дуга з вертикальними ручками, на кронштейнах від платформи
      for (const s of [-1, 1]) {
        beams(S, [[s * 24, -6, 24], [s * 30, -6, 60], [s * 26, 10, 96]], 6, 6, P3.orange);
        grip(S, [[s * 25, 10, 98], [s * 25, 10, 118]]);
      }
      tube(S, [[-25, 10, 98], [-20, 22, 92], [0, 28, 90], [20, 22, 92], [25, 10, 98]], 6, P3.orange);
      human(S, {
        pelvis: [0, -4, SEAT_TOP + 9],
        hand: (s) => [s * 25, 10, 108],
        elbowPole: (s) => [s, -0.2, -1],
        ankle: (s) => [s * 17, 34, 24], kneePole: () => [0, 0.4, 1],
      });
      return renderScene(S, 'Тренажер «Прес» — Ротація: поворот корпусу вліво-вправо на поворотному сидінні');
    }
    // скручування: спинка, валики для ніг, ручки біля голови на важелях з віссю позаду
    beam(S, [0, -40, 3], [0, -36, 112], 7, 7, FR);
    beam(S, [0, -26, 58], [0, -28, 112], 34, 8, P3.pad);
    seatOnPost(S, { top: SEAT_TOP, pin: false });
    beam(S, [0, 58, 3], [0, 50, 34], 7, 7, FR);
    for (const z of [14, 34]) {
      tube(S, [[-3, 46, z], [3, 46, z]], 4, P3.metal);
      for (const s of [-1, 1]) tube(S, [[s * 4, 46, z], [s * 22, 46, z]], 11, P3.pad, { shine: false });
    }
    beam(S, [-34, -38, 112], [34, -38, 112], 8, 8, FR);
    for (const s of [-1, 1]) {
      beam(S, [s * 34, -40, 3], [s * 34, -38, 112], 7, 7, FR);
      box(S, [s * 30 - 4, -34, 106], [s * 30 + 4, -24, 118], FR);
      beams(S, [[s * 30, -28, 112], [s * 29, -16, 126], [s * 25, -2, 132]], 6, 6, P3.orange);
      grip(S, [[s * 25, -2, 132], [s * 13, 5, 136]]);
    }
    human(S, {
      pelvis: [0, -6, SEAT_TOP + 9], lean: 0.12,
      hand: (s) => [s * 18, 2, 134],
      elbowPole: (s) => [s, 0.7, -0.2],
      ankle: (s) => [s * 13, 37, 9], kneePole: () => [0, 0.4, 1],
    });
    return renderScene(S, 'Тренажер «Прес» — Скручування: ручки біля голови, корпус уперед-униз');
  },
});

// ======================================================================
// Гравітрон (№17 віджимання, №20 підтягування) — фото сайту 17, 20: помаранчева рама, коліна на
// платформі-противазі; бруси для віджимань, ручки вгорі для підтягувань. Регулювань немає.
// ======================================================================
function gravitron(id, dip) {
  return artModule({
    id,
    build(exerciseId, mini) {
      return img(
        mini,
        dip ? 'images/schemes/assisted-dip.webp' : 'images/schemes/assisted-pullup.webp',
        dip
          ? 'Тренажер «Віджимання в гравітроні»: коліна на платформі, руки на брусах'
          : 'Тренажер «Підтягування в гравітроні»: коліна на платформі, руки на ручках угорі',
      );
    },
  });
}
const assistedDip = gravitron('assisted-dip', true);
const assistedPullup = gravitron('assisted-pullup', false);

// ======================================================================
// №18 Жим на трицепс (ARP) — фото сайту 18: сидиш, спиною до спинки, обидві руки на ручках
// помаранчевих важелів біля стегон, лікті позаду; тиснеш униз. Симетрично. Регулювань немає.
// ======================================================================
const tricepsPress = artModule({
  id: 'triceps-press',
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/triceps-press.webp', 'Тренажер «Жим на трицепс»: обидві руки на ручках біля стегон — тиснути вниз');
    const S = scene3d({ yaw: 26, pitch: 24, mini });
    floorShadow(S, -16, -4, 96, 66);
    tower(S, [-100, -44, 0], [-70, 26, 156], P3.panelArp);
    beam(S, [-70, -32, 3], [44, -32, 3], 7, 6, FR);
    beam(S, [0, -32, 3], [0, 44, 3], 7, 6, FR);
    beam(S, [-44, 40, 3], [44, 40, 3], 7, 6, FR);
    beam(S, [0, -36, 3], [0, -32, 132], 7, 7, FR);
    beam(S, [0, -24, 58], [0, -26, 134], 34, 8, P3.pad);
    seatOnPost(S, { top: SEAT_TOP, pin: false });
    for (const s of [-1, 1]) {
      beam(S, [s * 40, 40, 3], [s * 40, 38, 34], 7, 7, FR);
      box(S, [s * 37 - 3, 32, 28], [s * 37 + 4, 42, 40], FR);
      beams(S, [[s * 36, 37, 34], [s * 34, 16, 60], [s * 33, 8, 66]], 6, 6, P3.orange);
      grip(S, [[s * 31, -6, 68], [s * 31, 12, 68]]);
    }
    human(S, {
      pelvis: [0, -6, SEAT_TOP + 9],
      hand: (s) => [s * 31, 3, 69],
      elbow: (s) => [s * 25, -20, 82],
      ...seatedLegs(44, 18),
    });
    return renderScene(S, 'Тренажер «Жим на трицепс»: обидві руки на ручках біля стегон — тиснути вниз');
  },
});

// ======================================================================
// №19 Згинання рук у блоці (ARP) — фото сайту 19: сидиш, плечі лежать на похилій подушці попереду,
// обидві руки на ручках помаранчевих важелів з віссю біля ліктів; згинаєш руки. Регулювань немає.
// ======================================================================
const cableCurl = artModule({
  id: 'cable-curl',
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/cable-curl.webp', 'Тренажер «Згинання рук у блоці»: плечі на похилій подушці, згинати обидві руки');
  },
});

// ======================================================================
// №21 Вертикальна тяга (диски, SHUA) — за фото із залу gym/my-photos/vertykalna-tyaga-zal.png:
// попереду похила колона, на ній вісь; від осі назад над головою — два широкі помаранчеві важелі
// з ручками-Г на кінцях, уперед — короткі плечі з млинцями. Людина сидить низько обличчям до
// колони, притискний валік лежить на колінах. Регулювання: хват (ручка-Г) і притискний валік.
// ======================================================================
export const leverPulldown = artModule({
  id: 'lever-pulldown',
  ADJUSTMENTS: ['grip-pos', 'roller'],
  HINTS: ROLLER_HINTS,
  PICKERS: {
    'grip-pos': lGripPicker(P3.plate),
    roller: heightPicker('roller', ROLLER_HINTS),
  },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/lever-pulldown.webp', 'Вертикальна тяга (тяга зверху вниз): ручки-Г над головою, валік на колінах', { 'grip-pos': { x: 248, y: 52 }, roller: { x: 168, y: 158 } });
    const S = scene3d({ yaw: 40, pitch: 22, mini });
    floorShadow(S, 0, 30, 70, 86);
    // основа: поздовжня балка й поперечки
    beam(S, [0, -36, 3], [0, 102, 3], 8, 6, FR);
    beam(S, [-36, -34, 3], [36, -34, 3], 8, 6, FR);
    beam(S, [-44, 98, 3], [44, 98, 3], 9, 7, FR);
    // похила колона попереду, вилка з віссю вгорі
    beam(S, [0, 100, 3], [0, 66, 140], 12, 12, FR);
    beam(S, [0, 84, 3], [0, 72, 60], 8, 8, FR);
    box(S, [-15, 58, 136], [15, 72, 150], FR);
    tube(S, [[-21, 64, 144], [21, 64, 144]], 4, P3.metal);
    seatOnPost(S, { y: -4, top: SEAT_TOP - 2, pin: false });
    // притискний валік на колінах: кронштейн від колони
    beams(S, [[0, 74, 40], [0, 44, 58], [0, 34, 66]], 7, 7, FR);
    tube(S, [[-25, 34, 67], [25, 34, 67]], 3.6, P3.metal);
    for (const s of [-1, 1]) tube(S, [[s * 5, 34, 67], [s * 24, 34, 67]], 13, P3.rubber, { shine: false });
    S.mark('roller', [25, 34, 67]);
    for (const s of [-1, 1]) {
      const pivot = [s * 17, 64, 144];
      // важіль назад над головою (широкий, вигнутий) і коротке плече вперед з млинцем
      tube(S, [[s * 20, 92, 155], pivot, [s * 24, 46, 154], [s * 31, 28, 159], [s * 37, 14, 159], [s * 44, 4, 156]], 9, P3.orange);
      plateOn(S, [s * 32, 90, 154], [s, 0, 0], 21);
      // ручка-Г: від кінця важеля всередину, на куті — вниз
      lHandle(S, [s * 44, 6, 153], [s * 27, 6, 153], [s * 28, 7, 135]);
    }
    S.mark('grip-pos', [37, 6, 153]);
    human(S, {
      pelvis: [0, -6, SEAT_TOP + 7],
      hand: (s) => [s * 35, 6, 153],
      elbowPole: (s) => [s, -0.3, -0.3],
      ...seatedLegs(48, 16),
    });
    return renderScene(S, 'Вертикальна тяга (тяга зверху вниз): ручки-Г над головою, валік на колінах', { maxH: 360 });
  },
});

// ======================================================================
// №22 Горизонтальна тяга (диски, SHUA) — фото сайту 22, gym/my-photos/tyaga-vazhilna*.png:
// сидиш грудьми до вертикальної подушки, ручки попереду на рівні грудей на помаранчевих важелях
// з віссю внизу, млинці збоку; тяга до себе. Регулювання: висота сидіння і хват — три кольорові
// зони на ручці: зелена — верхня горизонтальна частина, червона — вигин, помаранчева — внутрішній низ.
// ======================================================================
// Ручка спереду (права половина, дзеркалиться відносно x = 180) — з малюнка tyaga-vazhilna-khvaty.png.
const GRIP_PATHS = {
  red: 'M204 396 L204 440 Q204 458 222 458',
  orange: 'M222 458 L262 458',
  green: 'M300 400 L228 400',
};
const GRIP_REST = 'M262 458 L300 458 Q326 458 326 432 L326 426 Q326 400 300 400';
const GRIP_MARK = { red: [204, 426], orange: [242, 458], green: [264, 400] };
const GRIP_COLORS = { green: '#2e9d4f', red: '#d63b3b', orange: '#f08a1c' };
const safeHex = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : null);
const gripColor = (opt) => (opt && (safeHex(opt.color) || GRIP_COLORS[opt.id])) || ACC;
const mirror = (inner) => `${inner}${el('g', { transform: 'translate(360 0) scale(-1 1)' }, inner)}`;

function rowGripPicker(value, adj) {
  const opts = (adj.options || []).filter((o) => !o.deleted);
  const sel = opts.find((o) => o.id === value) || null;
  const out = [];
  // рама й важелі (сірим), ручка — чорна; зони — кольорові, кожна — кнопка
  out.push(el('rect', { x: 170, y: 372, width: 20, height: 104, rx: 4, fill: FR, opacity: 0.3 }));
  out.push(mirror(el('path', { d: 'M204 389 L200 372', stroke: FR, 'stroke-width': 10, 'stroke-linecap': 'round' })
    + path(`${GRIP_PATHS.red} ${GRIP_PATHS.orange} ${GRIP_REST} ${GRIP_PATHS.green}`, 14, P3.rubber)
    + el('circle', { cx: 204, cy: 389, r: 7.5, fill: P3.metal, stroke: C.metalEdge, 'stroke-width': 2 })));
  for (const o of opts) {
    const d = GRIP_PATHS[o.id];
    if (!d) continue;
    const on = !!sel && sel.id === o.id;
    const color = gripColor(o);
    const [mx, my] = GRIP_MARK[o.id];
    out.push(pickG(o.id, on, `${adj.label}: ${o.label}`, mirror(
      path(d, 30, color, { opacity: on ? 0.28 : 0.001 })
      + path(d, on ? 13 : 9, color, { opacity: on || !sel ? 1 : 0.45 })
      + (on ? el('circle', { cx: mx, cy: my, r: 9, fill: '#ffffff', stroke: color, 'stroke-width': 4 }) : ''))));
  }
  // назви зон (тренер може перейменувати) — рядком під ручкою
  const gap = 8;
  const w = (340 - gap * (opts.length - 1)) / Math.max(1, opts.length);
  opts.forEach((o, i) => {
    const on = !!sel && sel.id === o.id;
    const color = gripColor(o);
    const x = r1(10 + i * (w + gap));
    out.push(pickG(o.id, on, `${adj.label}: ${o.label}`,
      el('rect', { x, y: 486, width: r1(w), height: 36, rx: 18, fill: on ? color : '#ffffff', stroke: color, 'stroke-width': on ? 3 : 2 })
      + el('circle', { cx: x + 18, cy: 504, r: 9, fill: on ? '#ffffff' : color })
      + text(x + 33, 509.5, o.label, { 'font-size': fit(o.label, w - 40, 14), 'font-weight': on ? 800 : 600, fill: on ? '#ffffff' : C.ink })));
  });
  return pickerSvg(360, 172, `${adj.label}: де брати ручку`, el('g', { transform: 'translate(0 -356)' }, out.join('')));
}

const leverRow = artModule({
  id: 'lever-row',
  ADJUSTMENTS: ['seat', 'grip'],
  HINTS: SEAT_HINTS,
  PICKERS: { seat: heightPicker('seat', SEAT_HINTS), grip: rowGripPicker },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/lever-row.webp', 'Горизонтальна тяга (тяга до себе): грудьми до подушки, ручки на рівні грудей', { seat: { x: 212, y: 178 }, grip: { x: 246, y: 78 } });
    const S = scene3d({ yaw: 36, pitch: 24, mini });
    floorShadow(S, 0, 10, 84, 70);
    baseFrame(S, { x: 32, y0: -40, y1: 66, cross: [-36, 62], mid: [-36, 62] });
    for (const s of [-1, 1]) beam(S, [s * 32, 62, 3], [s * 50, 74, 3], 8, 6, FR);
    seatOnPost(S, { y: -6, top: SEAT_TOP });
    S.mark('seat', [-16, 4, SEAT_TOP]);   // край сидіння (фіксатор під ним закритий млинцем)
    // грудна подушка на стійці
    beam(S, [0, 36, 3], [0, 30, 80], 8, 8, FR);
    beam(S, [0, 22, 72], [0, 23, 104], 22, 8, P3.pad);
    // підніжки
    box(S, [-26, 34, 9], [26, 46, 13], P3.metal);
    for (const s of [-1, 1]) {
      box(S, [s * 32 - 5, 52, 16], [s * 32 + 5, 62, 30], FR);
      beam(S, [s * 32, 57, 22], [s * 31, 58, 98], 8, 7, P3.orange);
      plateOn(S, [s * 46, 57, 66], [s, 0, 0], 19);
      tube(S, [[s * 31, 58, 104], [s * 13, 58, 104], [s * 9, 58, 99], [s * 9, 58, 90], [s * 15, 58, 87]], 4.8, P3.rubber);
    }
    S.mark('grip', [10, 58, 94]);
    human(S, {
      pelvis: [0, -8, SEAT_TOP + 9], lean: 0.22,
      hand: (s) => [s * 21, 58, 104],
      elbowPole: (s) => [s, 0, -0.5],
      ankle: (s) => [s * 15, 40, 18], kneePole: () => [0, 0.3, 1],
    });
    return renderScene(S, 'Горизонтальна тяга (тяга до себе): грудьми до подушки, ручки на рівні грудей');
  },
});

// ======================================================================
// №24 Тяга в блоці (ARP) — фото сайту 24: сидиш грудьми до подушки, помаранчеві важелі з віссю
// внизу, ручки на рівні грудей; попереду — велика графітова дуга рами, стійка з вагою збоку.
// ======================================================================
const cablePull = artModule({
  id: 'cable-pull',
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/cable-pull.webp', 'Тренажер «Тяга в блоці»: грудьми до подушки, ручки до себе');
    const S = scene3d({ yaw: 36, pitch: 24, mini });
    floorShadow(S, -10, 14, 96, 74);
    tower(S, [-100, -60, 0], [-70, 10, 156], P3.panelArp);
    beam(S, [-70, -30, 3], [0, -30, 3], 7, 6, FR);
    beam(S, [0, -34, 3], [0, 74, 3], 8, 6, FR);
    for (const s of [-1, 1]) beam(S, [s * 60, 74, 0], [s * 60, 74, 84], 11, 11, FR);
    beams(S, [[-60, 74, 52], [-34, 86, 52], [34, 86, 52], [60, 74, 52]], 11, 10, FR);
    seatOnPost(S, { y: -8, top: SEAT_TOP, pin: false });
    beam(S, [0, 34, 3], [0, 30, 80], 8, 8, FR);
    beam(S, [0, 22, 72], [0, 23, 104], 22, 8, P3.pad);
    box(S, [-26, 36, 9], [26, 48, 13], P3.metal);
    for (const s of [-1, 1]) {
      box(S, [s * 24 - 4, 44, 12], [s * 24 + 4, 54, 24], FR);
      beam(S, [s * 24, 49, 18], [s * 26, 54, 100], 7, 7, P3.orange);
      grip(S, [[s * 28, 54, 102], [s * 12, 56, 102]]);
    }
    cable(S, [-24, 49, 14], [-70, 0, 14]);
    human(S, {
      pelvis: [0, -10, SEAT_TOP + 9], lean: 0.22,
      hand: (s) => [s * 19, 55, 102],
      elbowPole: (s) => [s, 0, -0.5],
      ankle: (s) => [s * 15, 42, 18], kneePole: () => [0, 0.3, 1],
    });
    return renderScene(S, 'Тренажер «Тяга в блоці»: грудьми до подушки, ручки до себе');
  },
});

// ======================================================================
// №25 Тяга вертикального блоку — фото сайту 25: стійка з вагою попереду, над людиною — кронштейн
// з блоком, трос униз до ручки; стегна під валиком. Регулювання: ручка на карабіні і валік.
// ======================================================================
const latPulldown = artModule({
  id: 'lat-pulldown',
  ADJUSTMENTS: ['handle', 'roller'],
  HINTS: ROLLER_HINTS,
  PICKERS: { handle: handlePicker, roller: heightPicker('roller', ROLLER_HINTS) },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/lat-pulldown.webp', 'Тренажер «Тяга вертикального блоку»: ручка на тросі над головою, стегна під валиком', { handle: { x: 208, y: 118 }, roller: { x: 170, y: 166 } });
    const S = scene3d({ yaw: 56, pitch: 20, mini });
    floorShadow(S, 0, 30, 64, 80);
    tower(S, [-28, 62, 0], [28, 94, 206]);
    beam(S, [0, -30, 3], [0, 62, 3], 8, 6, FR);
    beam(S, [-30, -28, 3], [30, -28, 3], 8, 6, FR);
    beams(S, [[0, 70, 206], [0, 6, 210]], 9, 9, FR);
    disc(S, [0, 6, 202], [1, 0, 0], 6, P3.metal, { thick: 3 });
    seatOnPost(S, { y: -2, top: SEAT_TOP, pin: false });
    beam(S, [0, 36, 3], [0, 28, 70], 7, 7, FR);
    tube(S, [[-24, 24, 76], [24, 24, 76]], 3.6, P3.metal);
    for (const s of [-1, 1]) tube(S, [[s * 5, 24, 76], [s * 23, 24, 76]], 12, P3.pad, { shine: false });
    S.mark('roller', [24, 24, 76]);
    cable(S, [0, 6, 196], [0, 4, 163]);
    tube(S, [[0, 4, 165], [0, 4, 158]], 2.5, P3.metal);
    tube(S, [[-54, 4, 150], [-46, 4, 157], [46, 4, 157], [54, 4, 150]], 3.4, P3.metal);
    for (const s of [-1, 1]) grip(S, [[s * 46, 4, 157], [s * 54, 4, 150]], { w: 4.4 });
    S.mark('handle', [0, 4, 163]);
    human(S, {
      pelvis: [0, -4, SEAT_TOP + 9],
      hand: (s) => [s * 37, 4, 157],
      elbowPole: (s) => [s, -0.3, -0.5],
      ...seatedLegs(46, 16),
    });
    return renderScene(S, 'Тренажер «Тяга вертикального блоку»: ручка на тросі над головою, стегна під валиком');
  },
});

// ======================================================================
// «Турнік» (eq-bar) — перекладина на двох стійках; людина висить на прямих руках, ноги трохи зігнуті.
// Регулювання «Хват» (мітка на перекладині): звичайний — долоні від себе, ширина плечей;
// широкий — долоні від себе, ширше плечей; обратний — долоні до себе. Фото турніка в залі немає.
// ======================================================================
const BAR_Z = 226;
// Кисті на перекладині для кожного хвату: півширина в сантиметрах і куди дивляться долоні.
const BAR_GRIPS = {
  normal: { half: 24, palms: 'away', how: ['долоні від себе', 'ширина плечей'] },
  wide: { half: 44, palms: 'away', how: ['долоні від себе', 'ширше плечей'] },
  reverse: { half: 20, palms: 'toward', how: ['долоні до себе', 'ширина плечей'] },
};

/** Кисть на перекладині (вигляд ззаду людини): away — видно тильний бік і кісточки, toward — пальці й долоню. */
function barHand(id, x, y, side, palms) {
  const parts = [];
  if (palms === 'away') {
    parts.push(el('rect', { x: x - 9, y: y - 9, width: 18, height: 20, rx: 6, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 1.4 }));
    for (const dx of [-4.5, 0, 4.5]) parts.push(el('line', { x1: x + dx, y1: y - 8, x2: x + dx, y2: y - 2, stroke: SKIN_D, 'stroke-width': 1.4, 'stroke-linecap': 'round' }));
    // великий палець — з внутрішнього боку під перекладиною
    parts.push(el('ellipse', { cx: x - side * 8, cy: y + 7, rx: 4.5, ry: 3.4, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 1.2 }));
  } else {
    parts.push(el('rect', { x: x - 9, y: y - 9, width: 18, height: 20, rx: 6, fill: tone(SKIN_P, 0.22), stroke: SKIN_D, 'stroke-width': 1.4 }));
    for (const dy of [-5, -1, 3]) parts.push(el('line', { x1: x - 7, y1: y + dy, x2: x + 7, y2: y + dy, stroke: SKIN_D, 'stroke-width': 1.3, 'stroke-linecap': 'round' }));
    // великий палець — із зовнішнього боку
    parts.push(el('ellipse', { cx: x + side * 9, cy: y - 5, rx: 3.4, ry: 4.5, fill: SKIN_P, stroke: SKIN_D, 'stroke-width': 1.2 }));
  }
  return el('g', { 'data-hand-grip': id }, parts.join(''));
}

/** PICKER «Хват» турніка: три картки одна під одною, на кожній — перекладина, плечі й дві кисті. */
function barGripPicker(value, adj) {
  const opts = (adj.options || []).filter((o) => !o.deleted);
  const cardH = 80;
  const gap = 8;
  const H = 8 + opts.length * (cardH + gap);
  const out = opts.map((o, i) => {
    const on = value === o.id;
    const g = BAR_GRIPS[o.id];
    const y = 8 + i * (cardH + gap);
    const parts = [];
    parts.push(el('rect', { x: 8, y, width: 344, height: cardH, rx: 14, fill: on ? '#e7f0fa' : '#ffffff', stroke: on ? ACC : '#c5cdc9', 'stroke-width': on ? 3 : 1.5 }));
    // перекладина
    const by = y + 20;
    parts.push(el('line', { x1: 18, y1: by, x2: 226, y2: by, stroke: tone(P3.metal, -0.5), 'stroke-width': 9, 'stroke-linecap': 'round' })
      + el('line', { x1: 18, y1: by, x2: 226, y2: by, stroke: P3.metal, 'stroke-width': 6, 'stroke-linecap': 'round' }));
    // людина ззаду: голова, плечі, руки до перекладини
    const cx = 122;
    const shY = y + 64;
    if (g) {
      const k = 1.15;
      for (const s of [-1, 1]) {
        const hx = cx + s * g.half * k;
        parts.push(el('line', { x1: cx + s * 18, y1: shY, x2: hx, y2: by + 8, stroke: P3.shirt, 'stroke-width': 9, 'stroke-linecap': 'round' }));
        parts.push(el('line', { x1: r1(cx + s * 18 + (hx - cx - s * 18) * 0.55), y1: r1(shY + (by + 8 - shY) * 0.55), x2: hx, y2: by + 8, stroke: SKIN_P, 'stroke-width': 7, 'stroke-linecap': 'round' }));
      }
      parts.push(el('path', { d: `M${cx - 24} ${y + cardH - 2} L${cx - 22} ${shY - 4} Q${cx} ${shY - 10} ${cx + 22} ${shY - 4} L${cx + 24} ${y + cardH - 2} Z`, fill: P3.shirt }));
      parts.push(el('circle', { cx, cy: shY - 14, r: 10, fill: P3.hair }));
      for (const s of [-1, 1]) parts.push(barHand(o.id, r1(cx + s * g.half * k), by, s, g.palms));
    }
    parts.push(text(240, y + 30, o.label, { 'font-size': fit(o.label, 104, 16), 'font-weight': on ? 800 : 700, fill: on ? ACC : C.ink }));
    if (g) g.how.forEach((line, j) => parts.push(text(240, y + 50 + j * 16, line, { 'font-size': 12.5, fill: on ? ACC : C.muted })));
    return pickG(o.id, on, `${adj.label}: ${o.label}`, parts.join(''));
  });
  return pickerSvg(360, H, `${adj.label}: як брати перекладину`, out.join(''));
}

const pullupBar = artModule({
  id: 'pullup-bar',
  ADJUSTMENTS: ['grip'],
  PICKERS: { grip: barGripPicker },
  build(exerciseId, mini) {
    return img(mini, 'images/schemes/pullup-bar.webp', 'Турнік: людина висить на перекладині, підтягування', { grip: { x: 190, y: 40 } });
    const S = scene3d({ yaw: 30, pitch: 18, mini });
    floorShadow(S, 0, 0, 84, 50);
    for (const s of [-1, 1]) {
      // стійка з опорою на підлозі
      beam(S, [s * 62, -40, 3], [s * 62, 40, 3], 9, 6, FR);
      beam(S, [s * 62, 0, 0], [s * 62, 0, BAR_Z + 12], 10, 10, FR);
      beam(S, [s * 62, -30, 3], [s * 62, -2, 70], 6, 6, FR, { kind: 'detail' });
      beam(S, [s * 62, 30, 3], [s * 62, 2, 70], 6, 6, FR, { kind: 'detail' });
      box(S, [s * 62 - 7, -6, BAR_Z - 6], [s * 62 + 7, 6, BAR_Z + 6], FR);
    }
    tube(S, [[-60, 0, BAR_Z], [60, 0, BAR_Z]], 4.2, P3.metal);
    S.mark('grip', [0, 0, BAR_Z]);
    // висить на прямих руках, хват звичайний (ширина плечей)
    human(S, {
      pelvis: [0, -2, BAR_Z - 98],
      hand: (s) => [s * 24, 0, BAR_Z - 1],
      elbowPole: (s) => [s, -0.4, 0],
      ankle: (s) => [s * 9, -24, BAR_Z - 176], kneePole: () => [0, 1, 0.1],
      toe: () => [0, 0.5, -1],
    });
    return renderScene(S, 'Турнік: людина висить на перекладині, підтягування', { maxH: 400 });
  },
});

// ======================================================================
// «Кросовер» (eq-crossover, п'ята черга P4; шоста черга S1) — дві стійки з блоками ваги, угорі
// перекладина; спереду-всередині кожної стійки — сталева труба з рядом отворів, по ній їздить каретка
// з блоком троса, номером позиції і фіксатором (фото gym/my-photos/krosover-vysota-23.png: на каретці
// круглий номер «23», над ним ручка фіксатора; на трубі номери через один). Висота блока — 23 позиції,
// 1 — найнижча. Каретка на малюнку — на позиції, вибраній клієнту (F6: art/MARKERS отримують values);
// без вибору — на типовій для вправи висоті (лише малюнок: значенням клієнта вона не стає).
// ======================================================================
const CROSS_RAIL_X = 84;           // рейка каретки (дзеркально ±)
const CROSS_RAIL_Y = 14;
const CROSS_TOP = 228;
const CROSS_N = 23;
const CROSS_YELLOW = '#f5c518';     // фіксатор каретки (як pop-pin на ногах)
const CROSS_ROPE = '#b5352b';     // канат — червоний, як у вікні вибору ручки
const CROSS_PLATE = '#f1f1ec';      // кругла табличка з номером на каретці
/** Висота блока на рейці для позиції k (1 — найнижче, 23 — найвище). */
const crossZ = (k) => 26 + (k - 1) * 8;
const CROSS_MID = 12;
const CROSS_RAIL_MID = (4 + CROSS_TOP - 2) / 2;   // середина бруска рейки (z)
const DET = { kind: 'detail' };

/** Рама кросовера: стійки з вагою, рейки з отворами, перекладина. */
function crossoverFrame(S) {
  floorShadow(S, 0, -4, 134, 50);
  for (const s of [-1, 1]) {
    const [x0, x1] = s > 0 ? [88, 116] : [-116, -88];
    tower(S, [x0, -28, 0], [x1, 4, CROSS_TOP - 4]);
    // блок ваги: стопка плит унизу на передній грані (bias — поверх панелі стійки), шпилька в плиті
    for (let i = 0; i < 9; i++) box(S, [x0 + 4, 4, 12 + i * 5], [x1 - 4, 7, 16 + i * 5], P3.plate, { ...DET, bias: 34 });
    tube(S, [[x0 + 14, 7, 33], [x0 + 14, 12, 33]], 2, P3.metal, { ...DET, bias: 36 });
    ball(S, [x0 + 14, 12.5, 33], 2.2, P3.pin, { ...DET, bias: 36 });
    box(S, [x0 - 8, -34, 0], [x1 + 6, 24, 5], FR);
    const rx = s * CROSS_RAIL_X;
    beam(S, [rx, CROSS_RAIL_Y, 4], [rx, CROSS_RAIL_Y, CROSS_TOP - 2], 8, 8, FR);
    beam(S, [rx, CROSS_RAIL_Y, CROSS_TOP - 6], [s * 96, -10, CROSS_TOP - 6], 7, 7, FR);
    // рейка — один брусок із глибиною середини: усі отвори — одразу після неї (нижні інакше сховались би
    // за рейкою, верхні — вилазили б поверх каретки)
    const railZ = S.Z([rx, CROSS_RAIL_Y, CROSS_RAIL_MID]);
    for (let k = 1; k <= CROSS_N; k++) {
      const q = [rx, CROSS_RAIL_Y + 4.2, crossZ(k)];
      ball(S, q, 1.25, '#15191b', { ...DET, edge: false, bias: railZ - S.Z(q) + 0.5 });
    }
  }
  beam(S, [-116, -12, CROSS_TOP], [116, -12, CROSS_TOP], 10, 10, FR);
}

/**
 * Підйом глибини для деталей на рейці стійки s на висоті z: рейка — один брусок і сортується за
 * глибиною середини, тож усе нижче за середину без підйому опинилось би за нею.
 */
const railLift = (S, s, z) => Math.max(0, S.Z([s * CROSS_RAIL_X, CROSS_RAIL_Y, CROSS_RAIL_MID]) - S.Z([s * CROSS_RAIL_X, CROSS_RAIL_Y, z]));

/** Каретка з блоком на рейці стійки s на позиції k → { pulley (звідки йде трос), mark (мітка висоти) }. */
function crossCarriage(S, s, k) {
  const z = crossZ(k);
  const x = s * CROSS_RAIL_X;
  const y = CROSS_RAIL_Y;
  const up = railLift(S, s, z);
  box(S, [x - 6.5, y - 6.5, z - 10], [x + 6.5, y + 6.5, z + 10], tone(FR, -0.12), { ...DET, bias: up + 1 });
  beam(S, [x - s * 6, y, z], [x - s * 11, y, z], 4, 6, tone(FR, -0.12), { ...DET, bias: up });
  const pulley = [x - s * 13, y, z];
  disc(S, pulley, [0, 1, 0], 6, P3.metal, { ...DET, thick: 3, bias: up + 1 });
  // спереду каретки: угорі — жовтий фіксатор, під ним — кругла табличка з номером (як на фото)
  tube(S, [[x, y + 6, z + 4], [x, y + 12, z + 4]], 2.2, P3.metal, { ...DET, bias: up + 1 });
  ball(S, [x, y + 13.5, z + 4], 3.2, CROSS_YELLOW, { ...DET, bias: up + 1.2 });
  disc(S, [x, y + 6.7, z - 4.5], [0, 1, 0], 3.4, CROSS_PLATE, { ...DET, thick: 0.4, bias: up + 1.1 });
  // мітка — на каретці ближче до стійки, щоб блок і фіксатор лишались видні
  return { pulley, mark: [x + s * 8, y - 3, z] };
}

/** Трос — з обода блока (центр pulley) до карабіна to. */
const crossCable = (S, pulley, to) => tube(S, [vAdd(pulley, vMul(vNorm(vSub(to, pulley)), 5)), to], 1.1, P3.cable, { ...DET, edge: false, shine: false });

/** Одинарна D-ручка: кисть hand, toward — напрям до карабіна, axis — уздовж хвату. → карабін. */
function crossDHandle(S, hand, toward, axis) {
  const u = vNorm(toward);
  const a = vNorm(axis);
  const clip = vAdd(hand, vMul(u, 9));
  const e1 = vAdd(hand, vMul(a, -5.5));
  const e2 = vAdd(hand, vMul(a, 5.5));
  tube(S, [e1, clip, e2], 1.6, P3.metal, { ...DET, edge: false });
  grip(S, [e1, e2], { w: 3.6, kind: 'detail' });
  return clip;
}

/** Канат: карабін clip, кінці в кистях. */
function crossRope(S, clip, hands) {
  for (const h of hands) {
    tube(S, [clip, h], 2.8, CROSS_ROPE, { ...DET, shine: false });
    ball(S, h, 2.6, '#15191b', { ...DET, edge: false, bias: 0.5 });
  }
  ball(S, clip, 1.8, P3.metal, DET);
}

/** Пряма коротка ручка: центр c, axis — уздовж, clip — точка кріплення троса. */
function crossBar(S, c, axis, clip) {
  const a = vNorm(axis);
  tube(S, [vAdd(c, vMul(a, -15)), vAdd(c, vMul(a, 15))], 2.6, P3.metal, DET);
  for (const k of [-1, 1]) grip(S, [vAdd(c, vMul(a, k * 6)), vAdd(c, vMul(a, k * 14))], { w: 3.4, kind: 'detail' });
  tube(S, [c, clip], 1.6, P3.metal, { ...DET, edge: false });
}

/** V-подібна ручка: карабін clip угорі, дві нахилені ручки до кистей. */
function crossVBar(S, clip, hands) {
  const top = vAdd(clip, [0, 0, -3]);
  for (const h of hands) {
    tube(S, [top, h], 2.2, P3.metal, DET);
    grip(S, [vLerp(top, h, 0.45), vAdd(h, vMul(vNorm(vSub(h, top)), 3))], { w: 3.4, kind: 'detail' });
  }
  ball(S, clip, 1.8, P3.metal, DET);
}

const CROSS_HINTS = { height: { first: 'найнижче', last: 'найвище' } };

/**
 * PICKER «Висота блока» (S1, фото krosover-vysota-23.png): сталева труба з рядом отворів 1…N (1 — внизу),
 * угорі перекладина, праворуч стійка з вагою. Номери біля отворів — через один, як на трубі в залі
 * (усі, якщо позицій мало). На вибраному отворі — каретка: жовтий фіксатор у отворі, під ним кругла
 * табличка з номером, збоку блок з тросом до ручки. Без вибору — бліда каретка посередині, без фіксатора.
 * Кнопка вибору — увесь рядок отвору (труба + номер); вибраний номер — у синій плашці.
 */
function crossHeightPicker(value, adj) {
  const n = Math.max(1, Math.min(40, Math.round(Number(adj.count)) || CROSS_N));
  const h = CROSS_HINTS.height;
  const v = Number(value);
  const sel = Number.isInteger(v) && v >= 1 && v <= n ? v : null;
  const W = 360;
  const H = 286;                          // у вікні вибору ≤ 260px заввишки при ширині 326px — без зменшення
  const RX = 168;                         // вісь труби
  const TOWER = 286;                      // ліва грань стійки з вагою
  const FLOOR_Y = 272;
  // отвори: від 30 (найвищий) до 232 (найнижчий) — каретка на N не впирається в перекладину, на 1 — у підлогу
  const step = n > 1 ? Math.min(28, 202 / (n - 1)) : 0;
  const yOf = (k) => r1(131 + ((n + 1) / 2 - k) * step);
  const every = step && step < 17 ? 2 : 1;
  const labelled = (k) => (k - 1) % every === 0;
  const fs = r1(Math.min(14, every * step * 0.7 || 14));
  const holeR = step < 14 ? 3 : 4.2;
  const out = [];
  // стійка з вагою, перекладина, підлога, труба
  out.push(el('rect', { x: TOWER, y: 14, width: 52, height: FLOOR_Y - 14, rx: 4, fill: P3.panel, stroke: FR, 'stroke-width': 3 }));
  for (let i = 0; i < 9; i++) out.push(el('rect', { x: TOWER + 7, y: FLOOR_Y - 12 - i * 7.5, width: 38, height: 5.5, rx: 1.5, fill: P3.plate }));
  out.push(el('rect', { x: 14, y: 6, width: 332, height: 12, rx: 3, fill: FR }));
  out.push(el('rect', { x: 96, y: FLOOR_Y, width: 254, height: 8, rx: 3, fill: FR }));
  out.push(el('rect', { x: RX - 12, y: 16, width: 24, height: FLOOR_Y - 16, fill: P3.metal, stroke: '#8d989c', 'stroke-width': 1.5 }));
  out.push(el('rect', { x: RX - 8, y: 18, width: 3, height: FLOOR_Y - 20, fill: '#eef2f3' }));
  // рядки отворів — кнопки вибору: прозора смуга на всю ширину, отвір, номер (через один), вибраний — у плашці
  for (let k = 1; k <= n; k++) {
    const on = sel === k;
    const y = yOf(k);
    const word = k === 1 ? h.first : k === n ? h.last : '';
    // сусіди вибраного ховаються, коли номери через один: плашка вибраного стає між ними
    const showNum = on || (labelled(k) && !(sel && every > 1 && Math.abs(k - sel) === 1));
    out.push(pickG(k, on, `${k}${word ? ` — ${word}` : ''}`,
      el('rect', { x: RX - 24, y: r1(y - Math.max(step, 9) / 2), width: TOWER - 2 - (RX - 24), height: r1(Math.max(step, 9)), fill: '#000000', 'fill-opacity': 0 })
      + el('circle', { 'data-hole': k, cx: RX, cy: y, r: holeR, fill: '#15191b', stroke: '#7d878b', 'stroke-width': 1 })
      + (on ? el('rect', { x: RX + 20, y: r1(y - fs * 0.75), width: 30, height: r1(fs * 1.5), rx: r1(fs * 0.75), fill: ACC }) : '')
      + (showNum ? text(RX + 35, r1(y + fs * 0.36), k, { 'font-size': fs, 'font-weight': 800, 'text-anchor': 'middle', fill: on ? '#ffffff' : C.ink }) : '')
      + (word && showNum ? text(RX + 56, r1(y + 4), word, { 'font-size': 11.5, fill: on ? ACC : C.muted, 'font-weight': on ? 700 : 400 }) : '')));
  }
  // каретка: вибрана — на своєму отворі, без вибору — бліда посередині, без фіксатора й номера
  const cy = sel ? yOf(sel) : yOf((n + 1) / 2);
  const wheel = [RX - 44, r1(cy + 12)];
  const hand = [40, 150];
  const toHand = vNorm([hand[0] - wheel[0], hand[1] - wheel[1], 0]);
  const from = [r1(wheel[0] + toHand[0] * 11), r1(wheel[1] + toHand[1] * 11)];
  const body = '#2b3033';
  out.push(el('g', { 'data-part': 'carriage', opacity: sel ? 1 : 0.3 },
    el('rect', { x: RX - 20, y: r1(cy - 13), width: 40, height: 51, rx: 5, fill: body, stroke: '#15191b', 'stroke-width': 1.5 })
    + el('rect', { x: RX - 17, y: r1(cy - 11), width: 34, height: 2.5, rx: 1.2, fill: '#4a5357' })
    + el('circle', { cx: RX - 15, cy: r1(cy + 34), r: 1.8, fill: '#7d878b' })
    + el('circle', { cx: RX + 15, cy: r1(cy + 34), r: 1.8, fill: '#7d878b' })
    // блок з тросом до ручки
    + el('rect', { x: RX - 38, y: r1(cy + 8), width: 18, height: 8, fill: body })
    + el('line', { x1: from[0], y1: from[1], x2: hand[0] + 6, y2: hand[1], stroke: P3.cable, 'stroke-width': 2.5 })
    + el('circle', { cx: wheel[0], cy: wheel[1], r: 11, fill: P3.metal, stroke: tone(P3.metal, -0.45), 'stroke-width': 2 })
    + el('circle', { cx: wheel[0], cy: wheel[1], r: 3.5, fill: tone(P3.metal, -0.45) })
    + path(`M${hand[0] + 6} ${hand[1]} L${hand[0] - 4} ${hand[1] - 9} M${hand[0] + 6} ${hand[1]} L${hand[0] - 4} ${hand[1] + 9}`, 2.5, tone(P3.metal, -0.3))
    + path(`M${hand[0] - 5} ${hand[1] - 10} L${hand[0] - 5} ${hand[1] + 10}`, 7, P3.rubber)
    // фіксатор у отворі: втулка і ручка (жовта, коли вибрано)
    + el('circle', { cx: RX, cy, r: 10, fill: '#9aa3a7', stroke: '#5f686c', 'stroke-width': 1.2 })
    + (sel
      ? el('circle', { cx: RX, cy, r: 7.5, fill: CROSS_YELLOW, stroke: '#8a6a00', 'stroke-width': 2 })
        + el('circle', { cx: r1(RX - 2.4), cy: r1(cy - 2.4), r: 2.2, fill: '#fff3b0' })
      : el('circle', { cx: RX, cy, r: 7.5, fill: '#c3cacd', stroke: '#6f7a7e', 'stroke-width': 2 }))
    // кругла табличка з номером позиції (як «23» на фото)
    + el('circle', { cx: RX, cy: r1(cy + 22), r: 12.5, fill: CROSS_PLATE, stroke: '#8d9394', 'stroke-width': 1.2 })
    + (sel ? text(RX, r1(cy + 27.7), sel, { 'font-size': 16, 'font-weight': 800, 'text-anchor': 'middle', fill: '#15191b' }) : '')));
  return pickerSvg(W, H, `${adj.label}: каретка на трубі з отворами, позиції 1…${n}`, out.join(''));
}

// Пози за вправами (каталог eq-crossover, interfaces.md «Межі п'ятої черги»). height — позиція блока
// на рейці (1…23), з якою зазвичай роблять вправу — лише для малюнка, клієнтові значення не підставляє.
// Обличчям до стійки (c–f) людина стоїть біля правої стійки (x > 0) — ближчої до глядача.
const CROSS_EX = {
  'eq-crossover-a': {
    name: 'Зведення рук у кросовері', how: 'блоки вгорі, ручки зводити перед собою', height: 23, both: true,
    person: {
      pelvis: [0, 30, 93], lean: 0.2,
      hand: (s) => [s * 9, 78, 112], elbowPole: (s) => [s, -0.2, 0.5],
      ankle: (s) => (s > 0 ? [11, 48, 9] : [-11, 20, 9]), kneePole: () => [0, 1, 0.2],
    },
  },
  'eq-crossover-b': {
    name: 'Зведення рук знизу вгору', how: 'блоки внизу, ручки знизу вгору перед грудьми', height: 1, both: true,
    person: {
      pelvis: [0, 28, 94], lean: 0.04,
      hand: (s) => [s * 10, 78, 146], elbowPole: (s) => [s, 0, -1],
      ankle: (s) => [s * 13, 32, 9], kneePole: () => [0, 1, 0.1],
    },
  },
  'eq-crossover-c': {
    name: 'Тяга каната до обличчя', how: 'обличчям до стійки, канат до обличчя, лікті в сторони', height: 18,
    handle: 'rope', clip: [62, 14, 159],
    person: {
      pelvis: [10, 14, 97], lean: -0.1, face: [1, 0, 0],
      hand: (s) => [36, 14 - s * 12, 160], elbowPole: (s) => [-1, -s * 0.5, 0.45],
      ankle: (s) => (s > 0 ? [16, 2, 9] : [2, 27, 9]), kneePole: () => [1, 0, 0.2],
    },
  },
  'eq-crossover-d': {
    name: 'Розгинання на трицепс', how: 'обличчям до стійки, лікті притиснуті — ручку вниз', height: 23,
    handle: 'v-bar', clip: [55, 14, 117],
    person: {
      pelvis: [24, 14, 96], lean: 0.12, face: [1, 0, 0],
      hand: (s) => [51, 14 - s * 7, 101], elbow: (s) => [31, 14 - s * 15, 115],
      ankle: (s) => [25, 14 - s * 12, 9], kneePole: () => [1, 0, 0.2],
    },
  },
  'eq-crossover-e': {
    name: 'Згинання на біцепс', how: 'обличчям до стійки, блок унизу — згинати руки', height: 1,
    handle: 'short-bar', clip: [44, 14, 123],
    person: {
      pelvis: [18, 14, 97], lean: -0.04, face: [1, 0, 0],
      hand: (s) => [43, 14 - s * 13, 128], elbow: (s) => [21, 14 - s * 16, 115],
      ankle: (s) => [19, 14 - s * 12, 9], kneePole: () => [1, 0, 0.2],
    },
  },
  'eq-crossover-f': {
    name: 'Тяга одною рукою', how: 'обличчям до стійки, ручку однією рукою до пояса', height: 12,
    handle: 'd-handle', one: -1,
    person: {
      pelvis: [12, 14, 95], lean: 0.14, face: [1, 0, 0],
      hand: (s) => (s < 0 ? [26, 31, 110] : [17, -5, 83]),
      elbowPole: (s) => (s < 0 ? [-1, 0.3, 0] : [0, -0.2, 0]),
      ankle: (s) => (s < 0 ? [28, 26, 9] : [0, 2, 9]), kneePole: () => [1, 0, 0.2],
    },
  },
};

/** Вибрана клієнту висота (ціле 1…23) або null — тоді каретка на типовій для вправи висоті. */
const crossChosen = (values) => {
  const v = Number(values && values.height);
  return Number.isInteger(v) && v >= 1 && v <= CROSS_N ? v : null;
};

// Студійні 3D-рендери кросовера (720×540, у координатах 360×270): права хромована рейка (railBottom — позиція 1,
// railTop — позиція 23) і точка ручки в руках — усі 6 вправ + порожня рама для значка меню.
const CROSS_MEDIA = {
  frame: { href: 'images/schemes/crossover-frame.webp', railTop: [249, 64], railBottom: [249, 214], handle: [236, 160] },
  'eq-crossover-a': { href: 'images/schemes/crossover-a.webp', railTop: [249, 64], railBottom: [249, 214], handle: [219, 152] },
  'eq-crossover-b': { href: 'images/schemes/crossover-b.webp', railTop: [249, 64], railBottom: [249, 214], handle: [228, 97] },
  'eq-crossover-c': { href: 'images/schemes/crossover-c.webp', railTop: [249, 64], railBottom: [249, 214], handle: [183, 92] },
  'eq-crossover-d': { href: 'images/schemes/crossover-d.webp', railTop: [249, 64], railBottom: [249, 214], handle: [229, 156] },
  'eq-crossover-e': { href: 'images/schemes/crossover-e.webp', railTop: [249, 64], railBottom: [249, 214], handle: [220, 116] },
  'eq-crossover-f': { href: 'images/schemes/crossover-f.webp', railTop: [249, 64], railBottom: [249, 214], handle: [190, 136] },
};

/** Точка на правій рейці для позиції k (1 — внизу, 23 — вгорі). */
const crossRailPoint = (media, k) => {
  const t = (k - 1) / (CROSS_N - 1);
  return {
    x: r1(media.railBottom[0] + (media.railTop[0] - media.railBottom[0]) * t),
    y: r1(media.railBottom[1] + (media.railTop[1] - media.railBottom[1]) * t),
  };
};

/** Індикатор каретки на рейці: темна планка; жовта окантовка — висоту вибрано клієнту. */
const crossCarriageOverlay = (p, chosen) => el('g', { class: 'sc-carriage' },
  el('rect', {
    x: r1(p.x - 9), y: r1(p.y - 6), width: 18, height: 12, rx: 3,
    fill: '#15191b', 'fill-opacity': chosen ? 0.85 : 0.45,
    stroke: chosen ? CROSS_YELLOW : P3.metal, 'stroke-width': 1.6,
  }));

const crossoverModule = artModule({
  id: 'crossover',
  ADJUSTMENTS: ['height', 'handle'],
  HINTS: CROSS_HINTS,
  PICKERS: { height: crossHeightPicker, handle: handlePicker },
  USES: ['height'],
  build(exerciseId, mini, values) {
    if (mini) return img(true, CROSS_MEDIA.frame.href, 'Кросовер');
    const ex0 = Object.hasOwn(CROSS_EX, exerciseId || '') ? CROSS_EX[exerciseId] : null;
    const media = ex0 ? CROSS_MEDIA[exerciseId] : CROSS_MEDIA.frame;
    if (media) {
      const pick = crossChosen(values);
      const hp = crossRailPoint(media, pick ?? (ex0 ? ex0.height : CROSS_MID));
      const label = ex0 ? `Кросовер — ${ex0.name}: ${ex0.how}` : 'Кросовер: дві стійки з вагою, блоки на рейках';
      const base = imageArt(media.href, label);
      const body = ex0 ? base : base.replace('<g class="sc-person">', '<g>');
      const cut = body.lastIndexOf('</svg>');
      return {
        svg: `${body.slice(0, cut)}${crossCarriageOverlay(hp, pick !== null)}${body.slice(cut)}`,
        markers: { height: hp, handle: { x: media.handle[0], y: media.handle[1] } },
      };
    }
    const S = scene3d({ yaw: 26, pitch: 20, mini });
    crossoverFrame(S);
    const ex = ex0;
    const chosen = crossChosen(values);
    if (!ex) {
      // без вправи — каретки посередині (або на вибраній висоті), D-ручки висять на тросах
      for (const s of [1, -1]) {
        const c = crossCarriage(S, s, chosen ?? CROSS_MID);
        if (s > 0) S.mark('height', c.mark);
        const hand = vAdd(c.pulley, [0, 0, -26]);
        crossCable(S, c.pulley, crossDHandle(S, hand, [0, 0, 1], [0, 1, 0]));
        if (s > 0) S.mark('handle', hand);
      }
      return renderScene(S, 'Кросовер: дві стійки з вагою, блоки на рейках', { maxH: 420 });
    }
    const p = ex.person;
    if (ex.both) {
      // зведення: обидва блоки, D-ручка в кожній руці; мітки — на правій (ближчій) стійці
      for (const s of [1, -1]) {
        const c = crossCarriage(S, s, chosen ?? ex.height);
        if (s > 0) S.mark('height', c.mark);
        const hand = p.hand(s);
        const clip = crossDHandle(S, hand, vSub(c.pulley, hand), [0, 0.5, 1]);
        crossCable(S, c.pulley, clip);
        if (s > 0) S.mark('handle', hand);
      }
    } else {
      const c = crossCarriage(S, 1, chosen ?? ex.height);
      S.mark('height', c.mark);
      crossCarriage(S, -1, CROSS_MID);
      const hands = [p.hand(1), p.hand(-1)];
      let clip = ex.clip;
      if (ex.handle === 'rope') crossRope(S, clip, hands);
      else if (ex.handle === 'v-bar') crossVBar(S, clip, hands);
      else if (ex.handle === 'short-bar') crossBar(S, vLerp(hands[0], hands[1], 0.5), [0, 1, 0], clip);
      else {
        const hand = p.hand(ex.one);
        clip = crossDHandle(S, hand, vSub(c.pulley, hand), [0, 0, 1]);
      }
      crossCable(S, c.pulley, clip);
      // мітка ручки: D — у кисті; канат — біля карабіна (пасма до кистей видно); V і пряма — посередині
      const mid = vLerp(hands[0], hands[1], 0.5);
      S.mark('handle', ex.handle === 'd-handle' ? p.hand(ex.one) : vLerp(clip, mid, ex.handle === 'rope' ? 0.2 : 0.5));
    }
    human(S, p);
    return renderScene(S, `Кросовер — ${ex.name}: ${ex.how}`, { maxH: 420 });
  },
});

// Мітка на грифі, висота якої залежить від нахилу лави. Вибір хвату такий самий, як у штанги.
function studioExercise(id, label, grip = null) {
  return artModule({
    id,
    ADJUSTMENTS: grip ? ['grip'] : [],
    PICKERS: grip ? { grip: gripPicker } : {},
    build: (_, mini) => img(mini, `images/schemes/${id}.webp`, label, grip ? { grip } : {}),
  });
}

export const SCHEMES = [
  plateChestPress, lateralRaise, plateShoulderPress, abStation, assistedDip, assistedPullup,
  tricepsPress, cableCurl, leverPulldown, leverRow, cablePull, latPulldown, pullupBar, crossoverModule,
  studioExercise('smith-bench', 'Жим у Сміті на горизонтальній лаві', { x: 190, y: 136 }),
  studioExercise('smith-incline', 'Жим у Сміті на похилій лаві', { x: 190, y: 94 }),
  studioExercise('crunch-mat', 'Скручування на килимку на підлозі'),
  studioExercise('crunch-decline', 'Скручування на похилій лаві'),
  studioExercise('plate-front', 'Підйом диска перед собою на прямих руках'),
  studioExercise('hyperextension', 'Гіперекстензія на похилій лаві'),
  studioExercise('dips', 'Віджимання на паралельних брусах із власною вагою'),
  studioExercise('trx-curl', 'Згинання рук на біцепс у петлях TRX, руків’я біля чола'),
  ...DUMBBELLS,
];
