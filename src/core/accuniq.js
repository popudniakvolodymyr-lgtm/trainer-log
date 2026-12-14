import { validateValues, validMeasureDate } from './measure.js';

// Односторінковий шаблон xhtml2pdf з листа Accuniq. Читаємо лише текстові оператори.
function ascii85(input) {
  const out = [];
  let n = 0, length = 0;
  function emit(count) {
    if (n > 0xffffffff) throw Error();
    for (let i = 0; i < count; i++) out.push((n >>> (24 - 8 * i)) & 255);
    n = length = 0;
  }
  for (const c of input.replace(/\s/g, '')) {
    if (c === 'z' && !length) { emit(4); continue; }
    const digit = c.charCodeAt(0) - 33;
    if (digit < 0 || digit > 84) throw Error();
    n = n * 85 + digit;
    if (++length === 5) emit(4);
  }
  if (length === 1) throw Error();
  if (length) {
    for (let i = length; i < 5; i++) n = n * 85 + 84;
    emit(length - 1);
  }
  return Uint8Array.from(out);
}

export function accuniqValues(text, today) {
  const stamp = text.match(/\b(\d\d)\.(\d\d)\.(\d{4})\s+\d\d:\d\d:\d\d\b/);
  if (!stamp || !text.includes('ACCUNIQ')) throw Error();
  const date = validMeasureDate([stamp[3], stamp[2], stamp[1]].join('-'), today);
  // У цьому шаблоні 5 + 4 + 3 комірки містять результат перед діапазоном норми.
  const cells = [...text.replaceAll(',', '.').matchAll(/(?:^|\s)(\d+(?:\.\d+)?)\s*\(\s*\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?\s*\)/g)]
    .map(m => Number(m[1]));
  const [weight, water, protein, mineral, fat, w, bmi, muscle, f, b, fm, percent] = cells;
  if (!date || !percent || weight !== w || fat !== f || f !== fm || bmi !== b
    || Math.abs(fat / weight * 100 - percent) > 0.6) throw Error();
  const result = validateValues({ weight, water, protein, mineral, 'fat-mass': fat, bmi, muscle, 'fat-pct': percent });
  if (!result.ok) throw Error();
  return { date, values: result.values };
}

export async function readAccuniq(file, today) {
  if (file.size > 3000000) throw Error();
  const pdf = new TextDecoder('latin1').decode(await file.arrayBuffer());
  if (!pdf.startsWith('%PDF-') || pdf.includes('/Encrypt')) throw Error();
  const streams = [...pdf.matchAll(/\/Filter\s*\[\s*\/ASCII85Decode\s+\/FlateDecode\s*\]\s*\/Length\s+\d+\s*>>\s*stream\r?\n([\s\S]*?)~>/g)];
  if (streams.length !== 1 || streams[0][1].length > 150000) throw Error();
  const reader = new Blob([ascii85(streams[0][1])]).stream()
    .pipeThrough(new DecompressionStream('deflate')).getReader();
  let raw = '';
  const decoder = new TextDecoder('latin1');
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    raw += decoder.decode(value);
    if (raw.length > 1000000) { await reader.cancel(); throw Error(); }
  }
  const cells = [...raw.matchAll(/\(((?:\\.|[^\\()\r\n])*)\)\s*Tj/g)]
    .map(m => m[1].replace(/\\([()])/g, '$1'));
  return accuniqValues(cells.join('\n'), today);
}
