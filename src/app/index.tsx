import { useQueries, useQuery } from '@tanstack/react-query';
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, TVFocusGuideView, View } from 'react-native';

import { Button, type IconName } from '@/components/button';
import { LibraryGrid } from '@/components/library-grid';
import { Row } from '@/components/row';
import type { BaseItem } from '@/lib/jellyfin/api';
import { libraryQueries } from '@/lib/jellyfin/library';
import { useSession } from '@/lib/session';
import { colors, motion, space } from '@/theme';

const openItem = ({ Id }: BaseItem) => router.push({ pathname: '/item/[id]', params: { id: Id } });

const libraryIcon: Record<string, IconName> = { movies: 'film-outline', tvshows: 'tv-outline' };

export default function Home() {
  const session = useSession();
  if (!session) return <Redirect href="/login" />;
  return <HomeContent />;
}

/** While a library is shown, Back returns to the home view instead of leaving the app. */
function useBackToHome(inLibrary: boolean, goHome: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (!inLibrary) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        goHome();
        return true;
      });
      return () => subscription.remove();
    }, [inLibrary, goHome]),
  );
}

function HomeContent() {
  const { library } = useLocalSearchParams<{ library?: string }>();
  const views = useQuery(libraryQueries.views());
  const resume = useQuery(libraryQueries.resume());
  const shown = views.data?.find(({ Id }) => Id === library);
  // After switching, focus stays on the tabs; on launch it starts in the first row.
  const [switched, setSwitched] = useState(false);

  const show = (id: string | undefined) => {
    setSwitched(true);
    router.setParams({ library: id });
  };
  useBackToHome(Boolean(shown), () => show(undefined));

  const tabs = (
    <Tabs views={views.data ?? []} shown={shown?.Id} onShow={show} focusShown={switched || !resume.data?.length} />
  );
  return shown ? <LibraryGrid key={shown.Id} library={shown} header={tabs} /> : <HomeRows header={tabs} autoFocus={!switched} />;
}

type TabsProps = {
  views: BaseItem[];
  /** The library on screen; undefined for the home view. */
  shown: string | undefined;
  onShow: (id: string | undefined) => void;
  /** Gives the shown tab focus when it mounts. */
  focusShown: boolean;
};

/**
 * Home and the libraries as tabs that switch the content below in place, then search and settings.
 * Focus coming up from the content returns to the last focused tab, not whichever button is nearest.
 */
function Tabs({ views, shown, onShow, focusShown }: TabsProps) {
  return (
    <TVFocusGuideView autoFocus style={styles.tabs} scrollSnapOffset={space.lg}>
      <Button icon="home-outline" label="Hem" selected={!shown} onPress={() => onShow(undefined)} hasTVPreferredFocus={focusShown && !shown} />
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
      <Button icon="search" onPress={() => router.push('/search')} />
      <Button icon="settings-outline" onPress={() => router.push('/settings')} />
    </TVFocusGuideView>
  );
}

function HomeRows({ header, autoFocus }: { header: React.ReactElement; autoFocus: boolean }) {
  const views = useQuery(libraryQueries.views());
  const resume = useQuery(libraryQueries.resume());
  const nextUp = useQuery(libraryQueries.nextUp());
  const latest = useQueries({ queries: (views.data ?? []).map(({ Id }) => libraryQueries.latest(Id)) });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      snapToAlignment="item"
      scrollAnimationDuration={motion.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>{header}</View>
      <Row title="Fortsätt titta" items={resume.data} variant="landscape" onSelect={openItem} autoFocus={autoFocus} />
      <Row title="Nästa avsnitt" items={nextUp.data} variant="landscape" onSelect={openItem} />
      {views.data?.map((view, index) => (
        <Row key={view.Id} title={`Nytt i ${view.Name}`} items={latest[index]?.data} variant="poster" onSelect={openItem} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: space.lg, paddingBottom: space.xl * 4 },
  // The library grid pads its header itself.
  header: { paddingHorizontal: space.gutter },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  spacer: { flex: 1 },
});
