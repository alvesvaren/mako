import createQrCode from 'qrcode-generator';

type Position = { row: number; col: number };

export type QrLayout = {
  /** Modules along each side. */
  size: number;
  /** Dark modules outside the finder and alignment patterns, each drawn as a dot. */
  dots: Position[];
  /** Top-left corners of the three 7×7 finder patterns, drawn as shapes of their own. */
  finders: Position[];
  /** Top-left corners of the 5×5 alignment patterns, drawn as shapes of their own. */
  alignments: Position[];
};

export const FINDER_SIZE = 7;
export const ALIGNMENT_SIZE = 5;

/**
 * Centres of a version's alignment patterns along one axis, per the QR specification: the first at
 * 6, the last 7 from the far edge, and the rest evenly spaced between them on even positions.
 */
function alignmentAxis(version: number) {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const size = version * 4 + 17;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const axis = [6];
  for (let position = size - 7; axis.length < count; position -= step) axis.splice(1, 0, position);
  return axis;
}

/**
 * A QR code broken into shapes to draw, at medium error correction. The finder and alignment
 * patterns are drawn whole rather than as dots: scanners locate the code by their exact proportions.
 */
export function qrLayout(text: string): QrLayout {
  const code = createQrCode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  const version = (size - 17) / 4;

  const finders = [
    { row: 0, col: 0 },
    { row: 0, col: size - FINDER_SIZE },
    { row: size - FINDER_SIZE, col: 0 },
  ];
  const within = (point: Position, corner: Position, side: number) =>
    point.row >= corner.row && point.row < corner.row + side && point.col >= corner.col && point.col < corner.col + side;
  const inFinder = (point: Position) => finders.some((finder) => within(point, finder, FINDER_SIZE));

  const axis = alignmentAxis(version);
  const half = (ALIGNMENT_SIZE - 1) / 2;
  const alignments = axis
    .flatMap((row) => axis.map((col) => ({ row, col })))
    // The three spots the finder patterns take have none.
    .filter((centre) => !inFinder(centre))
    .map(({ row, col }) => ({ row: row - half, col: col - half }));

  const dots: Position[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const point = { row, col };
      if (code.isDark(row, col) && !inFinder(point) && !alignments.some((corner) => within(point, corner, ALIGNMENT_SIZE))) dots.push(point);
    }
  }
  return { size, dots, finders, alignments };
}
