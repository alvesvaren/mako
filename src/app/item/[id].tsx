import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { Button } from '@/components/button';
import { LoadingState } from '@/components/loading-state';
import { MediaCard } from '@/components/media-card';
import { PendingEpisodeCard, usePendingEpisodes, useSeriesSeerr, type SeriesSeerr } from '@/components/pending-episodes';
import { PlayedButton } from '@/components/played-button';
import { RequestSeasonsButton } from '@/components/request-seasons-button';
import { CardRow, Row } from '@/components/row';
import { EmptyState, ErrorState } from '@/components/state-view';
import { usePlayedToggle } from '@/hooks/played';
import { t } from '@/i18n';
import { formatClock, formatRating, formatRuntime, plainText } from '@/lib/format';
import { episodeLabel, resumeSeconds, type BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, landscapeUrl, logoUrl } from '@/lib/jellyfin/images';
import { libraryQueries, setFavorite } from '@/lib/jellyfin/library';
import { playbackQueries } from '@/lib/jellyfin/playback';
import { discardWarm, warmUp } from '@/lib/player';
import { formatAirDay, nextEpisode, sameSeasons, seerrQueries, unlistedSeasons, type PendingEpisode } from '@/lib/seerr';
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
 * When the series' next episode airs, from TMDB through Seerr. Nothing without Seerr, while it loads or
 * fails, or when TMDB has no date ahead: a library page should not show Seerr's problems.
 */
