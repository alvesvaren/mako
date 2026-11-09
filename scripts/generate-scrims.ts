/**
 * Writes the scrim behind home's hero: a white image that fades towards the left and the bottom of the
 * screen, tinted to the background in the app. One image and not one per fade, so the GPU blends a single
 * full-screen layer each frame. Run with `node scripts/generate-scrims.ts` after changing a fade.
 */
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

type Stop = readonly [position: number, alpha: number];

const SIZE = 256;
/** The share of the screen's width the left fade covers, from its left edge, and how it fades across that. */
const LEFT = { width: 0.8, stops: [[0.1875, 1], [0.625, 0.6], [1, 0]] } as const;
/** Where down the screen the bottom fade starts, and how it fades from there to the bottom edge. */
const BOTTOM = { top: 0.35, stops: [[0, 0], [0.45, 0.65], [1, 0.9]] } as const;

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

/** The two fades laid over each other at a point on the screen, 0–1 on both axes. */
function alphaOn(x: number, y: number) {
  const left = alphaAt(LEFT.stops, x / LEFT.width);
  const bottom = alphaAt(BOTTOM.stops, (y - BOTTOM.top) / (1 - BOTTOM.top));
  return 1 - (1 - left) * (1 - bottom);
}

function png() {
  const axis = Array.from({ length: SIZE }, (_, index) => index / (SIZE - 1));
  const pixels = Buffer.from(axis.flatMap((y) => [0, ...axis.flatMap((x) => [255, 255, 255, Math.round(alphaOn(x, y) * 255)])]));

  const header = Buffer.alloc(13);
  header.writeUInt32BE(SIZE, 0);
  header.writeUInt32BE(SIZE, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0))]);
}

writeFileSync(new URL('../assets/images/scrim-home.png', import.meta.url), png());
