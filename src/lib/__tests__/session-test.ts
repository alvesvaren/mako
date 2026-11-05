import type * as SessionModule from '@/lib/session';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

type Store = Map<string, string>;

const SERVER = { server: 'https://jf.example.com', serverName: 'Home' };
const alice = { ...SERVER, token: 'token-a', userId: 'a', userName: 'Alice', deviceId: 'device-a' };
const bob = { ...SERVER, token: 'token-b', userId: 'b', userName: 'Bob', deviceId: 'device-b' };
const carol = { ...SERVER, token: 'token-c', userId: 'c', userName: 'Carol', deviceId: 'device-c' };

/** A fresh app start: the module's state is rebuilt from what storage holds. */
async function launch(stored: Record<string, unknown> = {}) {
  jest.resetModules();
  const { store } = jest.requireMock<{ store: Store }>('expo-secure-store');
  store.clear();
  Object.entries(stored).forEach(([key, value]) => store.set(key, typeof value === 'string' ? value : JSON.stringify(value)));
  const session = jest.requireActual<typeof SessionModule>('@/lib/session');
  await session.bootstrap();
  return { session, store };
}

/** Starts again on what the previous run left in storage. */
async function relaunch(store: Store) {
  return launch(Object.fromEntries(store));
}

const saved = (store: Store) => JSON.parse(store.get('mako.accounts') ?? 'null');

describe('first launch', () => {
  it('starts signed out with nothing saved', async () => {
    const { session, store } = await launch();
    expect(session.getSession()).toBeNull();
    expect(session.getAccounts()).toEqual({ sessions: [], activeId: null, remember: true });
    expect(store.size).toBe(0);
  });
});

describe('migration from a single stored session', () => {
  const { deviceId, ...legacy } = alice;

  it('keeps the user signed in with the device id their token was issued to', async () => {
    const { session, store } = await launch({ 'mako.session': legacy, 'mako.deviceId': deviceId });
    expect(session.getSession()).toEqual(alice);
    expect(session.getDeviceId()).toBe('device-a');
    expect(saved(store)).toEqual({ sessions: [alice], activeId: 'a', remember: true });
    expect([...store.keys()]).toEqual(['mako.accounts']);
  });

  it('drops a leftover device id from a signed-out install', async () => {
    const { session, store } = await launch({ 'mako.deviceId': deviceId });
    expect(session.getSession()).toBeNull();
    expect(store.size).toBe(0);
  });

  it('starts signed out when the old session is unreadable', async () => {
    const { session } = await launch({ 'mako.session': '{not json', 'mako.deviceId': deviceId });
    expect(session.getSession()).toBeNull();
  });

  it('prefers the saved users over a stale old session', async () => {
    const { session, store } = await launch({
      'mako.accounts': { sessions: [bob], activeId: 'b', remember: true },
      'mako.session': legacy,
    });
    expect(session.getSession()).toEqual(bob);
    expect(store.has('mako.session')).toBe(false);
  });
});

describe('signing in', () => {
  it('adds a user beside the others and makes them active', async () => {
    const { session, store } = await launch();
    await session.signIn(alice);
    await session.signIn(bob);
    expect(session.getSession()).toEqual(bob);
    expect(session.getDeviceId()).toBe('device-b');
    expect(saved(store)).toEqual({ sessions: [alice, bob], activeId: 'b', remember: true });
  });

  it('replaces a user who signs in again, keeping their place', async () => {
    const { session } = await launch();
    await session.signIn(alice);
    await session.signIn(bob);
    const renewed = { ...alice, token: 'token-a2', deviceId: 'device-a2' };
    await session.signIn(renewed);
    expect(session.getAccounts().sessions).toEqual([renewed, bob]);
    expect(session.getSession()).toEqual(renewed);
  });
});

describe('switching', () => {
  it('makes another saved user active and remembers them across launches', async () => {
    const { session, store } = await launch({ 'mako.accounts': { sessions: [alice, bob], activeId: 'a', remember: true } });
    await session.switchTo('b');
    expect(session.getSession()).toEqual(bob);
    const next = await relaunch(store);
    expect(next.session.getSession()).toEqual(bob);
  });

  it('ignores a user that is not saved', async () => {
    const { session } = await launch({ 'mako.accounts': { sessions: [alice], activeId: 'a', remember: true } });
    await session.switchTo('nobody');
    expect(session.getSession()).toEqual(alice);
  });

  it('tells listeners only when the active user changes', async () => {
    const { session } = await launch({ 'mako.accounts': { sessions: [alice, bob], activeId: 'a', remember: true } });
    const calls: string[] = [];
    session.onUserChange(() => calls.push(`user ${session.getSession()?.userId}`));
    await session.signIn({ ...alice, token: 'token-a2' });
    await session.setRememberProfile(false);
    await session.switchTo('b');
    await session.signOut();
    expect(calls).toEqual(['user b', 'user a']);
  });
});

describe('signing out', () => {
  it('forgets only the active user and continues as the next saved one', async () => {
    const { session, store } = await launch({ 'mako.accounts': { sessions: [alice, bob, carol], activeId: 'b', remember: true } });
    await session.signOut();
    expect(session.getSession()).toEqual(alice);
    expect(saved(store)).toEqual({ sessions: [alice, carol], activeId: 'a', remember: true });
  });

  it('ends signed out when the last user leaves', async () => {
    const { session, store } = await launch({ 'mako.accounts': { sessions: [alice], activeId: 'a', remember: true } });
    await session.signOut();
    expect(session.getSession()).toBeNull();
    expect(session.getDeviceId()).toBe('');
    expect(saved(store)).toEqual({ sessions: [], activeId: null, remember: true });
  });
});

describe('remembering the selected profile', () => {
  it('asks who is watching at launch when turned off with two or more users', async () => {
    const { session, store } = await launch({ 'mako.accounts': { sessions: [alice, bob], activeId: 'b', remember: true } });
    await session.setRememberProfile(false);
    const next = await relaunch(store);
    expect(next.session.getSession()).toBeNull();
    expect(next.session.getAccounts().sessions).toEqual([alice, bob]);
  });

  it('goes straight in with a single user even when turned off', async () => {
    const { session } = await launch({ 'mako.accounts': { sessions: [alice], activeId: 'a', remember: false } });
    expect(session.getSession()).toEqual(alice);
  });
});

describe('device ids', () => {
  it('are fresh and distinct for each new sign-in', async () => {
    const { session } = await launch();
    const ids = new Set(Array.from({ length: 20 }, session.newDeviceId));
    expect(ids.size).toBe(20);
    ids.forEach((id) => expect(id).toMatch(/^[0-9a-f]{32}$/));
  });
});
