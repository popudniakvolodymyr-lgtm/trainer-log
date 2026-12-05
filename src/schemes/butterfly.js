// «Метелик» (SHUA, eq-03) — за фото gym/my-photos/metelyk.png, студійний 3D-рендер (WebP) + інтерактивні мітки.
// Регулювання: позиція ручок — диск зверху; висота сидіння — фіксатор на хромованій штанзі. Обидва — ⚠ приблизно (по 5).
// Вправи: «Зведення рук» (eq-03-a) — спиною до спинки, руки на ручках;
// «Відведення рук назад» (eq-03-b) — грудьми до спинки, обличчям до вежі.

import { C, el, esc, text, imageArt } from './svg.js';
import { P3, heightPicker } from './upper.js';

export const id = 'butterfly';
export const ADJUSTMENTS = ['handles-pos', 'seat'];
export const HINTS = {
  'handles-pos': { first: 'ближче до грудей', last: 'найширше розведені' },
  seat: { first: 'найнижче', last: 'найвище' },
};

/** Вигляд зверху: як розведені ручки на позиції k (1 — перед грудьми, остання — найширше). */
function handlesPicker(value, adj) {
  const n = Math.max(1, Math.min(12, Number(adj.count) || 5));
  const sel = Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= n ? Number(value) : null;
  const W = 330;
  const H = 214;
  const cx = 165;
  const cy = 44;
  const len = 104;
  const ang = (k) => (12 + ((k - 1) / Math.max(n - 1, 1)) * 70) * (Math.PI / 180);
  const at = (k, r, s) => [cx + s * Math.sin(ang(k)) * r, cy + Math.cos(ang(k)) * r];
  const r1 = (v) => Math.round(v * 10) / 10;
  const parts = [];
  parts.push(el('rect', { x: cx - 36, y: cy - 30, width: 72, height: 12, rx: 6, fill: P3.padShua }));
  parts.push(el('ellipse', { cx, cy: cy - 6, rx: 27, ry: 10, fill: P3.shirt }));
  parts.push(el('circle', { cx, cy: cy - 6, r: 10, fill: P3.skin, stroke: '#b58d6c', 'stroke-width': 1.2 }));
  for (let k = 1; k <= n; k++) {
    const on = sel === k;
    const hint = k === 1 ? `1 — ${HINTS['handles-pos'].first}` : k === n ? `${n} — ${HINTS['handles-pos'].last}` : String(k);
    let inner = el('title', {}, esc(hint));
    for (const s of [1, -1]) {
      const [x, y] = at(k, len, s);
      inner += el('line', {
        x1: cx, y1: cy, x2: r1(x), y2: r1(y), stroke: on ? C.accent : '#b8c2be',
        'stroke-width': on ? 5 : 2, 'stroke-linecap': 'round', opacity: s === 1 || on ? 1 : 0.6,
      });
      if (on) inner += el('rect', { x: r1(x - 5), y: r1(y - 9), width: 10, height: 18, rx: 5, fill: P3.rubber });
    }
    const [nx, ny] = at(k, len + 22, 1);
    inner += el('circle', { cx: r1(nx), cy: r1(ny), r: 14, fill: on ? C.accent : '#ffffff', stroke: on ? C.accent : '#9aa6a2', 'stroke-width': 1.5 })
      + text(r1(nx), r1(ny + 5.5), k, { 'font-size': 15, 'font-weight': 800, 'text-anchor': 'middle', fill: on ? '#ffffff' : C.ink });
    parts.push(el('g', { 'data-pick': k, class: on ? 'pk is-on' : 'pk', 'aria-label': hint }, inner));
  }
  parts.push(el('circle', { cx, cy, r: 5, fill: P3.metal, stroke: C.metalEdge, 'stroke-width': 2 }));
  const h = HINTS['handles-pos'];
  parts.push(text(12, H - 12, `1 — ${h.first} … ${n} — ${h.last}`, { 'font-size': 13, fill: C.ink }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="picker-svg" role="img"`
    + ` aria-label="${esc(adj.label)}: вигляд зверху" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif">`
    + `${el('rect', { x: 0, y: 0, width: W, height: H, fill: P3.bg })}${parts.join('')}</svg>`;
}

export const PICKERS = {
  'handles-pos': handlesPicker,
  seat: heightPicker('seat', HINTS),
};

const MINI_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" class="scheme-mini" aria-hidden="true">'
  + '<ellipse cx="60" cy="91" rx="46" ry="7" fill="#dfe6ec"/>'
  + '<rect x="18" y="12" width="28" height="72" rx="4.5" fill="#37414a"/>'
  + '<rect x="25" y="18" width="16" height="58" rx="2.5" fill="#c5cfd6"/>'
  + '<path d="M36 82 L80 90" stroke="#37414a" stroke-width="5.5" stroke-linecap="round"/>'
  + '<path d="M38 14 L76 11" stroke="#37414a" stroke-width="5.5" stroke-linecap="round"/>'
  + '<path d="M62 13 L79 89" stroke="#37414a" stroke-width="5.5" stroke-linecap="round"/>'
  + '<rect x="61" y="38" width="12" height="26" rx="4.5" fill="#2d4740"/>'
  + '<rect x="66" y="65" width="24" height="8" rx="3.5" fill="#2d4740"/>'
  + '<path d="M68 12 C52 15, 45 25, 44 50" fill="none" stroke="#37414a" stroke-width="5" stroke-linecap="round"/>'
  + '<path d="M74 12 C92 16, 100 26, 100 54" fill="none" stroke="#37414a" stroke-width="5" stroke-linecap="round"/>'
  + '<circle cx="71" cy="12" r="6" fill="#d5dde3"/></svg>';

const FRONT_SVG = imageArt(
  'images/schemes/butterfly-a.webp',
  'Схема «Метелика» — зведення рук: спиною до спинки, руки на ручках',
);
const BACK_SVG = imageArt(
  'images/schemes/butterfly-b.webp',
  'Схема «Метелика» — відведення рук назад: грудьми до спинки, ручки попереду',
);

const POS = Object.freeze({
  'handles-pos': { x: 204, y: 34 },
  seat: { x: 236, y: 219 },
});

export function art({ exerciseId = null, mini = false } = {}) {
  if (mini) return MINI_SVG;
  return exerciseId === 'eq-03-b' ? BACK_SVG : FRONT_SVG;
}

export function MARKERS() {
  return { 'handles-pos': { ...POS['handles-pos'] }, seat: { ...POS.seat } };
}
