import { beforeEach, describe, expect, it } from 'vitest';
import { native } from '@test/native';
import { DEFAULT_VIEW, libraryViewQueries, saveLibraryView, type LibraryView } from '@/lib/library-view';

const store = native().secureStore;

async function storedView(libraryId: string) {
  const { queryFn } = libraryViewQueries.library(libraryId);
  if (typeof queryFn !== 'function') throw new Error('no queryFn');
  return (queryFn as () => Promise<LibraryView>)();
}

describe('library view memory', () => {
  beforeEach(() => store.clear());

  it('opens a library in the default view', async () => {
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
  });

  it('remembers a view per library', async () => {
    await saveLibraryView('movies', { sort: 'added', unplayed: true });
    expect(await storedView('movies')).toEqual({ sort: 'added', unplayed: true });
    expect(await storedView('shows')).toEqual(DEFAULT_VIEW);
  });

  it('forgets the stored view on going back to the default', async () => {
    await saveLibraryView('movies', { sort: 'year', unplayed: false });
    await saveLibraryView('movies', DEFAULT_VIEW);
    expect(store.size).toBe(0);
  });

  it('falls back to the default for a corrupt or outdated value', async () => {
    store.set('mako.libraryView.movies', '{not json');
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
    store.set('mako.libraryView.movies', JSON.stringify({ sort: 'rating', unplayed: true }));
    expect(await storedView('movies')).toEqual(DEFAULT_VIEW);
  });
});
