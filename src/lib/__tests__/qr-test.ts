import qrcode from 'qrcode-generator';

import { FINDER_SIZE, qrLayout } from '@/lib/qr';

const URL = 'https://jellyfin.example.com/web/#/quickconnect?code=123456';

function reference(text: string) {
  const code = qrcode(0, 'Q');
  code.addData(text);
  code.make();
  return code;
}

describe('qrLayout', () => {
  const layout = qrLayout(URL);
  const code = reference(URL);
  const inSquare = (row: number, col: number, top: number, left: number, side: number) =>
    row >= top && row < top + side && col >= left && col < left + side;
  const inFinder = (row: number, col: number) => layout.finders.some((finder) => inSquare(row, col, finder.row, finder.col, FINDER_SIZE));
  const inBadge = (row: number, col: number) => inSquare(row, col, layout.badge.start, layout.badge.start, layout.badge.length);

  it('draws every dark module outside the finders and badge, and nothing else', () => {
    const drawn = new Set(layout.runs.flatMap(({ row, col, length }) => Array.from({ length }, (_, offset) => `${row}:${col + offset}`)));
    for (let row = 0; row < layout.size; row++) {
      for (let col = 0; col < layout.size; col++) {
        const expected = code.isDark(row, col) && !inFinder(row, col) && !inBadge(row, col);
        expect(drawn.has(`${row}:${col}`)).toBe(expected);
      }
    }
  });

  it('merges neighbouring modules in a row into one run', () => {
    expect(layout.runs.some(({ length }) => length > 1)).toBe(true);
    const keys = layout.runs.map(({ row, col }) => `${row}:${col}`);
    expect(new Set(keys).size).toBe(keys.length);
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

  it('centres the badge and keeps it small enough for error correction to recover', () => {
    const { start, length } = layout.badge;
    expect(start * 2 + length).toBe(layout.size);
    expect((length * length) / (layout.size * layout.size)).toBeLessThan(0.05);
  });
});
