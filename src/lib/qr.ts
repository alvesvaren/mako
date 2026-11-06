import qrcode from 'qrcode-generator';

/** A horizontal stretch of dark modules, drawn as one rounded pill. */
export type QrRun = { row: number; col: number; length: number };

export type QrLayout = {
  /** Modules along each side. */
  size: number;
  /** Dark modules outside the finder patterns and the badge, merged along each row. */
  runs: QrRun[];
  /** Top-left corners of the three 7×7 finder patterns, drawn as shapes of their own. */
  finders: { row: number; col: number }[];
  /** The square of modules left clear in the middle for a badge: its first module and its side. */
  badge: { start: number; length: number };
};

export const FINDER_SIZE = 7;

/**
 * A QR code broken into shapes to draw. Quartile error correction recovers the modules the badge
 * covers with plenty to spare; a badge of `badgeModules` (rounded up to center on the grid) covers
 * under 4% of a code this app shows.
 */
export function qrLayout(text: string, badgeModules = 7): QrLayout {
  const code = qrcode(0, 'Q');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();

  const finders = [
    { row: 0, col: 0 },
    { row: 0, col: size - FINDER_SIZE },
    { row: size - FINDER_SIZE, col: 0 },
  ];
  // Every QR code has an odd side, so an odd badge sits exactly in the middle.
  const badgeLength = badgeModules + ((size - badgeModules) % 2);
  const badge = { start: (size - badgeLength) / 2, length: badgeLength };

  const within = (value: number, start: number, length: number) => value >= start && value < start + length;
  const covered = (row: number, col: number) =>
    finders.some((finder) => within(row, finder.row, FINDER_SIZE) && within(col, finder.col, FINDER_SIZE)) ||
    (within(row, badge.start, badge.length) && within(col, badge.start, badge.length));

  const runs: QrRun[] = [];
  for (let row = 0; row < size; row++) {
    let start = -1;
    for (let col = 0; col <= size; col++) {
      const dark = col < size && code.isDark(row, col) && !covered(row, col);
      if (dark && start < 0) start = col;
      if (!dark && start >= 0) {
        runs.push({ row, col: start, length: col - start });
        start = -1;
      }
    }
  }
  return { size, runs, finders, badge };
}
