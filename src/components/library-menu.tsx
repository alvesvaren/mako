import { useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, TVFocusGuideView, View } from 'react-native';

import { t } from '@/i18n';
import { DEFAULT_VIEW, isDefaultView, librarySorts, libraryViewQueries, saveLibraryView, type LibrarySort, type LibraryView } from '@/lib/library-view';
import { radius, space } from '@/theme';

import { Button } from './button';
import { MenuOption } from './menu-option';

const sortLabel: Record<LibrarySort, string> = { name: t.home.sortName, added: t.home.sortAdded, year: t.home.sortYear };

/** Tab row padding plus the height of its buttons: the menu opens just below them. */
const BELOW_TABS = space.lg + 36 + space.sm;

/** A library's remembered sort and filter. `view` is the default until the stored one has loaded. */
export function useLibraryView(libraryId: string) {
  const queryClient = useQueryClient();
  const query = useQuery(libraryViewQueries.library(libraryId));
  const set = (view: LibraryView) => {
    queryClient.setQueryData(libraryViewQueries.library(libraryId).queryKey, view);
    saveLibraryView(libraryId, view);
  };
  return { query, view: query.data ?? DEFAULT_VIEW, set };
}

type ButtonProps = { libraryId: string; onPress: () => void; hasTVPreferredFocus: boolean };

/** Opens the sort menu; tinted like a selected tab while the library is not in its default view. */
export function LibraryViewButton({ libraryId, onPress, hasTVPreferredFocus }: ButtonProps) {
  const { view } = useLibraryView(libraryId);
  return <Button icon="options-outline" selected={!isDefaultView(view)} onPress={onPress} hasTVPreferredFocus={hasTVPreferredFocus} />;
}

/**
 * A short list under the tab row: the orders, then a toggle to hide watched titles. Picking an order
 * applies it and closes the menu; the toggle keeps it open, so both can be set in one go.
 */
export function LibraryMenu({ libraryId, onClose }: { libraryId: string; onClose: () => void }) {
  const { view, set } = useLibraryView(libraryId);
  const sortBy = (sort: LibrarySort) => {
    set({ ...view, sort });
    onClose();
  };

  return (
    <TVFocusGuideView style={styles.menu} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
      {librarySorts.map((sort) => (
        <MenuOption
          key={sort}
          name={sortLabel[sort]}
          selected={sort === view.sort}
          onPress={() => sortBy(sort)}
          hasTVPreferredFocus={sort === view.sort}
        />
      ))}
      <View style={styles.divider} />
      <MenuOption name={t.home.unplayedOnly} selected={view.unplayed} onPress={() => set({ ...view, unplayed: !view.unplayed })} />
    </TVFocusGuideView>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    top: BELOW_TABS,
    right: space.gutter,
    width: 240,
    padding: space.sm,
    gap: 2,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(14,14,18,0.94)',
  },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: space.xs, marginHorizontal: space.md, backgroundColor: 'rgba(255,255,255,0.12)' },
});
