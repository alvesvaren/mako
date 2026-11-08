import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { formatRuntime, plainText } from '@/lib/format';
import type { BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { colors, space, type } from '@/theme';

import { ProgressBar } from './card';
import { ItemMeta } from './item-meta';

/** The backdrop covers the top right of the screen, three quarters of its width, at 16:9. */
const BACKDROP = { width: 720, height: 405 };
const LOGO = { width: 260, height: 72 };
/**
 * The backdrop follows focus only once it rests on a card. Holding the remote's arrow moves focus every
 * ~100 ms, and loading and fading a backdrop for each card passed would stutter the row on the TV.
 */
const BACKDROP_DELAY_MS = 250;
const CROSSFADE_MS = 400;
/** Fixed, so the rows below stay put as titles with longer overviews or no logo take focus. */
const INFO_HEIGHT = 168;
/** The background colour at an opacity, for scrims that fade the backdrop into it. */
const bg = (opacity: number) => `${colors.bg}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;

function useSettled<T>(value: T, delay: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/**
 * The focused title's backdrop behind the top of home. It fades into the background on the left, under
 * the title's details, and at the bottom, under the rows. It crossfades when focus settles on another title.
 */
export function HeroBackdrop({ item }: { item: BaseItem | undefined }) {
  const settled = useSettled(item, BACKDROP_DELAY_MS);
  const uri = settled && backdropUrl(settled, BACKDROP);

  return (
    <View style={styles.backdrop} pointerEvents="none" renderToHardwareTextureAndroid>
      {uri ? (
        <Image
          source={uri}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={{ duration: CROSSFADE_MS, effect: 'cross-dissolve' }}
        />
      ) : null}
      <LinearGradient
        colors={[bg(1), bg(0.6), bg(0)]}
        locations={[0, 0.35, 0.7]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient colors={[bg(0), bg(1)]} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** What remains of a title started but not finished, such as "32 min left". */
function remaining({ RunTimeTicks, UserData }: BaseItem) {
  const position = UserData?.PlaybackPositionTicks ?? 0;
  if (!position || !RunTimeTicks || position >= RunTimeTicks) return undefined;
  const left = formatRuntime(RunTimeTicks - position);
  return left && { label: t.home.timeLeft(left), progress: (position / RunTimeTicks) * 100 };
}

/** The focused title's logo or name, its facts and overview, above the rows. */
export function HeroInfo({ item }: { item: BaseItem }) {
  const isEpisode = item.Type === 'Episode';
  const name = (isEpisode ? item.SeriesName : item.Name) ?? item.Name ?? t.item.untitled;
  const logo = logoUrl(item, LOGO);
  const resume = remaining(item);
  const overviewLines = resume || isEpisode ? 2 : 3;

  return (
    <View style={styles.info}>
      {logo ? (
        <Image source={logo} style={LOGO} contentFit="contain" contentPosition="left" accessibilityLabel={name} />
      ) : (
        <Text style={type.hero} numberOfLines={1}>
          {name}
        </Text>
      )}
      {isEpisode && item.Name ? (
        <Text style={styles.episode} numberOfLines={1}>
          {item.Name}
        </Text>
      ) : null}
      <ItemMeta item={item} />
      {resume ? (
        <View style={styles.resume}>
          <ProgressBar progress={resume.progress} style={styles.progress} />
          <Text style={type.meta}>{resume.label}</Text>
        </View>
      ) : null}
      {item.Overview ? (
        <Text style={[type.body, styles.overview]} numberOfLines={overviewLines}>
          {plainText(item.Overview)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, width: '75%', aspectRatio: 16 / 9 },
  info: { height: INFO_HEIGHT, maxWidth: 480, paddingHorizontal: space.gutter, gap: space.sm, justifyContent: 'flex-end', overflow: 'hidden' },
  episode: { ...type.section, color: colors.text },
  resume: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progress: { width: 120 },
  overview: { color: colors.textDim },
});
