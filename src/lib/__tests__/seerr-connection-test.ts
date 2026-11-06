import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { seerrQueries } from '@/lib/seerr';
import { bootstrap, getSession, switchTo } from '@/lib/session';
import { seedStorage } from '@test/native';

const BASE = 'https://seerr.example.com';
const JELLYFIN = 'https://jf.example.com';

/** Seerr's account for each Jellyfin user, and which one its cookie is signed in as. */
const accounts: Record<string, { id: number; displayName: string; permissions: number; jellyfinUserId: string }> = {
  'token-a': { id: 1, displayName: 'Alice', permissions: 2, jellyfinUserId: 'AAAA1111' },
  'token-b': { id: 2, displayName: 'Bob', permissions: 32, jellyfinUserId: 'bbbb2222' },
};
let cookie: string | undefined;
let signIns = 0;

/** Seerr and Jellyfin as far as signing in goes: Jellyfin approves the code with the caller's token. */
const network = setupServer(
  http.get(`${BASE}/api/v1/auth/me`, () => (cookie ? HttpResponse.json(accounts[cookie]) : HttpResponse.json({ message: 'Unauthorized' }, { status: 401 }))),
  http.post(`${BASE}/api/v1/auth/jellyfin/quickconnect/initiate`, () => {
    signIns++;
    return HttpResponse.json({ code: '123456', secret: 's' });
  }),
  http.post(`${JELLYFIN}/QuickConnect/Authorize`, ({ request }) => {
    cookie = /Token="([^"]+)"/.exec(request.headers.get('Authorization') ?? '')?.[1];
    return new HttpResponse(null, { status: 204 });
  }),
  http.post(`${BASE}/api/v1/auth/jellyfin/quickconnect/authenticate`, () => HttpResponse.json({})),
);

async function connect() {
  const { queryFn } = seerrQueries.connection();
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return (queryFn as () => Promise<{ base: string; user: { displayName?: string | null } } | null>)();
}

beforeAll(async () => {
  network.listen({ onUnhandledFrame: 'error' });
  seedStorage({
    'mako.seerrUrl': BASE,
    'mako.accounts': {
      sessions: [
        { server: JELLYFIN, serverName: 'Home', token: 'token-a', userId: 'aaaa-1111', userName: 'Alice', deviceId: 'device-a' },
        { server: JELLYFIN, serverName: 'Home', token: 'token-b', userId: 'bbbb2222', userName: 'Bob', deviceId: 'device-b' },
      ],
      activeId: 'aaaa-1111',
      remember: true,
    },
  });
  await bootstrap();
});

afterAll(() => network.close());

beforeEach(() => {
  signIns = 0;
});

describe('Seerr connection across user switches', () => {
  it('signs in as the active user when Seerr has no session', async () => {
    cookie = undefined;
    expect((await connect())?.user.displayName).toBe('Alice');
    expect(signIns).toBe(1);
  });

  it('keeps a session that belongs to the active user, whatever the id spelling', async () => {
    expect(getSession()?.userId).toBe('aaaa-1111');
    expect((await connect())?.user.displayName).toBe('Alice');
    expect(signIns).toBe(0);
  });

  it('signs in again when the cookie belongs to the previous user', async () => {
    await switchTo('bbbb2222');
    expect((await connect())?.user.displayName).toBe('Bob');
    expect(signIns).toBe(1);
  });
});
