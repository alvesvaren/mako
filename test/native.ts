/**
 * What the stubbed native modules hold, on the global object so it survives `vi.resetModules()`
 * within a test file. `test/setup.ts` resets it before each file.
 */
type NativeState = {
  /** expo-secure-store's contents. */
  secureStore: Map<string, string>;
  /** The device language expo-localization reports, such as `sv-SE`. */
  locale: string;
  /** expo-network's connectivity; undefined while unknown. */
  connected: boolean | undefined;
  /** The current route's search params, as expo-router's `useLocalSearchParams` returns them. */
  routeParams: Record<string, string | undefined>;
};

const key = '__makoNativeState';
const holder = globalThis as typeof globalThis & { [key]?: NativeState };

export function resetNative() {
  holder[key] = { secureStore: new Map(), locale: 'en-US', connected: true, routeParams: {} };
}

export const native = (): NativeState => {
  if (!holder[key]) resetNative();
  return holder[key]!;
};

/** Seeds storage as an earlier run of the app would have left it; objects are stored as JSON. */
export function seedStorage(entries: Record<string, unknown>) {
  for (const [name, value] of Object.entries(entries)) native().secureStore.set(name, typeof value === 'string' ? value : JSON.stringify(value));
}
