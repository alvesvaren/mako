import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { formatRuntime, plainText } from '@/lib/format';
import type { BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { colors, space, type } from '@/theme';

import { ProgressBar } from './card';
import { ItemMeta } from './item-meta';

/** The size of the screen in dp, as on the details page, so the two share a cached image. */
const BACKDROP = { width: 960, height: 540 };
const LOGO = { width: 260, height: 72 };
const CROSSFADE_MS = 400;
/** Fixed, so the rows below stay put as titles with longer overviews or no logo take focus. Fits the tallest case at the overview's line counts. */
const INFO_HEIGHT = 176;
/** The background colour at an opacity, for scrims that fade the backdrop into it. */
const bg = (opacity: number) => `${colors.bg}${Math.round(opacity * 255).toString(16).padStart(2, '0')}`;

/**
 * The focused title's backdrop, from top to bottom over the right of home. It fades into the background
 * on the left, under the title's details, and darkens towards the bottom, under the rows. It crossfades
 * when `item` changes.
 *
 * The image and scrims cover only the area where they show: on the TV, each frame's cost follows that
 * area, and across the full width holding an arrow stutters badly.
 */
export function HeroBackdrop({ item }: { item: BaseItem | undefined }) {
  const uri = item && backdropUrl(item, BACKDROP);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {uri ? (
        <Image
          source={uri}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={{ duration: CROSSFADE_MS, effect: 'cross-dissolve' }}
        />
      ) : null}
      <LinearGradient
        colors={[bg(1), bg(0.6), bg(0)]}
        locations={[0, 0.45, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={styles.scrimLeft}
      />
      <LinearGradient colors={[bg(0), bg(0.65), bg(0.9)]} locations={[0, 0.45, 1]} style={styles.scrimBottom} />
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
  const overviewLines = 3 - Number(isEpisode) - Number(Boolean(resume));

  return (
    <View style={styles.info}>
      <View style={styles.title}>
        {logo ? (
          <Image source={logo} style={LOGO} contentFit="contain" contentPosition="left bottom" accessibilityLabel={name} />
        ) : (
          <Text style={type.hero} numberOfLines={1}>
            {name}
          </Text>
        )}
      </View>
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
  image: { position: 'absolute', top: 0, bottom: 0, right: 0, width: '75%' },
  // Fully opaque at the image's left edge, which it hides.
  scrimLeft: { position: 'absolute', top: 0, bottom: 0, left: '25%', width: '55%' },
  scrimBottom: { position: 'absolute', left: 0, right: 0, top: '35%', bottom: 0 },
  info: { height: INFO_HEIGHT, maxWidth: 480, paddingHorizontal: space.gutter, gap: space.sm, overflow: 'hidden' },
  // A slot of one height, so what follows starts at the same place whatever the logo's shape.
  title: { height: LOGO.height, justifyContent: 'flex-end' },
  episode: { ...type.section, color: colors.text },
  resume: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progress: { width: 120 },
  overview: { color: colors.textDim },
});
