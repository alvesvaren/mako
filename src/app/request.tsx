import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { requestMedia, seerrQueries, statusLabel, tmdbImage, upcomingLabel, type SeerrResult } from '@/lib/seerr';
import { colors, radius, space, type } from '@/theme';

const POSTER = { width: 160, height: 240 };

export default function RequestScreen() {
  const params = useLocalSearchParams<{ mediaType: SeerrResult['mediaType']; id: string }>();
  const id = Number(params.id);
  const queryClient = useQueryClient();
  const { data: connection } = useQuery(seerrQueries.connection());
  const { data: media } = useQuery(seerrQueries.details(connection?.base, params.mediaType, id));

  const request = useMutation({
    mutationFn: () => requestMedia(connection?.base ?? '', { mediaType: params.mediaType, id }),
    onSuccess: () => queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] === 'seerr' && queryKey[1] !== 'connection' }),
  });

  if (!media) return <View style={styles.screen} />;

  const status = media.mediaInfo ? statusLabel[media.mediaInfo.status] : undefined;
  const year = (media.releaseDate ?? media.firstAirDate)?.slice(0, 4);
  // A premiere or next episode still ahead; otherwise this is just the year again.
  const expected = upcomingLabel(media);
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
          <Text style={type.meta}>{[year, params.mediaType === 'tv' ? 'Serie' : 'Film', status, expected !== year && expected].filter(Boolean).join('  ·  ')}</Text>
          {media.overview ? (
            <Text style={[type.body, styles.overview]} numberOfLines={6}>
              {media.overview}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {request.isSuccess ? (
              <Button icon="checkmark" label="Begärd" onPress={() => router.back()} hasTVPreferredFocus />
            ) : status ? (
              <Button label="Tillbaka" onPress={() => router.back()} hasTVPreferredFocus />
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
          {request.error ? <Text style={[type.meta, styles.error]}>{request.error.message}</Text> : null}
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
