import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import {
  requestMedia,
  seerrQueries,
  statusLabel,
  tmdbImage,
  upcomingLabel,
  withdrawable,
  withdrawMedia,
  type MediaInfo,
  type SeerrResult,
  type SeerrUser,
} from '@/lib/seerr';
import { colors, radius, space, type } from '@/theme';

const POSTER = { width: 160, height: 240 };

export default function RequestScreen() {
  const params = useLocalSearchParams<{ mediaType: SeerrResult['mediaType']; id: string }>();
  const id = Number(params.id);
  const queryClient = useQueryClient();
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: media } = useQuery(seerrQueries.details(connection?.base, params.mediaType, id));

  const refresh = () => queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === 'seerr' && queryKey[1] !== 'connection' });
  const request = useMutation({
    mutationFn: () => requestMedia(connection?.base ?? '', { mediaType: params.mediaType, id }),
    onSuccess: refresh,
  });
  const withdraw = useMutation({
    mutationFn: ({ base, info, user }: { base: string; info: MediaInfo; user: SeerrUser }) => withdrawMedia(base, info, user),
    onSuccess: async () => {
      await refresh();
      router.back();
    },
  });
  // Withdrawing takes a second press, so a stray click on the remote cannot cancel a download.
  const [confirming, setConfirming] = useState(false);

  if (!media) return <View style={styles.screen} />;

  const info = media.mediaInfo;
  const status = info ? statusLabel[info.status] : undefined;
  const canWithdraw = Boolean(connection && info && withdrawable(info, connection.user).length);
  const error = request.error ?? withdraw.error;
  const confirmWithdraw = () => {
    if (!confirming) return setConfirming(true);
    if (connection && info) withdraw.mutate({ base: connection.base, info, user: connection.user });
  };
  const year = (media.releaseDate ?? media.firstAirDate)?.slice(0, 4);
  const backdrop = tmdbImage(media.backdropPath, 'w1280');
  const poster = tmdbImage(media.posterPath, 'w780');

  return (
    <View style={styles.screen}>
      {backdrop ? <Image source={backdrop} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
      <LinearGradient colors={['rgba(11,11,13,0.97)', 'rgba(11,11,13,0.8)']} style={StyleSheet.absoluteFill} />
      <View style={styles.content}>
        {poster ? <Image source={poster} style={[POSTER, styles.poster]} contentFit="cover" /> : null}
        <View style={styles.info}>
          <Text style={type.hero}>{media.title ?? media.name}</Text>
          <Text style={type.meta}>{[year, params.mediaType === 'tv' ? 'Serie' : 'Film', status, upcomingLabel(media)].filter(Boolean).join('  ·  ')}</Text>
          {media.overview ? (
            <Text style={[type.body, styles.overview]} numberOfLines={6}>
              {media.overview}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {request.isSuccess ? (
              <Button icon="checkmark" label="Begärd" onPress={() => router.back()} hasTVPreferredFocus />
            ) : status ? (
              <>
                <Button label="Tillbaka" onPress={() => router.back()} hasTVPreferredFocus onFocus={() => setConfirming(false)} />
                {canWithdraw ? (
                  <Button
                    icon="close"
                    label={withdraw.isPending ? 'Drar tillbaka…' : confirming ? 'Tryck igen för att dra tillbaka' : 'Dra tillbaka'}
                    disabled={withdraw.isPending}
                    onPress={confirmWithdraw}
                  />
                ) : null}
              </>
            ) : (
              <Button
                icon="add"
                label={request.isPending ? 'Begär…' : params.mediaType === 'tv' ? 'Begär alla säsonger' : 'Begär'}
                disabled={request.isPending}
                onPress={() => request.mutate()}
                hasTVPreferredFocus
              />
            )}
          </View>
          {error ? <Text style={[type.meta, styles.error]}>{error.message}</Text> : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xl, paddingHorizontal: space.gutter * 2 },
  poster: { borderRadius: radius.lg },
  info: { flex: 1, maxWidth: 480, gap: space.sm },
  overview: { color: colors.textDim, marginTop: space.xs },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
  error: { color: colors.danger },
});
