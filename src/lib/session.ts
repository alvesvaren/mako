import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';
import { z } from 'zod';

const SESSION_KEY = 'mako.session';
const DEVICE_KEY = 'mako.deviceId';

const sessionSchema = z.object({
  server: z.string(),
  serverName: z.string(),
  token: z.string(),
  userId: z.string(),
  userName: z.string(),
});

export type Session = z.infer<typeof sessionSchema>;

let deviceId = '';
let current: Session | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function randomId() {
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

function parseStored(raw: string | null): Session | null {
  if (!raw) return null;
  const parsed = sessionSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

/** Loads the device id and any saved session. Must resolve before the first API call. */
export async function bootstrap() {
  const [storedDevice, storedSession] = await Promise.all([
    SecureStore.getItemAsync(DEVICE_KEY),
    SecureStore.getItemAsync(SESSION_KEY),
  ]);
  deviceId = storedDevice ?? randomId();
  if (!storedDevice) await SecureStore.setItemAsync(DEVICE_KEY, deviceId);
  current = parseStored(storedSession);
}

export const getDeviceId = () => deviceId;
export const getSession = () => current;

export function requireSession(): Session {
  if (!current) throw new Error('Not signed in');
  return current;
}

export async function signIn(session: Session) {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
  current = session;
  emit();
}

export async function signOut() {
  await SecureStore.deleteItemAsync(SESSION_KEY);
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}
