import type { PlayerError } from 'expo-video';
import { router } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, type IconName } from '@/components/button';
import { StateView } from '@/components/state-view';
import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import { useOnline } from '@/lib/network';
import { getSession } from '@/lib/session';
import { space } from '@/theme';

type FailureProps = {
  icon: IconName;
  title: string;
  message?: string;
  tone?: 'neutral' | 'danger';
  /** Left out while offline: the player retries by itself once the network is back. */
  onRetry?: () => void;
};

/** A shared state view over the (frozen) picture, with retry and back side by side. */
function Failure({ icon, title, message, tone, onRetry }: FailureProps) {
  return (
    <View style={styles.screen}>
      <StateView icon={icon} title={title} message={message} tone={tone} />
      <View style={styles.actions}>
        {onRetry ? <Button icon="refresh" label={t.common.retry} onPress={onRetry} hasTVPreferredFocus /> : null}
        <Button icon="arrow-back" label={t.common.back} onPress={() => router.back()} hasTVPreferredFocus={!onRetry} />
      </View>
    </View>
  );
}

/**
 * Asking the server for a stream failed, or is waiting for the network (React Query pauses the
 * request while offline and sends it once the network is back, so `error` may be null).
 */
export function StreamFailure({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const online = useOnline();
  const problem = classifyError(error, online);
  const { icon, title, message } = describeProblem(problem, { error, server: getSession()?.server });
  return <Failure icon={icon} title={title} message={message} tone={problem === 'generic' ? 'danger' : 'neutral'} onRetry={online ? onRetry : undefined} />;
}

/** Calls `retry` when the network comes back after being lost while this is shown. */
function useRetryOnReconnect(online: boolean, retry: () => void) {
  const [lost, setLost] = useState(!online);
  if (!online && !lost) setLost(true);
  // Only the network coming back should call it, not a new `retry` closure.
  const reconnected = useEffectEvent(retry);
  useEffect(() => {
    if (online && lost) reconnected();
  }, [online, lost]);
}

/**
 * The player gave up: the stream failed again right after being reopened. Offline, it says so and
 * reopens the stream once the network is back.
 */
export function PlaybackFailure({ error, onRetry }: { error: PlayerError; onRetry: () => void }) {
  const online = useOnline();
  useRetryOnReconnect(online, onRetry);
  if (!online) {
    const { icon, title, message } = describeProblem('offline');
    return <Failure icon={icon} title={title} message={message} />;
  }
  const message = [t.player.playbackFailedMessage, error.message].filter(Boolean).join('\n\n');
  return <Failure icon="alert-circle-outline" title={t.player.playbackFailed} message={message} tone="danger" onRetry={onRetry} />;
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.82)' },
  actions: { flexDirection: 'row', gap: space.sm },
});
