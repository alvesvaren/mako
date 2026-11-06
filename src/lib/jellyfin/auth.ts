import { z } from 'zod';

import { t } from '@/i18n';

import type { Session } from '../session';
import { buildUrl, serverRequest } from './api';

const publicInfo = z.object({ ServerName: z.string().nullish(), Id: z.string(), Version: z.string().nullish() });

const quickConnectState = z.object({ Secret: z.string(), Code: z.string(), Authenticated: z.boolean() });

const authResult = z.object({
  AccessToken: z.string(),
  User: z.object({ Id: z.string(), Name: z.string() }),
});

export type ServerInfo = { url: string; name: string };

const PROBE_TIMEOUT_MS = 4000;

function candidateUrls(input: string) {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(trimmed)) return [trimmed];
  const hasPort = /:\d+$/.test(trimmed);
  return [`https://${trimmed}`, `http://${trimmed}`, ...(hasPort ? [] : [`http://${trimmed}:8096`])];
}

/** Resolves user input like `jellyfin.lan` or `10.0.0.5:8096` to a reachable server. */
async function probe(url: string, deviceId: string): Promise<ServerInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const info = await serverRequest(url, 'System/Info/Public', publicInfo, { deviceId, signal: controller.signal });
    return { url, name: info.ServerName ?? url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Probes all candidates at once but prefers them in order, so https wins over http. */
export async function findServer(input: string, deviceId: string): Promise<ServerInfo> {
  for (const pending of candidateUrls(input).map((url) => probe(url, deviceId))) {
    const server = await pending;
    if (server) return server;
  }
  throw new Error(t.login.serverNotFound);
}

/**
 * The device id passed through a Quick Connect sign-in becomes the new user's own: the server issues
 * the token to the device that initiated the request.
 */
export async function startQuickConnect(server: string, deviceId: string) {
  const enabled = await serverRequest(server, 'QuickConnect/Enabled', z.boolean(), { deviceId });
  if (!enabled) throw new Error(t.login.quickConnectDisabled);
  return serverRequest(server, 'QuickConnect/Initiate', quickConnectState, { method: 'POST', deviceId });
}

/**
 * The server's own web client opened on its Quick Connect page with the code filled in, for a phone
 * to open from a QR code. The user still picks who signs in and confirms there.
 */
export const quickConnectUrl = (server: string, code: string) => buildUrl(server, 'web/#/quickconnect', { code });

export function checkQuickConnect(server: string, secret: string, deviceId: string) {
  return serverRequest(server, 'QuickConnect/Connect', quickConnectState, { query: { secret }, deviceId });
}

export async function finishQuickConnect({ url, name }: ServerInfo, secret: string, deviceId: string): Promise<Session> {
  const { AccessToken, User } = await serverRequest(url, 'Users/AuthenticateWithQuickConnect', authResult, {
    method: 'POST',
    body: { Secret: secret },
    deviceId,
  });
  return { server: url, serverName: name, token: AccessToken, userId: User.Id, userName: User.Name, deviceId };
}
