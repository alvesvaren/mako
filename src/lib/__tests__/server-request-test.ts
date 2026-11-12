import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { classifyError } from '@/lib/errors';
import { NoAnswerError, serverRequest } from '@/lib/jellyfin/api';

/** A server that never answers, the way an address behind a VPN that is off does: fetch hangs until aborted. */
function silentServer() {
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, { signal }: RequestInit) =>
        new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))),
    ),
  );
}

describe('serverRequest', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up on a server that does not answer, as unreachable', async () => {
    silentServer();
    const request = serverRequest('https://jf.example.com', 'Items', z.unknown());
    const failed = expect(request).rejects.toBeInstanceOf(NoAnswerError);
    await vi.runAllTimersAsync();
    await failed;
    expect(classifyError(await request.catch((error: unknown) => error), true)).toBe('unreachable');
  });

  it('still cancels when the caller aborts, without calling it unanswered', async () => {
    silentServer();
    const controller = new AbortController();
    const request = serverRequest('https://jf.example.com', 'Items', z.unknown(), { signal: controller.signal });
    controller.abort();
    await expect(request).rejects.toThrow('Aborted');
    await expect(request).rejects.not.toBeInstanceOf(NoAnswerError);
  });

  it('waits as long as it takes for an answer that has started', async () => {
    let finish: (body: string) => void = () => {};
    vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, text: () => new Promise<string>((resolve) => (finish = resolve)) }));
    const request = serverRequest('https://jf.example.com', 'Items', z.object({ Id: z.string() }));
    await vi.advanceTimersByTimeAsync(60_000);
    finish('{"Id":"a"}');
    await expect(request).resolves.toEqual({ Id: 'a' });
  });
});
