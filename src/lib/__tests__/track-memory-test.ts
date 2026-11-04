import * as SecureStore from 'expo-secure-store';

import type { Track } from '@/lib/jellyfin/playback';
import { recall, remember, trackMemoryQueries } from '@/lib/track-memory';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    store,
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

const store = (SecureStore as unknown as { store: Map<string, string> }).store;

let nextIndex = 0;
const track = (fields: Partial<Track> = {}): Track => ({
  index: nextIndex++,
  label: fields.title ?? fields.language ?? 'track',
  title: undefined,
  language: undefined,
  codec: 'subrip',
  channels: undefined,
  forced: false,
  url: undefined,
  ...fields,
});

async function memoryOf(seriesId: string) {
  const { queryFn } = trackMemoryQueries.series(seriesId);
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return (queryFn as () => Promise<unknown>)();
}

describe('recall', () => {
  const full = track({ language: 'eng', title: 'Full' });
  const signs = track({ language: 'eng', title: 'Signs & Songs', forced: true });
  const plainForced = track({ language: 'eng', forced: true });
  const swedish = track({ language: 'swe' });
  const unlabeled = track();

  it('finds the same track by language, title and forcedness', () => {
    expect(recall({ language: 'eng', title: 'Signs & Songs', forced: true }, [full, plainForced, signs])).toBe(signs);
  });

  it('keeps forced and full subtitles apart when the title differs between files', () => {
    expect(recall({ language: 'eng', title: 'Signs', forced: true }, [full, plainForced])).toBe(plainForced);
    expect(recall({ language: 'eng', title: 'English', forced: false }, [signs, full])).toBe(full);
  });

  it('settles for any track in the language before giving up', () => {
    expect(recall({ language: 'eng', title: null, forced: true }, [full])).toBe(full);
  });

  it('leaves the choice to the server when no track has the language', () => {
    expect(recall({ language: 'jpn', title: null, forced: false }, [full, swedish])).toBeUndefined();
    expect(recall({ language: 'eng', forced: false }, [])).toBeUndefined();
  });

  it('matches tracks without a language to a memory without one', () => {
    expect(recall({ language: null, title: null, forced: false }, [full, unlabeled])).toBe(unlabeled);
    expect(recall({ language: undefined, forced: false }, [swedish, unlabeled])).toBe(unlabeled);
  });
});

describe('remember', () => {
  beforeEach(() => store.clear());

  it('starts out empty', async () => {
    expect(await memoryOf('series')).toEqual({});
  });

  it('keeps audio and subtitles side by side, per series', async () => {
    await remember('a', 'audio', track({ language: 'jpn', title: 'Japanese', codec: 'ac3', channels: '5.1' }));
    await remember('a', 'subtitle', track({ language: 'eng', forced: true }));
    expect(await memoryOf('a')).toEqual({
      audio: { language: 'jpn', title: 'Japanese', forced: false },
      subtitle: { language: 'eng', forced: true },
    });
    expect(await memoryOf('b')).toEqual({});
  });

  it('remembers subtitles turned off apart from never chosen', async () => {
    const next = await remember('a', 'subtitle', null);
    expect(next).toEqual({ subtitle: null });
    expect(await memoryOf('a')).toEqual({ subtitle: null });
  });

  it('forgets a stored value of the wrong shape instead of failing', async () => {
    store.set('mako.tracks.a', JSON.stringify({ audio: { language: 3 } }));
    expect(await memoryOf('a')).toEqual({});
  });

  // A stored value that is not JSON at all reaches `JSON.parse` unguarded (track-memory.ts `read`),
  // so the memory query fails and `remember` throws for that series from then on.
  it('forgets a stored value that is not JSON instead of failing', async () => {
    store.set('mako.tracks.a', '{not json');
    expect(await memoryOf('a')).toEqual({});
  });
});
