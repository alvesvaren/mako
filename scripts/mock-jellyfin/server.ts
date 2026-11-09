/**
 * The mock Jellyfin server over HTTP, for running Mako in an emulator without a real server.
 *
 *   node scripts/mock-jellyfin/server.ts
 *
 * Sign in with `10.0.2.2:8096` from the Android emulator (the host's localhost) or the machine's
 * LAN address from a device. Quick Connect approves itself after a few seconds; open
 * http://localhost:8096/mock/approve to approve at once.
 *
 * Video: MOCK_VIDEO=/path/to/file.mp4 plays that file for every item. Without it, a test pattern is
 * made with ffmpeg on first use, if ffmpeg is installed.
 */
import { execFile } from 'node:child_process';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';

import { createMockJellyfin } from './handler.ts';

const PORT = Number(process.env.PORT ?? 8096);
const APPROVE_AFTER_MS = Number(process.env.MOCK_APPROVE_MS ?? 4000);
const TEST_PATTERN = join(tmpdir(), 'mako-mock-test-pattern.mp4');

const mock = createMockJellyfin({ approveAfterMs: APPROVE_AFTER_MS });

let pattern: Promise<string | undefined> | undefined;

/** Ten minutes of colour bars, a running clock and a tone: enough to try seeking, skipping and speed. */
function testPattern() {
  pattern ??= existsSync(TEST_PATTERN)
    ? Promise.resolve(TEST_PATTERN)
    : (console.log('Making a test video with ffmpeg, about a minute…'),
      promisify(execFile)('ffmpeg', [
        '-y',
        '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=24:duration=600',
        '-f', 'lavfi', '-i', 'sine=frequency=440:duration=600',
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-g', '48',
        '-c:a', 'aac', '-movflags', '+faststart', TEST_PATTERN,
      ])
        .then(() => TEST_PATTERN)
        .catch((error: Error) => {
          console.warn(`No test video: ${error.message}. Set MOCK_VIDEO to an mp4 to play one.`);
          return undefined;
        }));
  return pattern;
}

/** Streams the video file with range support, which ExoPlayer needs to seek. */
async function sendVideo(request: IncomingMessage, response: ServerResponse) {
  const file = process.env.MOCK_VIDEO ?? (await testPattern());
  if (!file) return void response.writeHead(404).end();
  const { size } = statSync(file);
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.range ?? '');
  const start = range?.[1] ? Number(range[1]) : 0;
  const end = range?.[2] ? Number(range[2]) : size - 1;
  response.writeHead(range ? 206 : 200, {
    'Content-Type': 'video/mp4',
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
    ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` }),
  });
  createReadStream(file, { start, end }).pipe(response);
}

async function toRequest(request: IncomingMessage) {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) if (typeof value === 'string') headers.set(key, value);
  return new Request(`http://${request.headers.host ?? 'localhost'}${request.url}`, { method: request.method, headers, body });
}

const server = createServer(async (request, response) => {
  const started = Date.now();
  // The web preview runs on another origin (Expo's dev server).
  response.setHeader('Access-Control-Allow-Origin', '*');
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Accept, X-Emby-Authorization');
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  try {
    const path = (request.url ?? '').split('?')[0].toLowerCase();
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end();
    } else if (path === '/mock/approve') {
      mock.approveQuickConnect();
      response.writeHead(200, { 'Content-Type': 'text/plain' }).end('Approved.\n');
    } else if (/^\/videos\/[^/]+\/stream/.test(path)) {
      await sendVideo(request, response);
    } else {
      const reply = await mock.handle(await toRequest(request));
      response.writeHead(reply.status, Object.fromEntries(reply.headers));
      if (reply.body) Readable.fromWeb(reply.body as never).pipe(response);
      else response.end();
    }
  } catch (error) {
    console.error(error);
    if (!response.headersSent) response.writeHead(500);
    response.end();
  }
  console.log(`${request.method} ${request.url} → ${response.statusCode} (${Date.now() - started} ms)`);
});

// Quick Connect codes go to the log too, for signing in without waiting.
const initiate = mock.handle;
mock.handle = async (request) => {
  const reply = await initiate(request);
  if (new URL(request.url).pathname.toLowerCase().endsWith('/quickconnect/initiate')) {
    const { Code } = (await reply.clone().json()) as { Code: string };
    console.log(`\nQuick Connect code ${Code}: approves itself in ${APPROVE_AFTER_MS / 1000} s, or open /mock/approve\n`);
  }
  return reply;
};

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Mock Jellyfin on http://localhost:${PORT}`);
  console.log(`From the Android emulator, sign in with 10.0.2.2:${PORT}`);
});
