import { z } from 'zod';

import { getDeviceId, type Session } from '../session';
import { api, buildUrl, TICKS_PER_SECOND } from './api';

const MAX_RETRY_MS = 30_000;

const playstate = z.object({ Command: z.string(), SeekPositionTicks: z.number().nullish() });
const play = z.object({ ItemIds: z.array(z.string()).min(1), StartPositionTicks: z.number().nullish() });
const message = z.discriminatedUnion('MessageType', [
  z.object({ MessageType: z.literal('Playstate'), Data: playstate }),
  z.object({ MessageType: z.literal('Play'), Data: play }),
  z.object({ MessageType: z.literal('ForceKeepAlive'), Data: z.number() }),
]);

export type RemoteCommand =
  | { type: 'playstate'; command: string; seekSeconds?: number }
  | { type: 'play'; itemId: string; startSeconds: number };

const listeners = new Set<(command: RemoteCommand) => void>();

/** Subscribes to commands sent from the Jellyfin dashboard or another client's remote control. */
export function onRemoteCommand(listener: (command: RemoteCommand) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const emit = (command: RemoteCommand) => listeners.forEach((listener) => listener(command));

/** Advertises this device as remotely controllable for playback, but not for messages. */
function reportCapabilities() {
  return api('Sessions/Capabilities/Full', z.unknown(), {
    method: 'POST',
    body: {
      PlayableMediaTypes: ['Video'],
      SupportedCommands: ['Play', 'PlayState', 'PlayNext'],
      SupportsMediaControl: true,
      SupportsPersistentIdentifier: true,
    },
  }).catch(() => undefined);
}

/** Keeps a session socket open with reconnects; returns a function that closes it. */
export function connectRemote({ server, token }: Session) {
  let socket: WebSocket | undefined;
  let keepAlive: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let closed = false;

  const handle = (raw: string) => {
    const parsed = message.safeParse(JSON.parse(raw));
    if (!parsed.success) return;
    const { data } = parsed;
    if (data.MessageType === 'ForceKeepAlive') {
      clearInterval(keepAlive);
      keepAlive = setInterval(() => socket?.send(JSON.stringify({ MessageType: 'KeepAlive' })), (data.Data * 1000) / 2);
    } else if (data.MessageType === 'Playstate') {
      const { Command, SeekPositionTicks } = data.Data;
      emit({ type: 'playstate', command: Command, seekSeconds: SeekPositionTicks == null ? undefined : SeekPositionTicks / TICKS_PER_SECOND });
    } else {
      const { ItemIds, StartPositionTicks } = data.Data;
      emit({ type: 'play', itemId: ItemIds[0], startSeconds: (StartPositionTicks ?? 0) / TICKS_PER_SECOND });
    }
  };

  const open = () => {
    socket = new WebSocket(buildUrl(server.replace(/^http/, 'ws'), 'socket', { ApiKey: token, deviceId: getDeviceId() }));
    socket.onopen = () => {
      attempt = 0;
      reportCapabilities();
    };
    socket.onmessage = ({ data }) => handle(String(data));
    socket.onclose = () => {
      clearInterval(keepAlive);
      if (closed) return;
      retry = setTimeout(open, Math.min(MAX_RETRY_MS, 1000 * 2 ** attempt++));
    };
  };

  open();
  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(keepAlive);
    socket?.close();
  };
}
