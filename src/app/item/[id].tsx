import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { Button } from '@/components/button';
import { LoadingState } from '@/components/loading-state';
import { PlayedButton } from '@/components/played-button';
import { RequestSeasonsButton } from '@/components/request-seasons-button';
import { Row } from '@/components/row';
import { EmptyState, ErrorState } from '@/components/state-view';
import { usePlayedToggle } from '@/hooks/played';
import { t } from '@/i18n';
import { formatClock, formatRating, formatRuntime, plainText } from '@/lib/format';
import { episodeLabel, resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { libraryQueries, setFavorite } from '@/lib/jellyfin/library';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { discardWarm, warmUp } from '@/lib/player';
import { getSession } from '@/lib/session';
import { cardSize, colors, motion, space, type } from '@/theme';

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
  // The episode last picked in place. Its card's data stands in until the full item loads, so the
  // page swaps at once and its play button is there to take focus.
  const [picked, setPicked] = useState<BaseItem>();
  const { data: item, error, isPaused, refetch } = useQuery({
    ...libraryQueries.item(id),
    // Otherwise the previous item, so the page stays up while switching episodes in place.
    placeholderData: (previous) => (picked?.Id === id ? picked : previous),
  });
  const pick = (episode: BaseItem) => {
    setPicked(episode);
    router.setParams({ id: episode.Id });
  };

  // Content wins over a later failure: a failed background refetch keeps showing what loaded.
  if (item) return <ItemDetails item={item} onPick={pick} />;
  return (
    <View style={styles.screen}>
      {error || isPaused ? (
        <ErrorState error={error} onRetry={refetch} server={getSession()?.server} autoFocus />
      ) : (
        <LoadingState fill />
      )}
    </View>
  );
}

