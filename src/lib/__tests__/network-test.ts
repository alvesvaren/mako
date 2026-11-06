import { describe, expect, it } from 'vitest';
import { isOnline } from '@/lib/network';

describe('isOnline', () => {
  it('is offline only when the OS says there is no connection', () => {
    expect(isOnline({ isConnected: false })).toBe(false);
    expect(isOnline({ isConnected: true })).toBe(true);
  });

  it('counts an unknown state, as while the module starts up, as online', () => {
    expect(isOnline({})).toBe(true);
    expect(isOnline({ isConnected: undefined })).toBe(true);
  });
});
