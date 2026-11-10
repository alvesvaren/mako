import { useSyncExternalStore } from 'react';

import type { BaseItem } from '@/lib/jellyfin/api';

/** Long enough that holding the remote's arrow, which moves focus every ~100 ms or faster, never counts as resting. */
const FOCUS_REST_MS = 200;

/**
 * Which card focus has come to rest on, outside React: a screen full of rows must not re-render when
 * focus starts moving, or the first frames of every scroll wait for it. Only the parts that show the
 * focused title subscribe. Cards passed while the arrow is held change nothing.
 */
export function createRestingFocus() {
  let rest: { id?: string; resting: boolean } = { resting: false };
  let focused: { id: string; timer: ReturnType<typeof setTimeout> } | undefined;
  const listeners = new Set<() => void>();

  const setRest = (next: typeof rest) => {
    rest = next;
    listeners.forEach((listener) => listener());
  };
  const stopResting = () => {
    if (rest.resting) setRest({ ...rest, resting: false });
  };

  return {
    getRest: () => rest,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onFocus: ({ Id: id }: BaseItem) => {
      clearTimeout(focused?.timer);
      focused = { id, timer: setTimeout(() => setRest({ id, resting: true }), FOCUS_REST_MS) };
      stopResting();
    },
    // By id: Android may report the next card's focus before this one's blur.
    onBlur: ({ Id: id }: BaseItem) => {
      if (focused?.id !== id) return;
      clearTimeout(focused.timer);
      focused = undefined;
      stopResting();
    },
  };
}

export type RestingFocus = ReturnType<typeof createRestingFocus>;

/** The card focus last rested on. It stays when focus moves on. */
export function useHeroId({ subscribe, getRest }: RestingFocus) {
  return useSyncExternalStore(subscribe, () => getRest().id);
}

/** The card focus is resting on right now, undefined as soon as focus moves. */
export function useRestingId({ subscribe, getRest }: RestingFocus) {
  return useSyncExternalStore(subscribe, () => {
    const { id, resting } = getRest();
    return resting ? id : undefined;
  });
}
