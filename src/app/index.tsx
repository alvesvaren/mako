import { useQueries, useQuery } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';

import { Button, type IconName } from '@/components/button';
import { LibraryGrid } from '@/components/library-grid';
import { LibraryMenu, LibraryViewButton } from '@/components/library-menu';
import { LoadFallback, loadState } from '@/components/query-state';
import { Row } from '@/components/row';
import { EmptyState } from '@/components/state-view';
import { StatusPill } from '@/components/status-pill';
import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries, newestFirst } from '@/lib/jellyfin/library';
import { useOnline } from '@/lib/network';
import { useAccounts, useSession } from '@/lib/session';
import { colors, motion, space } from '@/theme';

const openItem = ({ Id }: BaseItem) => router.push({ pathname: '/item/[id]', params: { id: Id } });

const libraryIcon: Record<string, IconName> = {
  movies: 'film-outline',
  tvshows: 'tv-outline',
  homevideos: 'videocam-outline',
  musicvideos: 'musical-notes-outline',
};

export default function Home() {
  const session = useSession();
  const { sessions } = useAccounts();
  if (!session) return <Redirect href={sessions.length ? '/profiles' : '/login'} />;
  // A new user gets fresh queries rather than the previous user's results.
  return <HomeContent key={session.userId} />;
}

/** Back runs `onBack` while there is one, instead of leaving the app. */
function useBack(onBack: (() => void) | undefined) {
  useFocusEffect(
    useCallback(() => {
      if (!onBack) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack();
        return true;
      });
      return () => subscription.remove();
    }, [onBack]),
  );
}

function HomeContent() {
  const { library } = useLocalSearchParams<{ library?: string }>();
  const views = useQuery(libraryQueries.views());
  const resume = useQuery(libraryQueries.resume());
  const shown = views.data?.find(({ Id }) => Id === library);
  // After switching, focus stays on the tabs; on launch it starts in the first row.
  const [switched, setSwitched] = useState(false);
  // The sort menu of the shown library. Once closed, focus goes back to the button that opened it.
  const [menu, setMenu] = useState<'open' | 'closed'>();
  const closeMenu = () => setMenu('closed');

  const show = (id: string | undefined) => {
    setSwitched(true);
    setMenu(undefined);
    router.setParams({ library: id });
  };
  // Back closes the menu, then returns from a library to the home view.
  useBack(menu === 'open' ? closeMenu : shown ? () => show(undefined) : undefined);

  const tabs = (
    <Tabs
      views={views.data ?? []}
      shown={shown?.Id}
      onShow={show}
      focusShown={switched || !resume.data?.length}
      viewButton={shown && <LibraryViewButton libraryId={shown.Id} onPress={() => setMenu('open')} hasTVPreferredFocus={menu === 'closed'} />}
    />
  );
  if (!shown) return <HomeRows header={tabs} autoFocus={!switched} />;
  return (
    <View style={styles.screen}>
      <LibraryGrid key={shown.Id} library={shown} header={tabs} />
      {menu === 'open' ? <LibraryMenu libraryId={shown.Id} onClose={closeMenu} /> : null}
    </View>
  );
}

type TabsProps = {
  views: BaseItem[];
  /** The library on screen; undefined for the home view. */
  shown: string | undefined;
  onShow: (id: string | undefined) => void;
  /** Gives the shown tab focus when it mounts. */
  focusShown: boolean;
  /** The shown library's sort button, beside search. */
  viewButton?: React.ReactElement;
};

/**
 * Home and the libraries as tabs that switch the content below in place, then the shown library's sort
 * button, search and settings.
 * Focus coming up from the content returns to the last focused tab, not whichever button is nearest.
 */
function Tabs({ views, shown, onShow, focusShown, viewButton }: TabsProps) {
  return (
    <TVFocusGuideView autoFocus trapFocusLeft trapFocusRight style={styles.tabs} scrollSnapOffset={space.lg}>
      <Button icon="home-outline" label={t.home.homeTab} selected={!shown} onPress={() => onShow(undefined)} hasTVPreferredFocus={focusShown && !shown} />
      {views.map(({ Id, Name, CollectionType }) => (
        <Button
          key={Id}
          icon={libraryIcon[CollectionType ?? ''] ?? 'albums-outline'}
          label={Name ?? ''}
          selected={Id === shown}
          onPress={() => onShow(Id)}
          hasTVPreferredFocus={focusShown && Id === shown}
        />
      ))}
      <View style={styles.spacer} />
      {viewButton}
      <Button icon="search" onPress={() => router.push('/search')} />
      <Button icon="settings-outline" onPress={() => router.push('/settings')} />
    </TVFocusGuideView>
  );
}

function HomeRows({ header, autoFocus }: { header: React.ReactElement; autoFocus: boolean }) {
  const online = useOnline();
  const views = useQuery(libraryQueries.views());
  const resume = useQuery(libraryQueries.resume());
  const nextUp = useQuery(libraryQueries.nextUp());
  const favorites = useQuery(libraryQueries.favorites());
  const libraries = views.data ?? [];
  const latest = useQueries({ queries: libraries.map(({ Id }) => libraryQueries.latest(Id)) });
  const suggestions = useQueries({ queries: libraries.map(({ Id }) => libraryQueries.suggestions(Id)) });
  const recentlyAdded = newestFirst(latest.map(({ data }) => data));

  const queries = [views, resume, nextUp, favorites, ...latest, ...suggestions];
  const hasContent = [resume, nextUp, favorites, ...latest, ...suggestions].some(({ data }) => data?.length);
  const state = loadState(queries, hasContent);
  // Rows from an earlier load stay up when a refresh fails; the pill says they may be out of date.
  // Offline has its own pill, and queries pause rather than fail then.
  const stale = hasContent && online && queries.some(({ isError }) => isError);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, !hasContent && styles.grow]}
        snapToAlignment="item"
        scrollAnimationDuration={motion.scroll}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>{header}</View>
        <Row title={t.home.continueWatching} items={resume.data} variant="landscape" onSelect={openItem} autoFocus={autoFocus} />
        <Row title={t.home.nextUp} items={nextUp.data} variant="landscape" onSelect={openItem} />
        <Row title={t.home.favorites} items={favorites.data} variant="poster" onSelect={openItem} />
        <Row title={t.home.recentlyAdded} items={recentlyAdded} variant="poster" onSelect={openItem} />
        {libraries.map((view, index) => (
          <Row key={view.Id} title={view.Name ?? ''} items={suggestions[index]?.data} variant="poster" onSelect={openItem} />
        ))}
        <LoadFallback state={state} empty={<HomeEmpty hasLibraries={Boolean(views.data?.length)} />} />
      </ScrollView>
      <StatusPill icon="refresh-outline" label={t.home.staleNotice} visible={stale} />
    </View>
  );
}

/** Nothing to watch: either the account sees no movie or series library, or they are all empty. */
function HomeEmpty({ hasLibraries }: { hasLibraries: boolean }) {
  return hasLibraries ? (
    <EmptyState icon="film-outline" title={t.home.emptyTitle} message={t.home.emptyMessage} fill />
  ) : (
    <EmptyState icon="albums-outline" title={t.home.noLibrariesTitle} message={t.home.noLibrariesMessage} fill />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: space.lg, paddingBottom: space.xl * 4 },
  // Lets an empty or error state center in the space below the tabs.
  grow: { flexGrow: 1, paddingBottom: space.xl },
  // The library grid pads its header itself.
  header: { paddingHorizontal: space.gutter },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  spacer: { flex: 1 },
});
