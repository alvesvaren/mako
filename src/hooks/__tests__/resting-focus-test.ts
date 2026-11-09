import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BaseItem } from '@/lib/jellyfin/api';

import { createRestingFocus } from '../resting-focus';

const card = (Id: string) => ({ Id, Type: 'Movie' }) as BaseItem;

describe('createRestingFocus', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('rests on a card only after focus has stayed there', () => {
    const focus = createRestingFocus();
    focus.onFocus(card('a'));
    vi.advanceTimersByTime(199);
    expect(focus.getRest()).toEqual({ resting: false });
    vi.advanceTimersByTime(1);
    expect(focus.getRest()).toEqual({ id: 'a', resting: true });
  });

  it('does not notify subscribers for cards passed while focus keeps moving', () => {
    const focus = createRestingFocus();
    const listener = vi.fn();
    focus.subscribe(listener);
    for (const id of ['a', 'b', 'c']) {
      focus.onFocus(card(id));
      vi.advanceTimersByTime(100);
    }
    expect(listener).not.toHaveBeenCalled();
  });

  it('stops resting at once when focus moves on, keeping the id', () => {
    const focus = createRestingFocus();
    focus.onFocus(card('a'));
    vi.advanceTimersByTime(200);
    focus.onBlur(card('a'));
    expect(focus.getRest()).toEqual({ id: 'a', resting: false });
  });

  it('ignores the blur of a card focus has already left', () => {
    const focus = createRestingFocus();
    focus.onFocus(card('a'));
    focus.onFocus(card('b'));
    focus.onBlur(card('a'));
    vi.advanceTimersByTime(200);
    expect(focus.getRest()).toEqual({ id: 'b', resting: true });
  });
});
