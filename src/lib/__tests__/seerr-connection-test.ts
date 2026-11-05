import { seerrQueries } from '@/lib/seerr';
import { bootstrap, getSession, switchTo } from '@/lib/session';

const BASE = 'https://seerr.example.com';
const JELLYFIN = 'https://jf.example.com';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>([
    ['mako.seerrUrl', 'https://seerr.example.com'],
    [
      'mako.accounts',
      JSON.stringify({
        sessions: [
          { server: 'https://jf.example.com', serverName: 'Home', token: 'token-a', userId: 'aaaa-1111', userName: 'Alice', deviceId: 'device-a' },
          { server: 'https://jf.example.com', serverName: 'Home', token: 'token-b', userId: 'bbbb2222', userName: 'Bob', deviceId: 'device-b' },
        ],
        activeId: 'aaaa-1111',
        remember: true,
      }),
    ],
  ]);
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

/** Seerr's account for each Jellyfin user, and which one its cookie is signed in as. */
const accounts: Record<string, { id: number; displayName: string; permissions: number; jellyfinUserId: string }> = {
  'token-a': { id: 1, displayName: 'Alice', permissions: 2, jellyfinUserId: 'AAAA1111' },
  'token-b': { id: 2, displayName: 'Bob', permissions: 32, jellyfinUserId: 'bbbb2222' },
};
let cookie: string | undefined;

const json = (body: unknown, status = 200) => {
  const text = body === undefined ? '' : JSON.stringify(body);
  return { ok: status < 400, status, text: async () => text, json: async () => JSON.parse(text) } as Response;
};

/** Seerr and Jellyfin as far as signing in goes: Jellyfin approves the code with the caller's token. */
const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
  const token = /Token="([^"]+)"/.exec(String((init.headers as Record<string, string> | undefined)?.Authorization))?.[1];
  if (url === `${BASE}/api/v1/auth/me`) return cookie ? json(accounts[cookie]) : json({ message: 'Unauthorized' }, 401);
  if (url === `${BASE}/api/v1/auth/jellyfin/quickconnect/initiate`) return json({ code: '123456', secret: 's' });
  if (url.startsWith(`${JELLYFIN}/QuickConnect/Authorize`)) {
    cookie = token;
    return json(undefined);
  }
  if (url === `${BASE}/api/v1/auth/jellyfin/quickconnect/authenticate`) return json({});
  throw new Error(`unexpected ${url}`);
});

async function connect() {
  const { queryFn } = seerrQueries.connection();
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return (queryFn as () => Promise<{ base: string; user: { displayName?: string | null } } | null>)();
}

const signIns = () => fetchMock.mock.calls.filter(([url]) => url.endsWith('quickconnect/initiate')).length;

beforeAll(async () => {
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  await bootstrap();
});

beforeEach(() => fetchMock.mockClear());

describe('Seerr connection across user switches', () => {
  it('signs in as the active user when Seerr has no session', async () => {
    cookie = undefined;
    expect((await connect())?.user.displayName).toBe('Alice');
    expect(signIns()).toBe(1);
  });

  it('keeps a session that belongs to the active user, whatever the id spelling', async () => {
    expect(getSession()?.userId).toBe('aaaa-1111');
    expect((await connect())?.user.displayName).toBe('Alice');
    expect(signIns()).toBe(0);
  });

  it('signs in again when the cookie belongs to the previous user', async () => {
    await switchTo('bbbb2222');
    expect((await connect())?.user.displayName).toBe('Bob');
    expect(signIns()).toBe(1);
  });
});