function Meta({ item }: { item: BaseItem }) {
  const parts = [
    // Not through Intl: a year is not grouped like a number ("2 024").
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
          <Text style={type.meta}>{formatRating(item.CommunityRating)}</Text>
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
        // Pure black, not the background's blue-grey: grey scrims wash the artwork into the grey
        // buttons, and black keeps them standing out.
        colors={['rgba(0,0,0,0.95)', 'rgba(0,0,0,0.8)', 'rgba(0,0,0,0.1)']}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient colors={['transparent', 'black']} locations={[0.5, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** A season's own name, else its number. */
const seasonName = ({ Name, IndexNumber }: BaseItem) => Name ?? (IndexNumber == null ? t.item.untitled : t.item.season(IndexNumber));

type ItemDetailsProps = {
  item: BaseItem;
  /** Shows another episode in place of this item. */
  onPick: (episode: BaseItem) => void;
};

function ItemDetails({ item, onPick }: ItemDetailsProps) {
  const logo = logoUrl(item, LOGO);
  // One episode list for a series and its episodes, so picking an episode swaps the page in place.
  // Kept from the first item: an episode's SeriesId can differ from the id of the series it was picked
  // from, and a new id would reload the seasons and drop focus from the list.
  const [seriesId] = useState(item.Type === 'Series' ? item.Id : (item.SeriesId ?? undefined));
  // True while focus is in the season tabs or episode list rather than on the play buttons.
  const [browsing, setBrowsing] = useState(false);
  const browse = () => setBrowsing(true);
  const stopBrowsing = () => setBrowsing(false);

  // The item whose play button takes focus: the one the page opened with, then each episode picked
  // in place, so OK right after picking plays it. Focus is handed over by mounting the play button
  // with hasTVPreferredFocus. Android TV acts on that prop only when a view is created or the prop
  // turns true, so the button is keyed by item: a new item's button is a new view, and the old one
  // never re-takes focus. Being the same view across refetches, it keeps focus when coming back from
  // the player, even as its label changes to the new resume point.
  const [focusId, setFocusId] = useState(item.Id);
  // Picking the episode already shown changes no item, so this remounts its button instead.
  const [refocus, setRefocus] = useState(0);
  const pick = (episode: BaseItem) => {
    setFocusId(episode.Id);
    if (episode.Id === item.Id) setRefocus((count) => count + 1);
    else onPick(episode);
  };
  const actions = { autoFocus: item.Id === focusId, focusKey: `${item.Id}:${refocus}`, warm: !browsing, onFocus: stopBrowsing };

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
            <Text style={type.hero}>{item.Name ?? t.item.untitled}</Text>
          )}
          <Meta item={item} />
          <Text style={[type.body, styles.overview, !item.Overview && styles.noOverview]} numberOfLines={4}>
            {item.Overview ? plainText(item.Overview) : t.item.noOverview}
          </Text>
          {item.Type === 'Series' ? <SeriesActions series={item} {...actions} /> : <PlayActions item={item} {...actions} />}
        </View>
        {seriesId ? <Seasons seriesId={seriesId} currentEpisode={item.Type === 'Episode' ? item : undefined} onFocus={browse} onSelect={pick} /> : null}
      </ScrollView>
    </View>
  );
}

type ActionsProps = {
  /** The play button takes focus when it mounts. */
  autoFocus: boolean;
  /** A new key remounts the play button, so it takes focus again. */
  focusKey: string;
  warm: boolean;
  onFocus: () => void;
};

function PlayActions({ item, autoFocus, focusKey, warm, onFocus }: ActionsProps & { item: BaseItem }) {
  useWarmPlayback(item, warm);
  const position = resumeSeconds(item);
  return (
    <View style={styles.actions}>
      <Button
        key={focusKey}
        icon="play"
        label={position > 0 ? t.item.resume(formatClock(position)) : t.item.play}
        onPress={() => play(item)}
        hasTVPreferredFocus={autoFocus}
        onFocus={onFocus}
      />
      {position > 0 ? <Button icon="refresh" label={t.item.fromStart} onPress={() => play(item, 0)} onFocus={onFocus} /> : null}
      <PlayedButton item={item} onFocus={onFocus} />
      {item.Type === 'Movie' ? <FavoriteButton item={item} onFocus={onFocus} /> : null}
    </View>
  );
}

function SeriesActions({ series, autoFocus, focusKey, warm, onFocus }: ActionsProps & { series: BaseItem }) {
  const { data: next } = useQuery(libraryQueries.seriesNextUp(series.Id));
  useWarmPlayback(next, warm);
  const label = next && episodeLabel(next);
  return (
    <View style={styles.actions}>
      <Button
        key={focusKey}
        icon="play"
        label={label ? t.item.playEpisode(label) : t.item.play}
        disabled={!next}
        onPress={() => next && play(next)}
        hasTVPreferredFocus={autoFocus}
        onFocus={onFocus}
      />
      <RequestSeasonsButton tmdbId={series.ProviderIds?.Tmdb} onFocus={onFocus} />
      <PlayedButton item={series} onFocus={onFocus} />
      <FavoriteButton item={series} onFocus={onFocus} />
    </View>
  );
}

/**
 * A heart that adds the item to the favorites row on home. Shows the new state as soon as it is
 * pressed, and keeps it until the item has been refetched; reverts if the server refuses.
 */
function FavoriteButton({ item, onFocus }: { item: BaseItem; onFocus: () => void }) {
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (favorite: boolean) => setFavorite(item.Id, favorite),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryQueries.item(item.Id).queryKey }),
        queryClient.invalidateQueries({ queryKey: libraryQueries.favorites().queryKey }),
      ]),
  });
  const favorite = toggle.isPending ? toggle.variables : Boolean(item.UserData?.IsFavorite);
  return (
    <Button
      icon={favorite ? 'heart' : 'heart-outline'}
      accessibilityLabel={favorite ? t.item.removeFavorite : t.item.addFavorite}
      onPress={() => !toggle.isPending && toggle.mutate(!favorite)}
      onFocus={onFocus}
    />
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
  const { data: seasons, error, isPaused, refetch } = useQuery(libraryQueries.seasons(seriesId));
  const [chosen, setChosen] = useState<string>();
  // By number: an episode's SeasonId does not always match the ids Shows/Seasons returns.
  const episodeSeason = currentEpisode && seasons?.find(({ IndexNumber }) => IndexNumber === (currentEpisode.ParentIndexNumber ?? 1));
  const seasonId = chosen ?? episodeSeason?.Id ?? seasons?.find(({ UserData }) => !UserData?.Played)?.Id ?? seasons?.[0]?.Id;

  return (
    // Scrolls only as far as needed to show the whole block, so the details above stay in view.
    <View style={styles.seasons} scrollSnapAlign="end">
      {seasons && seasonId ? (
        <>
          {/* Pressing past either end stays put instead of Android jumping to the nearest view elsewhere, often a row above. */}
          <TVFocusGuideView trapFocusLeft trapFocusRight>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasonTabs}>
            {seasons.map((season) => (
              <Button key={season.Id} label={seasonName(season)} selected={season.Id === seasonId} onPress={() => setChosen(season.Id)} onFocus={onFocus} />
            ))}
          </ScrollView>
          </TVFocusGuideView>
          <Episodes
            key={seasonId}
            seriesId={seriesId}
            seasonId={seasonId}
            currentEpisode={currentEpisode}
            onSelect={onSelect}
            onFocus={onFocus}
            // Keeps this season open once its last unwatched episode is marked, instead of moving on to the next.
            onTogglePlayed={() => setChosen(seasonId)}
          />
        </>
      ) : seasons ? (
        <EmptyState icon="albums-outline" title={t.item.noSeasonsTitle} message={t.item.noSeasonsMessage} />
      ) : error || isPaused ? (
        <ErrorState error={error} onRetry={refetch} server={getSession()?.server} fill={false} />
      ) : (
        <LoadingState style={styles.episodesLoading} />
      )}
    </View>
  );
}

