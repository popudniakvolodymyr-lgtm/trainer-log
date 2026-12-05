// Тяга нижнього (горизонтального) блоку, SHUA, eq-26 — за фото gym/my-photos/tyaga-nyzhnoho-bloku.png,
// ракурс ¾ (новий контракт art/MARKERS/PICKERS): стійка з вагою попереду, довга лава, упор для ніг,
// нижній блок і трос до ручки. Регулювань немає — лише «Ручка» на карабіні (5 ручок, спільні для
// всіх блокових тяг; малюнки — у вікні вибору).

import { imageArt, imageMiniArt } from './svg.js';
import {
  P3, scene3d, renderScene, artModule, beam, box, disc, tube, tower, cable, floorShadow, human, handlePicker,
} from './upper.js';

export const id = 'low-row';
export const ADJUSTMENTS = ['handle'];
export const HINTS = {};
export const PICKERS = { handle: handlePicker };

const FR = P3.frame;

function build(exerciseId, mini) {
  return {
    svg: mini
      ? imageMiniArt('images/schemes/low-row.webp')
      : imageArt('images/schemes/low-row.webp', 'Тяга горизонтального блоку: сидячи на лаві, стопи в упорі — ручку до живота'),
    markers: { handle: { x: 232, y: 144 } },
  };
}

const mod = artModule({ id, ADJUSTMENTS, HINTS, PICKERS, build });
export const art = mod.art;
export const MARKERS = mod.MARKERS;
