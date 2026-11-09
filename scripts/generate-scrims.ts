/**
 * Writes the scrims behind home's hero: white images that fade along one axis, tinted to the background
 * in the app. Run with `node scripts/generate-scrims.ts` after changing a fade.
 */
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

type Stop = readonly [position: number, alpha: number];

const LENGTH = 256;
const SCRIMS = [
  { file: 'scrim-left.png', axis: 'x', stops: [[0.1875, 1], [0.625, 0.6], [1, 0]] },
  { file: 'scrim-bottom.png', axis: 'y', stops: [[0, 0], [0.45, 0.65], [1, 0.9]] },
] as const;

/** The alpha at `position`, 0–1, between the stops around it. */
function alphaAt(stops: readonly Stop[], position: number) {
  const after = stops.findIndex(([stop]) => stop >= position);
  if (after <= 0) return after === 0 ? stops[0][1] : stops.at(-1)![1];
  const [fromStop, from] = stops[after - 1];
  const [toStop, to] = stops[after];
  return from + ((to - from) * (position - fromStop)) / (toStop - fromStop);
}

function chunk(type: string, data: Buffer) {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}

/** An 8-bit RGBA PNG, one pixel thick across the axis it does not fade along. */
function png(axis: 'x' | 'y', stops: readonly Stop[]) {
  const alphas = Array.from({ length: LENGTH }, (_, index) => Math.round(alphaAt(stops, index / (LENGTH - 1)) * 255));
  const scanlines = axis === 'x' ? [alphas] : alphas.map((alpha) => [alpha]);
  const pixels = Buffer.from(scanlines.flatMap((line) => [0, ...line.flatMap((alpha) => [255, 255, 255, alpha])]));

  const header = Buffer.alloc(13);
  header.writeUInt32BE(axis === 'x' ? LENGTH : 1, 0);
  header.writeUInt32BE(axis === 'x' ? 1 : LENGTH, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

for (const { file, axis, stops } of SCRIMS) writeFileSync(new URL(`../assets/images/${file}`, import.meta.url), png(axis, stops));
