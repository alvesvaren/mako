import { describe, expect, it } from 'vitest';
import createQrCode from 'qrcode-generator';

import { ALIGNMENT_SIZE, FINDER_SIZE, qrLayout } from '@/lib/qr';

const URL = 'https://jellyfin.example.com/web/#/quickconnect?code=123456';

function reference(text: string) {
  const code = createQrCode(0, 'M');
  code.addData(text);
  code.make();
  return code;
}

describe('qrLayout', () => {
  const layout = qrLayout(URL);
  const code = reference(URL);
  const inside = (row: number, col: number, corners: { row: number; col: number }[], side: number) =>
    corners.some((corner) => row >= corner.row && row < corner.row + side && col >= corner.col && col < corner.col + side);
  const inPattern = (row: number, col: number) =>
    inside(row, col, layout.finders, FINDER_SIZE) || inside(row, col, layout.alignments, ALIGNMENT_SIZE);

  it('draws a dot for every dark module outside the finder and alignment patterns, and nothing else', () => {
    const drawn = new Set(layout.dots.map(({ row, col }) => `${row}:${col}`));
    expect(drawn.size).toBe(layout.dots.length);
    for (let row = 0; row < layout.size; row++) {
      for (let col = 0; col < layout.size; col++) {
        expect(drawn.has(`${row}:${col}`)).toBe(code.isDark(row, col) && !inPattern(row, col));
      }
    }
  });

  it('puts the finders in three corners, where the code has them', () => {
    expect(layout.finders).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: layout.size - FINDER_SIZE },
      { row: layout.size - FINDER_SIZE, col: 0 },
    ]);
    for (const { row, col } of layout.finders) {
      // Dark ring, light gap, dark centre.
      expect(code.isDark(row, col)).toBe(true);
      expect(code.isDark(row + 1, col + 1)).toBe(false);
      expect(code.isDark(row + 3, col + 3)).toBe(true);
    }
  });

  it('finds the alignment patterns where the code has them', () => {
    // A version 4 code has one, centred at 26,26.
    expect(layout.size).toBe(33);
    expect(layout.alignments).toEqual([{ row: 24, col: 24 }]);
    for (const { row, col } of layout.alignments) {
      expect(code.isDark(row, col)).toBe(true);
      expect(code.isDark(row + 1, col + 1)).toBe(false);
      expect(code.isDark(row + 2, col + 2)).toBe(true);
    }
  });

  it('leaves the alignment spots under the finders empty in larger codes', () => {
    const large = qrLayout('x'.repeat(150));
    expect(large.alignments).toHaveLength(6);
    expect(large.alignments.every(({ row, col }) => !inside(row, col, large.finders, FINDER_SIZE))).toBe(true);
  });
});
