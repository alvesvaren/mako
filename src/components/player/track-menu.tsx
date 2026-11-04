import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import type { Track } from '@/lib/jellyfin/playback';
import { colors, motion, radius, space } from '@/theme';

import type { Tracks } from './hooks';

/** Swedish names for the ISO 639-2 codes Jellyfin reports; others fall back to the server's label. */
const LANGUAGES: Record<string, string> = {
  ara: 'Arabiska',
  ces: 'Tjeckiska',
  chi: 'Kinesiska',
  dan: 'Danska',
  deu: 'Tyska',
  dut: 'Nederländska',
  ell: 'Grekiska',
  eng: 'Engelska',
  fin: 'Finska',
  fra: 'Franska',
  fre: 'Franska',
  ger: 'Tyska',
  heb: 'Hebreiska',
  hin: 'Hindi',
  hun: 'Ungerska',
  ind: 'Indonesiska',
  ita: 'Italienska',
  jpn: 'Japanska',
  kor: 'Koreanska',
  may: 'Malajiska',
  msa: 'Malajiska',
  nld: 'Nederländska',
  nob: 'Norska',
  nor: 'Norska',
  pol: 'Polska',
  por: 'Portugisiska',
  rus: 'Ryska',
  spa: 'Spanska',
  swe: 'Svenska',
  tha: 'Thailändska',
  tur: 'Turkiska',
  ukr: 'Ukrainska',
  vie: 'Vietnamesiska',
  zho: 'Kinesiska',
};

const CHANNELS: Record<string, string> = { mono: 'Mono', stereo: 'Stereo' };

/** `Stereo`, `5.1`: FFmpeg's layout names without variants like `(side)`. */
const channelsOf = (layout: string) => CHANNELS[layout] ?? layout.replace(/\(.*\)$/, '');

const nameOf = ({ language, label }: Track) => (language && LANGUAGES[language]) ?? label;

/** A release-style title such as `[Group]_Latin_America_CR` made readable: `Latin America CR`. */
const tidy = (title: string | undefined) => title?.replace(/\[[^\]]*\]/g, '').replace(/_/g, ' ').trim() || undefined;

/**
 * The line under a track's name: what tells it apart. Titles only appear when another track shares
 * the language, since release tags like "[Erai-raws]_AAC_CR" are noise otherwise.
 */
function detailOf(track: Track, siblings: Track[], kind: 'audio' | 'subtitle') {
  const ambiguous = siblings.some((other) => other !== track && other.language === track.language);
  const parts =
    kind === 'audio'
      ? [ambiguous ? tidy(track.title) : undefined, track.channels && channelsOf(track.channels), track.codec?.toUpperCase()]
      : [track.forced ? 'Tvingad' : undefined, ambiguous && !track.forced ? tidy(track.title) : undefined];
  return parts.filter(Boolean).join(' · ');
}

type OptionProps = { name: string; detail?: string; selected: boolean; onPress: () => void; hasTVPreferredFocus?: boolean };

function Option({ name, detail, selected, onPress, hasTVPreferredFocus }: OptionProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      hasTVPreferredFocus={hasTVPreferredFocus}
      style={[styles.option, focused && styles.optionFocused]}
    >
      <View style={styles.optionText}>
        <Text style={[styles.name, selected && styles.nameSelected, focused && styles.onFocus]} numberOfLines={1}>
          {name}
        </Text>
        {detail ? (
          <Text style={[styles.detail, focused && styles.detailFocused]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {selected ? <Ionicons name="checkmark" size={16} color={focused ? colors.bg : colors.accent} /> : null}
    </Pressable>
  );
}

/** Slides in from the right, on the native driver. */
function useSlideIn() {
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: motion.fade, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [progress]);
  return { opacity: progress, transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [space.xl, 0] }) }] };
}

type Props = { tracks: Tracks; onClose: () => void };

/** Audio and subtitles side by side; picking one applies it and closes the menu. */
export function TrackMenu({ tracks: { audio, subtitles, selection, select }, onClose }: Props) {
  const slide = useSlideIn();
  const subtitleOn = subtitles.some(({ index }) => index === selection?.subtitle);
  const pick = (kind: 'audio' | 'subtitle', track: Track | null) => {
    select(kind, track);
    onClose();
  };

  return (
    <Animated.View style={[styles.panel, slide]}>
      <TVFocusGuideView style={styles.columns} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        <View style={styles.audio}>
          <Text style={styles.heading}>Ljud</Text>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {audio.map((track) => (
              <Option
                key={track.index}
                name={nameOf(track)}
                detail={detailOf(track, audio, 'audio')}
                selected={track.index === selection?.audio}
                onPress={() => pick('audio', track)}
              />
            ))}
          </ScrollView>
        </View>
        <View style={styles.subtitles}>
          <Text style={styles.heading}>Undertexter</Text>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            <Option name="Av" selected={!subtitleOn} onPress={() => pick('subtitle', null)} hasTVPreferredFocus={!subtitleOn} />
            {subtitles.map((track) => (
              <Option
                key={track.index}
                name={nameOf(track)}
                detail={detailOf(track, subtitles, 'subtitle')}
                selected={track.index === selection?.subtitle}
                hasTVPreferredFocus={track.index === selection?.subtitle}
                onPress={() => pick('subtitle', track)}
              />
            ))}
          </ScrollView>
        </View>
      </TVFocusGuideView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: 520,
    backgroundColor: 'rgba(14,14,18,0.94)',
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
  },
  columns: { flex: 1, flexDirection: 'row', gap: space.lg, paddingHorizontal: space.lg, paddingTop: space.xl },
  audio: { width: 190 },
  subtitles: { flex: 1 },
  heading: {
    color: colors.textFaint,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: space.sm,
    paddingHorizontal: space.md,
  },
  list: { gap: 2, paddingBottom: space.xl },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
  },
  optionFocused: { backgroundColor: colors.text },
  optionText: { flex: 1 },
  name: { color: colors.text, fontSize: 14, fontWeight: '600' },
  nameSelected: { color: colors.accent },
  onFocus: { color: colors.bg },
  detail: { color: colors.textDim, fontSize: 11, marginTop: 1 },
  detailFocused: { color: colors.surfaceRaised },
});