type EpisodesProps = SeasonsProps & {
  seasonId: string;
  /** Holding OK on an episode toggled it between watched and unwatched. */
  onTogglePlayed: () => void;
};

function Episodes({ seriesId, seasonId, currentEpisode, onSelect, onFocus, onTogglePlayed }: EpisodesProps) {
  const { data: episodes, error, isPaused, refetch } = useQuery(libraryQueries.episodes(seriesId, seasonId));
  const { isPlayed, toggle } = usePlayedToggle();
  const currentIndex = episodes?.findIndex(({ Id }) => Id === currentEpisode?.Id) ?? -1;
  const togglePlayed = (episode: BaseItem) => {
    onTogglePlayed();
    toggle(episode);
  };

  if (episodes?.length) {
    const shown = episodes.map((episode) => ({ ...episode, UserData: { ...episode.UserData, Played: isPlayed(episode) } }));
    return (
      <Row
        title={t.item.episodes}
        items={shown}
        variant="landscape"
        onSelect={onSelect}
        onLongPress={togglePlayed}
        onFocus={onFocus}
        initialIndex={currentIndex >= 0 ? currentIndex : undefined}
        selectedId={currentEpisode?.Id}
        withinSeries
      />
    );
  }
  if (episodes) return <EmptyState icon="film-outline" title={t.item.noEpisodesTitle} />;
  // Inline and without focus: focus stays on the season tab, and the retry is one press down.
  if (error || isPaused) return <ErrorState error={error} onRetry={refetch} server={getSession()?.server} fill={false} />;
  return <LoadingState style={styles.episodesLoading} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingTop: TOP, paddingBottom: space.lg },
  info: { paddingHorizontal: space.gutter, maxWidth: 520, gap: space.sm },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, flexWrap: 'wrap' },
  overview: { color: colors.textDim, marginTop: space.xs },
  noOverview: { color: colors.textFaint },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  seasons: { marginTop: space.xl, gap: space.md },
  seasonTabs: { paddingHorizontal: space.gutter, gap: space.sm },
  // About an episode row's height, so the page does not jump when the episodes arrive.
  episodesLoading: { height: cardSize.landscape.height + space.xl * 2 + space.lg },
});
