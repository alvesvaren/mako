import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { Suspense, use, useEffect } from 'react';

import { OfflinePill } from '@/components/status-pill';
import { warmUpThroughput } from '@/lib/bitrate';
import { connectRemote, onRemoteCommand } from '@/lib/jellyfin/remote';
import { syncOnlineManager } from '@/lib/network';
import { bootstrap, onUserChange, useSession } from '@/lib/session';
import { colors } from '@/theme';

const booted = bootstrap();
syncOnlineManager();

/** The connection is measured once the home screen has had its turn at the network. */
const BITRATE_WARM_UP_MS = 5000;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 60_000, gcTime: 30 * 60_000, retry: 1, refetchOnWindowFocus: false },
  },
});

// Nothing cached is keyed by user, so another user starts from an empty cache, before anything renders.
onUserChange(() => queryClient.clear());

/** Keeps the session socket open so the Jellyfin dashboard can start and control playback. */
function RemoteControl() {
  const session = useSession();
  useEffect(() => (session ? connectRemote(session) : undefined), [session]);
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => void warmUpThroughput().catch(() => {}), BITRATE_WARM_UP_MS);
    return () => clearTimeout(timer);
  }, [session]);
  useEffect(
    () =>
      onRemoteCommand((command) => {
        if (command.type !== 'play') return;
        router.navigate({ pathname: '/player/[id]', params: { id: command.itemId, start: String(Math.floor(command.startSeconds)) } });
      }),
    [],
  );
  return null;
}

function Root() {
  use(booted);
  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="player/[id]" options={{ animation: 'none' }} />
      </Stack>
      <OfflinePill />
      <RemoteControl />
    </QueryClientProvider>
  );
}

export default function RootLayout() {
  return (
    <Suspense fallback={null}>
      <Root />
    </Suspense>
  );
}
