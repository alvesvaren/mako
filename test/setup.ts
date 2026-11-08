import { cleanup } from '@testing-library/react';
import { createElement, useEffect, useState } from 'react';
import { afterEach, vi } from 'vitest';

import { native, resetNative } from './native';

/**
 * Expo's native modules, which have no implementation outside an app. Each stands in with the
 * smallest behaviour the code relies on, backed by `test/native.ts`; everything else runs real.
 */

resetNative();

// Rendered components are unmounted after each test; only files on jsdom render.
if (typeof document !== 'undefined') afterEach(cleanup);

vi.mock('expo-secure-store', () => ({
  getItemAsync: async (key: string) => native().secureStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void native().secureStore.set(key, value),
  deleteItemAsync: async (key: string) => void native().secureStore.delete(key),
}));

vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0' } } }));

vi.mock('expo-localization', () => ({
  getLocales: () => [{ languageTag: native().locale, languageCode: native().locale.slice(0, 2) }],
}));

vi.mock('expo-network', () => ({
  useNetworkState: () => ({ isConnected: native().connected }),
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: async () => ({ isConnected: native().connected }),
}));

vi.mock('@expo/vector-icons/Ionicons', () => ({
  default: ({ name }: { name: string }) => createElement('span', { 'data-icon': name }),
}));

vi.mock('expo-image', () => {
  const Image = ({ source }: { source?: string | { uri?: string } }) => createElement('img', { src: typeof source === 'string' ? source : source?.uri, alt: '' });
  Image.prefetch = async () => true;
  return { Image };
});

vi.mock('expo-linear-gradient', async () => {
  const { View } = await import('react-native-web');
  return { LinearGradient: ({ colors: _colors, locations: _locations, start: _start, end: _end, ...props }: Record<string, unknown>) => createElement(View, props) };
});

/** The player's events as hooks; nothing plays in tests, so state stays at its initial value. */
vi.mock('expo', () => ({
  useEvent: (_player: unknown, _event: string, initial: unknown) => useState(initial)[0],
  useEventListener: () => {},
  // Mako's own codec module is absent, as on a build without it; the code falls back to defaults.
  requireOptionalNativeModule: () => null,
}));

vi.mock('expo-video', () => ({
  VideoView: () => null,
  createVideoPlayer: vi.fn(() => ({ play: () => {}, pause: () => {}, release: vi.fn(), replace: () => {} })),
}));

/** Navigation records where the app went; `routeParams` stands in for the current route's search params. */
vi.mock('expo-router', () => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), setParams: vi.fn(), dismissTo: vi.fn() },
  useLocalSearchParams: () => native().routeParams,
  usePathname: () => '/',
  useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  Redirect: ({ href }: { href: string }) => createElement('span', { 'data-redirect': href }),
  Stack: Object.assign(() => null, { Screen: () => null }),
}));
