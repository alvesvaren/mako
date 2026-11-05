import * as SecureStore from 'expo-secure-store';

import { authorization, buildUrl } from './jellyfin/api';
import { MAX_BITRATE } from './jellyfin/device-profile';
import { getSession } from './session';

const SETTING_KEY = 'maxBitrate';

/** Fixed limits offered in Settings, in bits per second. */
export const BITRATE_CHOICES = [120, 60, 40, 20, 10, 4].map((mbit) => mbit * 1_000_000);

/** `auto` measures the connection to the server; a number is a fixed limit. */
export type BitrateSetting = 'auto' | number;

/** Lowest limit auto picks, so a slow measurement still gets watchable video. */
const MIN_AUTO = 1_500_000;

/** Share of the measured throughput a stream may use, leaving room for dips (as jellyfin-web does). */
const HEADROOM = 0.7;

/**
 * Download sizes, small first so a slow link isn't kept busy for long. Each bigger one runs only while
 * the last finished too fast to time well.
 */
const SIZES = [1_000_000, 4_000_000, 16_000_000, 48_000_000];

/** A download at least this long gives a usable figure. */
const ENOUGH_MS = 1000;

export async function getBitrateSetting(): Promise<BitrateSetting> {
  const stored = Number(await SecureStore.getItemAsync(SETTING_KEY));
  return BITRATE_CHOICES.includes(stored) ? stored : 'auto';
}

export async function setBitrateSetting(setting: BitrateSetting) {
  if (setting === 'auto') await SecureStore.deleteItemAsync(SETTING_KEY);
  else await SecureStore.setItemAsync(SETTING_KEY, String(setting));
}

/**
 * One download from the server's bitrate test, timed from the response headers so the connection setup
 * and round trip (large over a VPN) don't count against the throughput.
 */
async function download(server: string, token: string, bytes: number) {
  const response = await fetch(buildUrl(server, 'Playback/BitrateTest', { size: bytes }), {
    headers: { Authorization: authorization(token) },
  });
  if (!response.ok) throw new Error(`BitrateTest → ${response.status}`);
  const started = Date.now();
  const { byteLength } = await response.arrayBuffer();
  const ms = Math.max(Date.now() - started, 1);
  return { ms, bitsPerSecond: (byteLength * 8 * 1000) / ms };
}

let measurement: { server: string; result: Promise<number | null> } | undefined;

/**
 * The connection's throughput to the signed-in server, measured once per app start and server; null
 * when it couldn't be measured.
 */
export function measureThroughput(): Promise<number | null> {
  const session = getSession();
  if (!session) return Promise.resolve(null);
  if (measurement?.server !== session.server) {
    const { server, token } = session;
    const run = async () => {
      let result = { ms: 0, bitsPerSecond: 0 };
      for (const bytes of SIZES) {
        result = await download(server, token, bytes);
        if (result.ms >= ENOUGH_MS) break;
      }
      return result.bitsPerSecond;
    };
    // A failed measurement is retried on the next stream instead of being kept.
    const result = run().catch(() => {
      measurement = undefined;
      return null;
    });
    measurement = { server, result };
  }
  return measurement.result;
}

/** Measures ahead of the first stream when the setting is auto, so starting playback doesn't wait. */
export async function warmUpThroughput() {
  if ((await getBitrateSetting()) === 'auto') await measureThroughput();
}

/** The limit auto picks for a measured throughput. */
export function autoBitrate(throughput: number | null) {
  if (throughput === null) return MAX_BITRATE;
  return Math.round(Math.min(MAX_BITRATE, Math.max(MIN_AUTO, throughput * HEADROOM)));
}

/** The bitrate limit for the next stream: the fixed setting, or the measured one. */
export async function maxBitrate() {
  const setting = await getBitrateSetting();
  return setting === 'auto' ? autoBitrate(await measureThroughput()) : setting;
}