function NextAiring({ tmdbId }: { tmdbId: string | null | undefined }) {
  const id = Number(tmdbId);
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: details } = useQuery({ ...seerrQueries.details(connection?.base, 'tv', id), enabled: Boolean(connection && id) });
  const episode = details && nextEpisode(details);
  if (!episode) return null;
  // Date and name only: TMDB numbers this episode its own way, which for anime is not the library's.
  return (
    <View style={styles.meta}>
      <Ionicons name="calendar-outline" size={12} color={colors.accent} />
      <Text style={type.meta}>{t.item.nextAiring(formatAirDay(episode.airDate))}</Text>
      {episode.name ? <Text style={type.meta} numberOfLines={1}>{`· ${episode.name}`}</Text> : null}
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
          {item.Type === 'Series' && item.Status !== 'Ended' ? <NextAiring tmdbId={item.ProviderIds?.Tmdb} /> : null}
          <Text style={[type.body, styles.overview, !item.Overview && styles.noOverview]} numberOfLines={4}>
            {item.Overview ? plainText(item.Overview) : t.item.noOverview}
          </Text>
          {item.Type === 'Series' ? <SeriesActions series={item} {...actions} /> : <PlayActions item={item} {...actions} />}
        </View>
        {seriesId ? <Seasons seriesId={seriesId} currentEpisode={item.Type === 'Episode' ? item : undefined} onFocus={browse} onSelect={pick} /> : null}
        {item.Type !== 'Episode' ? <Collections item={item} onFocus={browse} /> : null}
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
      {item.Type !== 'Episode' ? <FavoriteButton item={item} onFocus={onFocus} /> : null}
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

type CollectionsProps = {
  item: BaseItem;
  /** Focus entered one of the rows. */
  onFocus: () => void;
};

/** The collections the item is part of, each a row in release order with the item itself marked. Nothing when there are none. */
function Collections({ item, onFocus }: CollectionsProps) {
  // A server without the endpoint fails this; the page then simply has no collection rows.
  const { data: collections } = useQuery(libraryQueries.collections(item.Id));
  if (!collections?.length) return null;
  return (
    // Scrolls only as far as needed to show the rows, so the details above stay in view.
    <View style={styles.collections} scrollSnapAlign="end">
      {collections.map((collection) => (
        <CollectionRow key={collection.Id} collection={collection} currentId={item.Id} onFocus={onFocus} />
      ))}
    </View>
  );
}

function CollectionRow({ collection, currentId, onFocus }: { collection: BaseItem; currentId: string; onFocus: () => void }) {
  const { data: items } = useQuery(libraryQueries.collection(collection.Id));
  const current = items?.findIndex(({ Id }) => Id === currentId) ?? -1;
  const open = ({ Id }: BaseItem) => Id !== currentId && router.push({ pathname: '/item/[id]', params: { id: Id } });
  return (
    <Row
      title={t.item.partOf(collection.Name ?? t.item.untitled)}
      items={items}
      variant="poster"
      onSelect={open}
      onFocus={onFocus}
      initialIndex={current >= 0 ? current : undefined}
      selectedId={currentId}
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

/** Tabs for seasons the library has none of yet carry this prefix and the season number. */
const UNLISTED = 'tmdb-season:';

function Seasons({ seriesId, currentEpisode, onSelect, onFocus }: SeasonsProps) {
  const { data: library, error, isPaused, refetch } = useQuery(libraryQueries.seasons(seriesId));
  const listed = new Set(library?.flatMap(({ IndexNumber }) => IndexNumber ?? []));
  const seriesSeerr = useSeriesSeerr(seriesId);
  // Only where Seerr splits the series into the same seasons as the library; otherwise nothing lines up.
  const seerr = seriesSeerr && sameSeasons(seriesSeerr.entries, [...listed]) ? seriesSeerr : undefined;
  // Seasons still to come or on their way, after the library's own. Shaped like the library's, so the tabs treat them alike.
  const unlisted: BaseItem[] = seerr
    ? unlistedSeasons(seerr.entries, listed).map(({ seasonNumber, name }) => ({
        Id: `${UNLISTED}${seasonNumber}`,
        Type: 'Season',
        IndexNumber: seasonNumber,
        Name: name,
      }))
    : [];
  const seasons = library && [...library, ...unlisted];
  const [chosen, setChosen] = useState<string>();
  // By number: an episode's SeasonId does not always match the ids Shows/Seasons returns.
  const episodeSeason = currentEpisode && seasons?.find(({ IndexNumber }) => IndexNumber === (currentEpisode.ParentIndexNumber ?? 1));
  const season =
    seasons?.find(({ Id }) => Id === chosen) ?? episodeSeason ?? library?.find(({ UserData }) => !UserData?.Played) ?? seasons?.[0];

  return (
    // Scrolls only as far as needed to show the whole block, so the details above stay in view.
    <View style={styles.seasons} scrollSnapAlign="end">
      {seasons && season ? (
        <>
          {/* Pressing past either end stays put instead of Android jumping to the nearest view elsewhere, often a row above. */}
          <TVFocusGuideView trapFocusLeft trapFocusRight>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.seasonTabs}>
            {seasons.map((tab) => (
              <Button
                key={tab.Id}
                icon={tab.Id.startsWith(UNLISTED) ? 'time-outline' : undefined}
                label={seasonName(tab)}
                selected={tab.Id === season.Id}
                onPress={() => setChosen(tab.Id)}
                onFocus={onFocus}
              />
            ))}
          </ScrollView>
          </TVFocusGuideView>
          <Episodes
            key={season.Id}
            seriesId={seriesId}
            season={season}
            seerr={seerr}
            currentEpisode={currentEpisode}
            onSelect={onSelect}
            onFocus={onFocus}
            // Keeps this season open once its last unwatched episode is marked, instead of moving on to the next.
            onTogglePlayed={() => setChosen(season.Id)}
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
  season: BaseItem;
  seerr: SeriesSeerr | undefined;
  /** Holding OK on an episode toggled it between watched and unwatched. */
  onTogglePlayed: () => void;
};

/** A library episode or one still to come, in one list ordered by episode number. */
type Slot = { key: string; number: number; episode: BaseItem; pending?: never } | { key: string; number: number; pending: PendingEpisode; episode?: never };

/** The season's episodes, with the ones TMDB lists but the library lacks in their place among them. */
function Episodes({ seriesId, season, seerr, currentEpisode, onSelect, onFocus, onTogglePlayed }: EpisodesProps) {
  const unlisted = season.Id.startsWith(UNLISTED);
  const { data: library, error, isPaused, refetch } = useQuery({ ...libraryQueries.episodes(seriesId, season.Id), enabled: !unlisted });
  const episodes = unlisted ? [] : library;
  const { pending, loading } = usePendingEpisodes(seerr, season.IndexNumber, episodes);
  const { data: series } = useQuery(libraryQueries.item(seriesId));
  // The series' own landscape art, thumb or backdrop, while the episode has no still yet.
  const fallbackImage = series && landscapeUrl(series, cardSize.landscape);
  const { isPlayed, toggle } = usePlayedToggle();
  const togglePlayed = (episode: BaseItem) => {
    onTogglePlayed();
    toggle(episode);
  };

  const slots: Slot[] = [
    // Episodes without a number keep their place at the end; `|| 0` keeps Infinity against Infinity stable.
    ...(episodes ?? []).map((episode) => ({
      key: episode.Id,
      number: episode.IndexNumber ?? Infinity,
      episode: { ...episode, UserData: { ...episode.UserData, Played: isPlayed(episode) } },
    })),
    ...pending.map((episode) => ({ key: `pending-${episode.episodeNumber}`, number: episode.episodeNumber, pending: episode })),
  ].sort((a, b) => a.number - b.number || 0);
  const currentIndex = slots.findIndex(({ episode }) => episode && episode.Id === currentEpisode?.Id);

  if (slots.length) {
    return (
      <CardRow
        title={t.item.episodes}
        data={slots}
        variant="landscape"
        keyOf={({ key }) => key}
        initialIndex={currentIndex >= 0 ? currentIndex : undefined}
        renderCard={({ episode, pending: upcoming }) =>
          episode ? (
            <MediaCard
              item={episode}
              variant="landscape"
              onPress={() => onSelect(episode)}
              onLongPress={() => togglePlayed(episode)}
              onFocus={onFocus}
              snapOffset={space.gutter}
              selected={episode.Id === currentEpisode?.Id}
              withinSeries
            />
          ) : (
            <PendingEpisodeCard episode={upcoming} tmdbId={seerr?.tmdbId ?? 0} fallbackImage={fallbackImage} onFocus={onFocus} />
          )
        }
      />
    );
  }
  if (episodes && !loading) return <EmptyState icon="film-outline" title={t.item.noEpisodesTitle} />;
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
  collections: { marginTop: space.xl },
  seasonTabs: { paddingHorizontal: space.gutter, gap: space.sm },
  // About an episode row's height, so the page does not jump when the episodes arrive.
  episodesLoading: { height: cardSize.landscape.height + space.xl * 2 + space.lg },
});
