import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { SeasonPicker } from '@/components/season-picker';
import { EmptyState, ErrorState } from '@/components/state-view';
import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import { HttpError } from '@/lib/jellyfin/api';
import { useOnline } from '@/lib/network';
import {
  missingSeasons,
  requestableSeasons,
  requestMedia,
  seasonEntries,
  seasonsToRequest,
  seerrQueries,
  statusLabel,
  tmdbImage,
  upcomingLabel,
  withdrawable,
  withdrawMedia,
  type MediaInfo,
  type SeasonEntry,
  type SeerrDetails,
  type SeerrResult,
  type SeerrUser,
} from '@/lib/seerr';
import { colors, radius, space, type } from '@/theme';

const POSTER = { width: 160, height: 240 };
/** Smaller beside a season list, which takes the right side of the screen. */
const POSTER_SMALL = { width: 120, height: 180 };

export default function RequestScreen() {
  const params = useLocalSearchParams<{ mediaType: SeerrResult['mediaType']; id: string }>();
  const id = Number(params.id);
  const online = useOnline();
  const connection = useQuery(seerrQueries.connection());
  const details = useQuery(seerrQueries.details(connection.data?.base, params.mediaType, id));

  if (connection.data && details.data) {
    return <RequestDetails base={connection.data.base} user={connection.data.user} media={details.data} mediaType={params.mediaType} id={id} />;
  }
  if (connection.data === null) {
    return (
      <View style={styles.screen}>
        <EmptyState
          icon="settings-outline"
          title={t.request.notConfiguredTitle}
          message={t.request.notConfiguredMessage}
          action={{ label: t.request.openSettings, onPress: () => router.replace('/settings') }}
          autoFocus
          fill
        />
      </View>
    );
  }
  const error = connection.error ?? details.error;
  // Offline, React Query pauses the queries instead of failing them, so there may be no error to show.
  if (error || !online) {
    return (
      <View style={styles.screen}>
        <ErrorState error={error} onRetry={() => (connection.error ? connection.refetch() : details.refetch())} server={connection.data?.base} autoFocus />
      </View>
    );
  }
  return (
    <View style={[styles.screen, styles.center]}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

type DetailsProps = { base: string; user: SeerrUser; media: SeerrDetails; mediaType: SeerrResult['mediaType']; id: number };

function RequestDetails({ base, user, media, mediaType, id }: DetailsProps) {
  const queryClient = useQueryClient();
  // A series Seerr knows seasons for is requested season by season; anything else as a whole.
  const seasons = mediaType === 'tv' ? seasonEntries(media) : [];
  const bySeason = seasons.length > 0;
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  // Withdrawing takes a second press, so a stray click on the remote cannot cancel a download.
  const [confirming, setConfirming] = useState(false);
  const calm = () => setConfirming(false);

  const refresh = () => queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === 'seerr' && queryKey[1] !== 'connection' });
  const request = useMutation({
    mutationFn: (seasonNumbers: number[] | undefined) => requestMedia(base, { mediaType, id }, seasonNumbers),
    onSuccess: async () => {
      setPicked(new Set());
      await refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: (target: MediaInfo) => withdrawMedia(base, target, user),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
  });

  const toggle = (seasonNumber: number) => {
    // Picking again after a request means another one: bring the request button back.
    request.reset();
    calm();
    setPicked((current) => {
      const next = new Set(current);
      if (!next.delete(seasonNumber)) next.add(seasonNumber);
      return next;
    });
  };

  const info = media.mediaInfo;
  const status = info ? statusLabel[info.status] : undefined;
  const toRequest = bySeason ? seasonsToRequest(seasons, picked) : undefined;
  const canRequest = bySeason ? Boolean(toRequest?.length) : !status;
  const canWithdraw = Boolean(info && withdrawable(info, user).length);
  // With only unaired seasons left to pick there is no button to start on, so start on the list.
  const startInList = bySeason && !canRequest && requestableSeasons(seasons).length > 0;
  const year = (media.releaseDate ?? media.firstAirDate)?.slice(0, 4);
  const backdrop = tmdbImage(media.backdropPath, 'w1280');
  const poster = tmdbImage(media.posterPath, 'w780');

  const confirmWithdraw = () => {
    if (!confirming) return setConfirming(true);
    if (info) withdraw.mutate(info);
  };

  return (
    <View style={styles.screen}>
      {backdrop ? <Image source={backdrop} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <LinearGradient colors={['rgba(11,11,13,0.97)', 'rgba(11,11,13,0.8)']} style={StyleSheet.absoluteFill} />
      <View style={[styles.content, bySeason && styles.contentWide]}>
        {poster ? <Image source={poster} style={[bySeason ? POSTER_SMALL : POSTER, styles.poster]} contentFit="cover" /> : null}
        <View style={styles.info}>
          <Text style={type.hero} numberOfLines={2}>
            {media.title ?? media.name}
          </Text>
          <Text style={type.meta}>
            {[year, mediaType === 'tv' ? t.common.series : t.common.movie, status, upcomingLabel(media)].filter(Boolean).join('  ·  ')}
          </Text>
          {media.overview ? (
            <Text style={[type.body, styles.overview]} numberOfLines={bySeason ? 5 : 6}>
              {media.overview}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {request.isSuccess ? (
              <Button icon="checkmark" label={t.request.requested} onPress={() => router.back()} hasTVPreferredFocus onFocus={calm} />
            ) : canRequest ? (
              <Button
                icon="add"
                label={request.isPending ? t.request.requesting : requestLabel(mediaType, seasons, toRequest, picked)}
                disabled={request.isPending}
                onPress={() => request.mutate(toRequest)}
                hasTVPreferredFocus
                onFocus={calm}
              />
            ) : (
              <Button label={t.common.back} onPress={() => router.back()} hasTVPreferredFocus={!startInList} onFocus={calm} />
            )}
            {canWithdraw ? (
              <Button
                icon="close"
                label={withdraw.isPending ? t.request.withdrawing : confirming ? t.request.withdrawConfirm : t.request.withdraw}
                disabled={withdraw.isPending}
                onPress={confirmWithdraw}
              />
            ) : null}
          </View>
          {request.error ? <ActionError title={t.request.requestFailed} error={request.error} server={base} /> : null}
          {withdraw.error ? <ActionError title={t.request.withdrawFailed} error={withdraw.error} server={base} /> : null}
        </View>
        {bySeason ? (
          <SeasonPicker seasons={seasons} picked={picked} onToggle={toggle} disabled={request.isPending} autoFocus={startInList} onFocus={calm} />
        ) : null}
      </View>
    </View>
  );
}

/** The request button's label: the picked seasons, else all or the missing ones, else the title itself. */
function requestLabel(mediaType: SeerrResult['mediaType'], seasons: SeasonEntry[], toRequest: number[] | undefined, picked: ReadonlySet<number>) {
  if (mediaType === 'movie') return t.request.request;
  if (!toRequest) return t.request.requestAll;
  if (toRequest.some((seasonNumber) => picked.has(seasonNumber))) return t.request.requestPicked(toRequest);
  if (seasons.every(({ state }) => state === 'missing')) return t.request.requestAll;
  return t.request.requestMissing(missingSeasons(seasons).length);
}

/** Why a request or withdrawal failed, under the buttons that stay put for another try. */
function ActionError({ title, error, server }: { title: string; error: Error; server: string }) {
  const online = useOnline();
  const problem = classifyError(error, online);
  const described = describeProblem(problem, { error, server });
  // Seerr answers 403 when the account lacks a permission or its quota is used up; that is not a sign-out.
  const reason = error instanceof HttpError && error.status === 403 ? t.request.notAllowed : problem === 'generic' ? described.message : described.title;
  return (
    <View style={styles.error}>
      <Ionicons name={described.icon} size={16} color={colors.danger} />
      <Text style={[type.meta, styles.errorText]}>{[title, reason].filter(Boolean).join(': ')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xl, paddingHorizontal: space.gutter * 2 },
  contentWide: { paddingHorizontal: space.gutter },
  poster: { borderRadius: radius.lg },
  info: { flex: 1, maxWidth: 480, gap: space.sm },
  overview: { color: colors.textDim, marginTop: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  error: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  errorText: { flex: 1, color: colors.danger },
});
