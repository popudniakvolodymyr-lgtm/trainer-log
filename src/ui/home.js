import { h } from './dom.js';
import { catIcon } from '../core/reminders.js';

const symbols = {
  menu: 'M2 10v4m3-7v10m3-8v6m0-3h8m0-3v6m3-8v10m3-7v4',
  today: 'M13 2 4 14h7l-1 8 10-13h-8z',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM8 3v4m8-4v4M3 10h18M8 15h2m4 0h2',
  measures: 'M3 15 15 3l6 6L9 21zM12 6l3 3M9 9l2 2m-5 1 3 3',
  muscles: 'M7 13 5 8l3-5h4l1 3-3 1 1 6c4-6 11-2 10 3-1 5-14 7-18 1l2-9M8 14l3-1',
  stats: 'M4 20V10m8 10V4m8 16v-7',
  program: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 12h6m-6 4h4',
  goals: 'M21 12a9 9 0 1 1-9-9m4 9a4 4 0 1 1-4-4m0 4 9-9m-4 0v4h4',
  exchange: 'M3 8h17l-4-4m5 12H4l4 4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6',
  favorite: 'm12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.3-5.7-3-5.7 3 1.1-6.3L2.8 9.7l6.4-.9z',
  recent: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l3 2',
  settings: 'M4 7h3m4 0h9M4 17h9m4 0h3M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
};

export function glyph(name, size = 20) {
  return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' },
  h('path', { d: symbols[name] }));
}

export function homeHeader(title, summary, actions = null) {
  const date = new Date().toLocaleDateString('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
  return h('section', { class: 'home-hero' },
    h('div', { class: 'hero-profile' },
      h('div', { class: 'hero-info' }, h('div', { class: 'hero-date' }, date),
        h('h1', null, title), h('div', { class: 'hero-summary' }, summary)),
      h('img', { class: 'hero-cat', src: catIcon, alt: 'Штрих', width: 86, height: 86 })),
    actions);
}

export function homeSearch(input) {
  return h('label', { class: 'home-search' }, glyph('search', 21), input);
}
