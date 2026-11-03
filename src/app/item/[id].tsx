import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Row } from '@/components/row';
import { formatClock } from '@/lib/format';
import { episodeLabel, formatRuntime, resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { libraryQueries } from '@/lib/jellyfin/library';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { colors, motion, space, type } from '@/theme';

const BACKDROP = { width: 960, height: 540 };
const LOGO = { width: 280, height: 90 };
const TOP = space.xl * 2;

function play(item: BaseItem, start = resumeSeconds(item)) {
  router.push({ pathname: '/player/[id]', params: { id: item.Id, start: String(start) } });
}

/** Negotiates the stream for the likely next press while the user reads, so playback starts sooner. */
function usePrefetchPlayback(item: BaseItem | null | undefined) {
  useQuery({ ...playbackQueries.stream(item?.Id ?? '', item ? resumeSeconds(item) : 0), enabled: Boolean(item) });
}

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: item } = useQuery(libraryQueries.item(id));
  if (!item) return <View style={styles.screen} />;
  return <ItemDetails item={item} />;
}

function Meta({ item }: { item: BaseItem }) {
  const parts = [
    item.Type === 'Episode' ? episodeLabel(item) : item.ProductionYear?.toString(),
    item.OfficialRating,
    formatRuntime(item.RunTimeTicks),
    item.Genres?.slice(0, 3).join(', '),
  ].filter(Boolean);

  return (
    <View style={styles.meta}>
      {item.CommunityRating ? (
        <>
          <Ionicons name="star" size={12} color={colors.accent} />
          <Text style={type.meta}>{item.CommunityRating.toFixed(1)}</Text>
          <Text style={type.meta}>·</Text>
        </>
      ) : null}
      {parts.map((part, index) => (
        <Fragment key={part}>
          {index ? <Text style={type.meta}>·</Text> : null}
          <Text style={type.meta}>{part}</Text>
        </Fragment>
      ))}
    </View>
  );
}

function ItemDetails({ item }: { item: BaseItem }) {
  const backdrop = backdropUrl(item, BACKDROP);
  const logo = logoUrl(item, LOGO);

  return (
    <View style={styles.screen}>
      {backdrop ? <Image source={backdrop} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={200} /> : null}
      <LinearGradient
        colors={['rgba(11,11,13,0.97)', 'rgba(11,11,13,0.75)', 'rgba(11,11,13,0.1)']}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient colors={['transparent', colors.bg]} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />

      <ScrollView contentContainerStyle={styles.content} snapToAlignment="item" scrollAnimationDuration={motion.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.info} scrollSnapOffset={TOP}>
          {item.Type === 'Episode' && item.SeriesName ? <Text style={type.meta}>{item.SeriesName}</Text> : null}
          {logo && item.Type !== 'Episode' ? (
            <Image source={logo} style={LOGO} contentFit="contain" contentPosition="left" />
          ) : (
            <Text style={type.hero}>{item.Name}</Text>
          )}
          <Meta item={item} />
          {item.Overview ? (
            <Text style={[type.body, styles.overview]} numberOfLines={4}>
              {item.Overview}
            </Text>
          ) : null}
          {item.Type === 'Series' ? <SeriesActions series={item} /> : <PlayActions item={item} />}
        </View>
        {item.Type === 'Series' ? <Seasons series={item} /> : null}
      </ScrollView>
    </View>
  );
}

function PlayActions({ item }: { item: BaseItem }) {
  usePrefetchPlayback(item);
  const position = resumeSeconds(item);
  return (
    <View style={styles.actions}>
      {position > 0 ? (
        <>
          <Button icon="play" label={`Fortsätt ${formatClock(position)}`} onPress={() => play(item)} hasTVPreferredFocus />
          <Button icon="refresh" label="Från början" onPress={() => play(item, 0)} />
        </>
      ) : (
        <Button icon="play" label="Spela" onPress={() => play(item)} hasTVPreferredFocus />
      )}
    </View>
  );
}

function SeriesActions({ series }: { series: BaseItem }) {
  const { data: next } = useQuery(libraryQueries.seriesNextUp(series.Id));
  usePrefetchPlayback(next);
  return (
    <View style={styles.actions}>
      <Button
        icon="play"
        label={next ? `Spela ${episodeLabel(next) ?? ''}` : 'Spela'}
        disabled={!next}
        onPress={() => next && play(next)}
        hasTVPreferredFocus
      />
    </View>
  );
}

function Seasons({ series }: { series: BaseItem }) {
  const { data: seasons = [] } = useQuery(libraryQueries.seasons(series.Id));
  const [chosen, setChosen] = useState<string>();
  const seasonId = chosen ?? seasons.find(({ UserData }) => !UserData?.Played)?.Id ?? seasons[0]?.Id;
  const { data: episodes } = useQuery({ ...libraryQueries.episodes(series.Id, seasonId ?? ''), enabled: Boolean(seasonId) });

  return (
    <View style={styles.seasons} scrollSnapOffset={space.xl}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasonTabs}>
        {seasons.map((season) => (
          <Button key={season.Id} label={season.Name ?? ''} selected={season.Id === seasonId} onPress={() => setChosen(season.Id)} />
        ))}
      </ScrollView>
      <Row title="Avsnitt" items={episodes} variant="landscape" onSelect={(episode) => play(episode)} snapOffset={space.xl} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: TOP, paddingBottom: space.xl * 6 },
  info: { paddingHorizontal: space.gutter, maxWidth: 520, gap: space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, flexWrap: 'wrap' },
  overview: { color: colors.textDim, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  seasons: { marginTop: space.xl, gap: space.md },
  seasonTabs: { paddingHorizontal: space.gutter, gap: space.sm },
});
