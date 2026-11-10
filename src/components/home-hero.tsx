import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { formatRuntime, plainText } from '@/lib/format';
import type { BaseItem } from '@/lib/jellyfin/api';
import { backdropUrl, logoUrl } from '@/lib/jellyfin/images';
import { colors, space, type } from '@/theme';

import scrim from '../../assets/images/scrim-home.png';

import { ProgressBar } from './card';
import { ItemMeta } from './item-meta';

/** The size of the screen in dp, as on the details page, so the two share a cached image. */
const BACKDROP = { width: 960, height: 540 };
const LOGO = { width: 260, height: 72 };
const CROSSFADE_MS = 400;
/** Long enough for a screen transition coming back to home to be over. */
const TRANSITION_MS = 600;
/** Fixed, so the rows below stay put as titles with longer overviews or no logo take focus. Fits the tallest case at the overview's line counts. */
const INFO_HEIGHT = 176;

type Layer = { uri: string; id: number };

/** Enough for the settled backdrop and two more fading in over it: focus rests at most every 200 ms and a fade takes 400. */
const LAYERS = 3;
const NO_LAYERS: (Layer | undefined)[] = Array.from({ length: LAYERS }, () => undefined);

/**
 * One backdrop with its scrim, flattened into a single GPU texture and faded in as a whole once loaded.
 * The GPU then draws one full-screen layer per frame instead of two, and a crossfade only changes the
 * layer's opacity, on the native side, without drawing its contents again.
 *
 * Always mounted and given new images instead: creating these views takes the UI thread tens of
 * milliseconds, and focus coming to rest must not cost that.
 *
 * The scrim is a prerendered image (`scripts/generate-scrims.ts`), and not LinearGradient: drawn as an
 * antialiased, dithered path every frame, gradients this large saturate the TV's GPU.
 */
function BackdropLayer({ layer, flat, onShown }: { layer: Layer | undefined; flat: boolean; onShown: (id: number) => void }) {
  const [opacity] = useState(() => new Animated.Value(0));
  const uri = layer?.uri;
  useEffect(() => {
    if (!uri) opacity.setValue(0);
  }, [uri, opacity]);

  const fadeIn = () => {
    if (!layer) return;
    Animated.timing(opacity, { toValue: 1, duration: CROSSFADE_MS, easing: Easing.linear, useNativeDriver: true }).start(({ finished }) => {
      if (finished) onShown(layer.id);
    });
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity, zIndex: layer?.id ?? 0 }]} renderToHardwareTextureAndroid={flat && Boolean(uri)}>
      <Image source={uri} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" onLoadEnd={fadeIn} />
      <Image source={scrim} style={StyleSheet.absoluteFill} contentFit="fill" tintColor={colors.bg} />
    </Animated.View>
  );
}

/**
 * Whether home is on screen and not moving. A screen transition makes the whole screen a hardware layer,
 * and a hardware layer inside that one is drawn in software: on the TV, about 180 ms for each backdrop
 * and all in one frame.
 */
function useSettled() {
  const [settled, setSettled] = useState(true);
  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(() => setSettled(true), TRANSITION_MS);
      return () => {
        clearTimeout(timer);
        setSettled(false);
      };
    }, []),
  );
  return settled;
}

/**
 * The focused title's backdrop over the whole of home. It fades into the background on the left, under
 * the title's details, and darkens towards the bottom, under the rows. It crossfades when `item` changes:
 * a new layer fades in on top, and the layers under it are emptied once it covers them.
 */
export function HeroBackdrop({ item }: { item: BaseItem | undefined }) {
  const uri = item && backdropUrl(item, BACKDROP);
  const [layers, setLayers] = useState(NO_LAYERS);
  const flat = useSettled();
  const newest = layers.reduce((top, layer) => (layer && (!top || layer.id > top.id) ? layer : top), undefined);

  if (uri !== newest?.uri) {
    // Without a free layer this waits for one to empty, which re-renders and comes back here.
    const free = layers.indexOf(undefined);
    if (!uri) setLayers(NO_LAYERS);
    else if (free >= 0) setLayers(layers.with(free, { uri, id: (newest?.id ?? 0) + 1 }));
  }

  const onShown = (id: number) => setLayers((current) => current.map((layer) => (layer && layer.id < id ? undefined : layer)));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {layers.map((layer, slot) => (
        // By position: moving a layer between slots would create its views again.
        <BackdropLayer key={slot} layer={layer} flat={flat} onShown={onShown} />
      ))}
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
  info: { height: INFO_HEIGHT, maxWidth: 480, paddingHorizontal: space.gutter, gap: space.sm, overflow: 'hidden' },
  // A slot of one height, so what follows starts at the same place whatever the logo's shape.
  title: { height: LOGO.height, justifyContent: 'flex-end' },
  episode: { ...type.section, color: colors.text },
  resume: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  progress: { width: 120 },
  overview: { color: colors.textDim },
});
