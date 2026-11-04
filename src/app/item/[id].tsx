import Ionicons from '@expo/vector-icons/Ionicons';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { Row } from '@/components/row';
import { formatClock } from '@/lib/format';
import { episodeLabel, formatRuntime, resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { libraryQueries } from '@/lib/jellyfin/library';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { discardWarm, warmUp } from '@/lib/player';
import { colors, motion, space, type } from '@/theme';

const BACKDROP = { width: 960, height: 540 };
const LOGO = { width: 280, height: 90 };
const TOP = space.xl * 2;
/** Only preload once the user lingers, so quickly browsing past items starts no streams. */
const WARM_DELAY_MS = 500;

function play(item: BaseItem, start = resumeSeconds(item)) {
  router.push({ pathname: '/player/[id]', params: { id: item.Id, start: String(start) } });
}

/**
 * Negotiates and preloads the stream for the likely next press while the user reads, so pressing
 * play only has to start a player that is already buffered.
 *
 * Paused while `active` is false: opening a stream makes ExoPlayer download, demux and hand embedded
 * fonts to libass, which on the TV's weak CPU stutters any list being scrolled at the same time.
 */
function useWarmPlayback(item: BaseItem | null | undefined, active: boolean) {
  const start = item ? resumeSeconds(item) : 0;
  const { data: stream } = useQuery({ ...playbackQueries.stream(item?.Id ?? '', start), enabled: Boolean(item) });
  useEffect(() => {
    if (!stream || !active) return;
    const timer = setTimeout(() => warmUp(stream, start), WARM_DELAY_MS);
    return () => {
      clearTimeout(timer);
      discardWarm(stream);
    };
  }, [stream, start, active]);
}

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Episodes switched to in place keep focus in the episode list instead of jumping to play.
  const [openedWith] = useState(id);
  // Keeps the page up while switching between episodes in place.
  const { data: item } = useQuery({ ...libraryQueries.item(id), placeholderData: keepPreviousData });
  if (!item) return <View style={styles.screen} />;
  return <ItemDetails item={item} autoFocus={item.Id === openedWith} />;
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

/**
 * Backdrop and scrims, flattened into one GPU texture. Otherwise every frame of a scroll on top of
 * it redraws a full-screen image and two full-screen gradients, more than the TV's GPU keeps up with.
 */
function Backdrop({ uri }: { uri: string | undefined }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" renderToHardwareTextureAndroid>
      {uri ? <Image source={uri} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={200} /> : null}
      <LinearGradient
        colors={['rgba(11,11,13,0.97)', 'rgba(11,11,13,0.75)', 'rgba(11,11,13,0.1)']}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient colors={['transparent', colors.bg]} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

function ItemDetails({ item, autoFocus }: { item: BaseItem; autoFocus: boolean }) {
  const logo = logoUrl(item, LOGO);
  // One episode list for a series and its episodes, so picking an episode swaps the page in place.
  // Kept from the first item: an episode's SeriesId can differ from the id of the series it was picked
  // from, and a new id would reload the seasons and drop focus from the list.
  const [seriesId] = useState(item.Type === 'Series' ? item.Id : (item.SeriesId ?? undefined));
  // True while focus is in the season tabs or episode list rather than on the play buttons.
  const [browsing, setBrowsing] = useState(!autoFocus);
  const browse = () => setBrowsing(true);
  const stopBrowsing = () => setBrowsing(false);

  return (
    <View style={styles.screen}>
      <Backdrop uri={backdropUrl(item, BACKDROP)} />

      <ScrollView
        contentContainerStyle={styles.content}
        snapToAlignment="item"
        snapToItemPadding={space.lg}
        scrollAnimationDuration={motion.scroll}
        showsVerticalScrollIndicator={false}
      >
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
          {item.Type === 'Series' ? (
            <SeriesActions series={item} autoFocus={autoFocus} warm={!browsing} onFocus={stopBrowsing} />
          ) : (
            <PlayActions item={item} autoFocus={autoFocus} warm={!browsing} onFocus={stopBrowsing} />
          )}
        </View>
        {seriesId ? (
          <Seasons
            seriesId={seriesId}
            currentEpisode={item.Type === 'Episode' ? item : undefined}
            onFocus={browse}
            onSelect={(episode) => router.setParams({ id: episode.Id })}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

type ActionsProps = { autoFocus: boolean; warm: boolean; onFocus: () => void };

function PlayActions({ item, autoFocus, warm, onFocus }: ActionsProps & { item: BaseItem }) {
  useWarmPlayback(item, warm);
  const position = resumeSeconds(item);
  return (
    <View style={styles.actions}>
      {position > 0 ? (
        <>
          <Button icon="play" label={`Fortsätt ${formatClock(position)}`} onPress={() => play(item)} hasTVPreferredFocus={autoFocus} onFocus={onFocus} />
          <Button icon="refresh" label="Från början" onPress={() => play(item, 0)} onFocus={onFocus} />
        </>
      ) : (
        <Button icon="play" label="Spela" onPress={() => play(item)} hasTVPreferredFocus={autoFocus} onFocus={onFocus} />
      )}
    </View>
  );
}

function SeriesActions({ series, autoFocus, warm, onFocus }: ActionsProps & { series: BaseItem }) {
  const { data: next } = useQuery(libraryQueries.seriesNextUp(series.Id));
  useWarmPlayback(next, warm);
  return (
    <View style={styles.actions}>
      <Button
        icon="play"
        label={next ? `Spela ${episodeLabel(next) ?? ''}` : 'Spela'}
        disabled={!next}
        onPress={() => next && play(next)}
        hasTVPreferredFocus={autoFocus}
        onFocus={onFocus}
      />
    </View>
  );
}

type SeasonsProps = {
  seriesId: string;
  /** On an episode's page: opens its season and marks it in the list. */
  currentEpisode?: BaseItem;
  onSelect: (episode: BaseItem) => void;
  /** Focus entered the season tabs or the episode list. */
  onFocus: () => void;
};

function Seasons({ seriesId, currentEpisode, onSelect, onFocus }: SeasonsProps) {
  const { data: seasons = [] } = useQuery(libraryQueries.seasons(seriesId));
  const [chosen, setChosen] = useState<string>();
  // By number: an episode's SeasonId does not always match the ids Shows/Seasons returns.
  const episodeSeason = currentEpisode && seasons.find(({ IndexNumber }) => IndexNumber === (currentEpisode.ParentIndexNumber ?? 1));
  const seasonId = chosen ?? episodeSeason?.Id ?? seasons.find(({ UserData }) => !UserData?.Played)?.Id ?? seasons[0]?.Id;
  const { data: episodes } = useQuery({ ...libraryQueries.episodes(seriesId, seasonId ?? ''), enabled: Boolean(seasonId) });
  const currentIndex = episodes?.findIndex(({ Id }) => Id === currentEpisode?.Id) ?? -1;

  return (
    // Scrolls only as far as needed to show the whole block, so the details above stay in view.
    <View style={styles.seasons} scrollSnapAlign="end">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasonTabs}>
        {seasons.map((season) => (
          <Button key={season.Id} label={season.Name ?? ''} selected={season.Id === seasonId} onPress={() => setChosen(season.Id)} onFocus={onFocus} />
        ))}
      </ScrollView>
      <Row
        key={seasonId}
        title="Avsnitt"
        items={episodes}
        variant="landscape"
        onSelect={onSelect}
        onFocus={onFocus}
        initialIndex={currentIndex >= 0 ? currentIndex : undefined}
        selectedId={currentEpisode?.Id}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: TOP, paddingBottom: space.lg },
  info: { paddingHorizontal: space.gutter, maxWidth: 520, gap: space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, flexWrap: 'wrap' },
  overview: { color: colors.textDim, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  seasons: { marginTop: space.xl, gap: space.md },
  seasonTabs: { paddingHorizontal: space.gutter, gap: space.sm },
});
