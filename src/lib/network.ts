import { onlineManager } from '@tanstack/react-query';
import { addNetworkStateListener, getNetworkStateAsync, useNetworkState } from 'expo-network';

/** Only a definite "not connected" counts as offline; an unknown state while the module starts up does not. */
export const isOnline = ({ isConnected }: { isConnected?: boolean }) => isConnected !== false;

/** True unless the OS reports no network. Server outages show up as request errors instead. */
export function useOnline() {
  return isOnline(useNetworkState());
}

/**
 * Feeds the OS network state to React Query: queries pause while offline instead of failing, and
 * refetch on their own when the network returns.
 */
export function syncOnlineManager() {
  onlineManager.setEventListener((setOnline) => {
    getNetworkStateAsync().then((state) => setOnline(isOnline(state)), () => {});
    const subscription = addNetworkStateListener((state) => setOnline(isOnline(state)));
    return () => subscription.remove();
  });
}
