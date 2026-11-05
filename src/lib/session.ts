import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

const ACCOUNTS_KEY = 'mako.accounts';
/** The single session and shared device id stored before there could be several users. */
const LEGACY_SESSION_KEY = 'mako.session';
const LEGACY_DEVICE_KEY = 'mako.deviceId';

const sessionSchema = z.object({
  server: z.string(),
  serverName: z.string(),
  token: z.string(),
  userId: z.string(),
  userName: z.string(),
  /**
   * Each user signs in as a device of their own. Jellyfin tracks live sessions per device id, so
   * sharing one would let a sign-in end the other user's session and mix them up on the dashboard.
   */
  deviceId: z.string(),
});

export type Session = z.infer<typeof sessionSchema>;

const accountsSchema = z.object({
  sessions: z.array(sessionSchema),
  /** The user signed in now; null while none is chosen. */
  activeId: z.string().nullable(),
  /** Off: with two or more users, the app asks who is watching at launch. */
  remember: z.boolean(),
});

type Accounts = z.infer<typeof accountsSchema>;

const EMPTY: Accounts = { sessions: [], activeId: null, remember: true };

let accounts = EMPTY;
const listeners = new Set<() => void>();
const userListeners = new Set<() => void>();

const activeOf = ({ sessions, activeId }: Accounts) => sessions.find(({ userId }) => userId === activeId) ?? null;

/** Applies a change at once, so the UI never renders it half done, and returns its write to storage. */
function update(next: Accounts) {
  const userChanged = activeOf(next)?.userId !== activeOf(accounts)?.userId;
  accounts = next;
  if (userChanged) userListeners.forEach((listener) => listener());
  listeners.forEach((listener) => listener());
  return SecureStore.setItemAsync(ACCOUNTS_KEY, JSON.stringify(next));
}

export function newDeviceId() {
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

function parseJson(text: string | null): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Keeps a user signed in from before: their token belongs to the shared device id, so it stays theirs. */
function fromLegacy(rawSession: string | null, deviceId: string | null): Accounts | null {
  const legacy = sessionSchema.omit({ deviceId: true }).safeParse(parseJson(rawSession));
  if (!legacy.success) return null;
  const session = { ...legacy.data, deviceId: deviceId ?? newDeviceId() };
  return { ...EMPTY, sessions: [session], activeId: session.userId };
}

/** Loads the saved users. Must resolve before the first API call. */
export async function bootstrap() {
  const [rawAccounts, legacySession, legacyDevice] = await Promise.all(
    [ACCOUNTS_KEY, LEGACY_SESSION_KEY, LEGACY_DEVICE_KEY].map((key) => SecureStore.getItemAsync(key)),
  );
  const stored = accountsSchema.safeParse(parseJson(rawAccounts));
  const migrated = stored.success ? null : fromLegacy(legacySession, legacyDevice);
  const loaded = stored.success ? stored.data : (migrated ?? EMPTY);
  const askWho = !loaded.remember && loaded.sessions.length >= 2;
  accounts = askWho ? { ...loaded, activeId: null } : loaded;

  if (migrated) await SecureStore.setItemAsync(ACCOUNTS_KEY, JSON.stringify(migrated));
  if (legacySession || legacyDevice) {
    await Promise.all([SecureStore.deleteItemAsync(LEGACY_SESSION_KEY), SecureStore.deleteItemAsync(LEGACY_DEVICE_KEY)]);
  }
}

export const getSession = () => activeOf(accounts);
export const getAccounts = () => accounts;
export const getDeviceId = () => getSession()?.deviceId ?? '';

export function requireSession(): Session {
  const session = getSession();
  if (!session) throw new Error('Not signed in');
  return session;
}

/** Saves a user and makes them the active one. Signing the same user in again replaces their entry. */
export function signIn(session: Session) {
  const { sessions } = accounts;
  const known = sessions.some(({ userId }) => userId === session.userId);
  const next = known ? sessions.map((saved) => (saved.userId === session.userId ? session : saved)) : [...sessions, session];
  return update({ ...accounts, sessions: next, activeId: session.userId });
}

export function switchTo(userId: string) {
  if (!accounts.sessions.some((session) => session.userId === userId)) return Promise.resolve();
  return update({ ...accounts, activeId: userId });
}

/** Forgets the active user and continues as the next saved one, if any. */
export function signOut() {
  const sessions = accounts.sessions.filter(({ userId }) => userId !== accounts.activeId);
  return update({ ...accounts, sessions, activeId: sessions[0]?.userId ?? null });
}

export function setRememberProfile(remember: boolean) {
  return update({ ...accounts, remember });
}

/** Called before anything re-renders whenever a different user (or none) becomes active. */
export function onUserChange(listener: () => void) {
  userListeners.add(listener);
  return () => {
    userListeners.delete(listener);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}

export function useAccounts() {
  return useSyncExternalStore(subscribe, getAccounts);
}
