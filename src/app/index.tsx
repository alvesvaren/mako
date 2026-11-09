import { useQueries, useQuery } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';

import { Button, type IconName } from '@/components/button';
import { HeroBackdrop, HeroInfo } from '@/components/home-hero';
import { LibraryGrid } from '@/components/library-grid';
import { LibraryMenu, LibraryViewButton } from '@/components/library-menu';
import { LoadFallback, loadState } from '@/components/query-state';
import { Row } from '@/components/row';
import { EmptyState } from '@/components/state-view';
import { StatusPill } from '@/components/status-pill';
import { useWarmPlayback } from '@/hooks/warm-playback';
import { t } from '@/i18n';
import { continueWatching } from '@/lib/continue-watching';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries, newestFirst } from '@/lib/jellyfin/library';
import { useOnline } from '@/lib/network';
import { playItem } from '@/lib/routes';
import { useAccounts, useSession } from '@/lib/session';
import { colors, motion, space } from '@/theme';

const openItem = ({ Id }: BaseItem) => router.push({ pathname: '/item/[id]', params: { id: Id } });

/** Long enough that holding the remote's arrow, which moves focus every ~100 ms or faster, never counts as resting. */
const FOCUS_REST_MS = 200;
/** How far the rows fade out as they scroll up under the hero. */
const ROWS_FADE = 24;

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

/** The continue watching row, undefined while it loads, with the queries it is made from. */
function useContinueWatching() {
  const resume = useQuery(libraryQueries.resume());
  const nextUp = useQuery(libraryQueries.nextUp());
  const watched = useQuery(libraryQueries.watchedEpisodes());
  const items =
    resume.data && nextUp.data && watched.data ? continueWatching({ resume: resume.data, nextUp: nextUp.data, watched: watched.data }) : undefined;
  return { items, queries: [resume, nextUp, watched] };
}

/**
 * Which card focus has come to rest on. Cards passed while the arrow is held change nothing, so the
 * hero and the rows do no work for them. `heroId` stays when focus moves on, `restingId` ends at once.
 */
function useRestingFocus() {
  const [rest, setRest] = useState<{ id?: string; resting: boolean }>({ resting: false });
  const focused = useRef<{ id: string; timer: ReturnType<typeof setTimeout> }>(undefined);
  const stopResting = () => setRest((current) => (current.resting ? { ...current, resting: false } : current));

  const onFocus = ({ Id: id }: BaseItem) => {
    clearTimeout(focused.current?.timer);
    focused.current = { id, timer: setTimeout(() => setRest({ id, resting: true }), FOCUS_REST_MS) };
    stopResting();
  };
  // By id: Android may report the next card's focus before this one's blur.
  const onBlur = ({ Id: id }: BaseItem) => {
    if (focused.current?.id !== id) return;
    clearTimeout(focused.current.timer);
    focused.current = undefined;
    stopResting();
  };

  return { heroId: rest.id, restingId: rest.resting ? rest.id : undefined, onFocus, onBlur };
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
  const continuing = useContinueWatching();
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
      focusShown={switched || !continuing.items?.length}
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
  const continuing = useContinueWatching();
  const favorites = useQuery(libraryQueries.favorites());
  const libraries = views.data ?? [];
  const latest = useQueries({ queries: libraries.map(({ Id }) => libraryQueries.latest(Id)) });
  const suggestions = useQueries({ queries: libraries.map(({ Id }) => libraryQueries.suggestions(Id)) });
  const recentlyAdded = newestFirst(latest.map(({ data }) => data));
  const { heroId, restingId, onFocus, onBlur } = useRestingFocus();

  const queries = [views, ...continuing.queries, favorites, ...latest, ...suggestions];
  const rows = [continuing.items, favorites.data, recentlyAdded, ...suggestions.map(({ data }) => data)];
  // The hero shows the focused card's title, or before any focus, the first card of the first row.
  // It is looked up in the rows by id, so a refetch after watching updates the hero too.
  const hero = rows.flatMap((items) => items ?? []).find(({ Id }) => Id === heroId) ?? rows.find((items) => items?.length)?.[0];
  // OK on these cards plays at once, so it is worth having the stream ready.
  useWarmPlayback(continuing.items?.find(({ Id }) => Id === restingId), { delayMs: 0 });
  const state = loadState(queries, Boolean(hero));
  // Rows from an earlier load stay up when a refresh fails; the pill says they may be out of date.
  // Offline has its own pill, and queries pause rather than fail then.
  const stale = Boolean(hero) && online && queries.some(({ isError }) => isError);

  const row = { onSelect: openItem, onFocus, onBlur, snapOffset: ROWS_FADE + space.xs, untitled: true } as const;
  // The hero already shows what each card is. OK carries on at once, and holding OK opens its page.
  const continueRow = { ...row, onSelect: (item: BaseItem) => playItem(item), onLongPress: openItem };

  return (
    <View style={styles.screen}>
      <HeroBackdrop item={hero} />
      <View style={styles.header}>{header}</View>
      {hero ? (
        <>
          <HeroInfo item={hero} />
          <ScrollView
            style={styles.rows}
            contentContainerStyle={styles.rowsContent}
            fadingEdgeLength={{ start: ROWS_FADE, end: 0 }}
            snapToAlignment="item"
            scrollAnimationDuration={motion.scroll}
            showsVerticalScrollIndicator={false}
          >
            <Row title={t.home.continueWatching} items={continuing.items} variant="landscape" autoFocus={autoFocus} {...continueRow} />
            <Row title={t.home.favorites} items={favorites.data} variant="poster" {...row} />
            <Row title={t.home.recentlyAdded} items={recentlyAdded} variant="poster" {...row} />
            {libraries.map((view, index) => (
              <Row key={view.Id} title={view.Name ?? ''} items={suggestions[index]?.data} variant="poster" {...row} />
            ))}
          </ScrollView>
        </>
      ) : (
        <LoadFallback state={state} empty={<HomeEmpty hasLibraries={Boolean(views.data?.length)} />} />
      )}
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
  // The library grid pads its header itself.
  header: { paddingHorizontal: space.gutter, paddingTop: space.lg },
  // The hero stays put and the rows scroll below it. The focused row comes up to just below the hero.
  // The list starts a fade's length higher, so the fade falls on the row leaving and not the focused one.
  rows: { flex: 1, marginTop: space.md - ROWS_FADE },
  rowsContent: { paddingTop: ROWS_FADE, paddingBottom: space.xl * 6 },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  spacer: { flex: 1 },
});
