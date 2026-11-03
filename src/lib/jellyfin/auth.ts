import { z } from 'zod';

import type { Session } from '../session';
import { serverRequest } from './api';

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
async function probe(url: string): Promise<ServerInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const info = await serverRequest(url, 'System/Info/Public', publicInfo, { signal: controller.signal });
    return { url, name: info.ServerName ?? url };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Probes all candidates at once but prefers them in order, so https wins over http. */
export async function findServer(input: string): Promise<ServerInfo> {
  for (const pending of candidateUrls(input).map(probe)) {
    const server = await pending;
    if (server) return server;
  }
  throw new Error('Hittade ingen Jellyfin-server på den adressen');
}

export async function startQuickConnect(server: string) {
  const enabled = await serverRequest(server, 'QuickConnect/Enabled', z.boolean());
  if (!enabled) throw new Error('Quick Connect är avstängt på servern');
  return serverRequest(server, 'QuickConnect/Initiate', quickConnectState, { method: 'POST' });
}

export function checkQuickConnect(server: string, secret: string) {
  return serverRequest(server, 'QuickConnect/Connect', quickConnectState, { query: { secret } });
}

export async function finishQuickConnect({ url, name }: ServerInfo, secret: string): Promise<Session> {
  const { AccessToken, User } = await serverRequest(url, 'Users/AuthenticateWithQuickConnect', authResult, {
    method: 'POST',
    body: { Secret: secret },
  });
  return { server: url, serverName: name, token: AccessToken, userId: User.Id, userName: User.Name };
}
