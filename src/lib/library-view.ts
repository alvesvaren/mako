import { queryOptions } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';

export const librarySorts = ['name', 'added', 'year'] as const;

/** How a library grid is ordered, and whether it hides what has been watched. */
const libraryView = z.object({ sort: z.enum(librarySorts), unplayed: z.boolean() });

export type LibraryView = z.infer<typeof libraryView>;
export type LibrarySort = LibraryView['sort'];

export const DEFAULT_VIEW: LibraryView = { sort: 'name', unplayed: false };

export const isDefaultView = ({ sort, unplayed }: LibraryView) => sort === DEFAULT_VIEW.sort && unplayed === DEFAULT_VIEW.unplayed;

const keyFor = (libraryId: string) => `mako.libraryView.${libraryId}`;

/** A missing or unreadable stored value reads as the default view. */
async function read(libraryId: string): Promise<LibraryView> {
  const stored = await SecureStore.getItemAsync(keyFor(libraryId));
  const parsed = libraryView.safeParse(stored ? parseJson(stored) : undefined);
  return parsed.success ? parsed.data : DEFAULT_VIEW;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export const libraryViewQueries = {
  library: (libraryId: string) =>
    // Read from the device, so offline must not pause it: cached titles still show in the stored order.
    queryOptions({ queryKey: ['libraryView', libraryId], staleTime: Infinity, networkMode: 'always', queryFn: () => read(libraryId) }),
};

/** Stores a library's view; the default is stored as nothing, so it follows any later change to it. */
export async function saveLibraryView(libraryId: string, view: LibraryView) {
  if (isDefaultView(view)) await SecureStore.deleteItemAsync(keyFor(libraryId));
  else await SecureStore.setItemAsync(keyFor(libraryId), JSON.stringify(view));
}
