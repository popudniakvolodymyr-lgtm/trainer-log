import test from 'node:test';
import assert from 'node:assert/strict';
import { accuniqValues, readAccuniq } from '../src/core/accuniq.js';
import { deflateSync } from 'node:zlib';

const date = '2026-12-01';
const cells = ['ACCUNIQ', '03.10.2026 11:23:59',
  ...[80, 45, 12, 4, 19, 80, 25, 33, 19, 25, 19, '23,8'].map(n => n + ' (10 - 35)')];
const expected = { date: '2026-10-03', values: { weight: 80, water: 45, protein: 12, mineral: 4,
  'fat-mass': 19, bmi: 25, muscle: 33, 'fat-pct': 23.8 } };

test('PDF Accuniq · ASCII85, Deflate, кома та діапазони', async () => {
  const raw = cells.map(v => '(' + v.replace(/[()]/g, '\\$&') + ') Tj').join('\n');
  const bytes = deflateSync(raw);
  let text = '';
  for (let i = 0; i < bytes.length; i += 4) {
    const part = bytes.subarray(i, i + 4);
    let n = Buffer.concat([part, Buffer.alloc(4)]).readUInt32BE();
    let letters = '';
    for (let j = 0; j < 5; j++) {
      letters = String.fromCharCode(33 + n % 85) + letters;
      n = Math.floor(n / 85);
    }
    text += letters.slice(0, part.length + 1);
  }
  const file = new Blob(['%PDF-1.4\n<< /Filter [ /ASCII85Decode /FlateDecode ] /Length ' + (text.length + 2)
    + ' >>\nstream\n' + text + '~>endstream\n%%EOF']);
  assert.deepEqual(await readAccuniq(file, date), expected);
});

test('непідтриманий PDF, неузгоджені поля та майбутня дата не формують замір', async () => {
  await assert.rejects(readAccuniq(new Blob(['%PDF-1.4']), date));
  assert.throws(() => accuniqValues(cells.slice(0, -1).join(' '), date));
  assert.throws(() => accuniqValues(cells.join(' ').replace('80', '90'), date));
  assert.throws(() => accuniqValues(cells.join(' '), '2026-09-01'));
  assert.throws(() => accuniqValues(cells.slice(1).join(' '), date));
});
