import { useQueries, useQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, type IconName } from '@/components/button';
import { Row } from '@/components/row';
import { SeerrUpcomingRow } from '@/components/seerr-row';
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

function HomeContent() {
  const views = useQuery(libraryQueries.views());
  const resume = useQuery(libraryQueries.resume());
  const nextUp = useQuery(libraryQueries.nextUp());
  const latest = useQueries({ queries: (views.data ?? []).map(({ Id }) => libraryQueries.latest(Id)) });

  const hasResume = Boolean(resume.data?.length);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      snapToAlignment="item"
      scrollAnimationDuration={motion.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.nav} scrollSnapOffset={space.lg}>
        <Button icon="search" label="Sök" onPress={() => router.push('/search')} hasTVPreferredFocus={!hasResume} />
        {views.data?.map((view) => (
          <Button
            key={view.Id}
            icon={libraryIcon[view.CollectionType ?? ''] ?? 'albums-outline'}
            label={view.Name ?? ''}
            onPress={() => router.push({ pathname: '/library/[id]', params: { id: view.Id, title: view.Name ?? '' } })}
          />
        ))}
        <View style={styles.spacer} />
        <Button icon="settings-outline" onPress={() => router.push('/settings')} />
      </View>

      <Row title="Fortsätt titta" items={resume.data} variant="landscape" onSelect={openItem} autoFocus />
      <Row title="Nästa avsnitt" items={nextUp.data} variant="landscape" onSelect={openItem} />
      {views.data?.map((view, index) => (
        <Row key={view.Id} title={`Nytt i ${view.Name}`} items={latest[index]?.data} variant="poster" onSelect={openItem} />
      ))}
      {/* Last, so it never pushes the library rows around when Seerr answers late. */}
      <SeerrUpcomingRow />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: space.lg, paddingBottom: space.xl * 4 },
  nav: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.gutter, marginBottom: space.lg },
  spacer: { flex: 1 },
});
