import { t } from '@/i18n';

import { HttpError, NoAnswerError } from './jellyfin/api';

export type Problem = 'offline' | 'unreachable' | 'signedOut' | 'notFound' | 'generic';

/** What kind of failure an error is, from the user's side: what they can do about it. */
export function classifyError(error: unknown, online: boolean): Problem {
  if (!online) return 'offline';
  if (error instanceof HttpError) {
    if (error.status === 401 || error.status === 403) return 'signedOut';
    if (error.status === 404) return 'notFound';
    if (error.status >= 500) return 'unreachable';
    return 'generic';
  }
  // fetch rejects with a TypeError ("Network request failed") when the host refuses the connection.
  if (error instanceof TypeError || error instanceof NoAnswerError) return 'unreachable';
  return 'generic';
}

const hostOf = (url: string | undefined) => url?.replace(/^\w+:\/\//, '').replace(/[/:].*$/, '') || undefined;

/** Title and message for a failure; `server` names the host in the unreachable message. */
export function describeProblem(problem: Problem, { error, server }: { error?: unknown; server?: string } = {}) {
  const s = t.states;
  switch (problem) {
    case 'offline':
      return { icon: 'cloud-offline-outline', title: s.offlineTitle, message: s.offlineMessage } as const;
    case 'unreachable':
      return { icon: 'server-outline', title: s.unreachableTitle, message: s.unreachableMessage(hostOf(server)) } as const;
    case 'signedOut':
      return { icon: 'log-out-outline', title: s.signedOutTitle, message: s.signedOutMessage } as const;
    case 'notFound':
      return { icon: 'help-circle-outline', title: s.notFoundTitle, message: s.notFoundMessage } as const;
    case 'generic':
      return { icon: 'alert-circle-outline', title: s.genericTitle, message: error instanceof Error ? error.message : undefined } as const;
  }
}
