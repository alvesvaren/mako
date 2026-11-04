import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { t } from '@/i18n';
import type { Track } from '@/lib/jellyfin/playback';
import { codecName } from '@/lib/playback-info';
import { colors, radius, space } from '@/theme';

import { channelsText, languageText, line } from './describe';
import type { Tracks } from './hooks';
import { PanelHeading, SidePanel } from './side-panel';

const nameOf = ({ language, label }: Track) => languageText(language, label) ?? label;

/** A release-style title such as `[Group]_Latin_America_CR` made readable: `Latin America CR`. */
const tidy = (title: string | undefined) => title?.replace(/\[[^\]]*\]/g, '').replace(/_/g, ' ').trim() || undefined;

/**
 * The line under a track's name: what tells it apart. Titles only appear when another track shares
 * the language, since release tags like "[Erai-raws]_AAC_CR" are noise otherwise.
 */
function detailOf(track: Track, siblings: Track[], kind: 'audio' | 'subtitle') {
  const ambiguous = siblings.some((other) => other !== track && other.language === track.language);
  return kind === 'audio'
    ? line(ambiguous && tidy(track.title), channelsText(track.channels), track.codec && codecName(track.codec))
    : line(track.forced && t.player.forced, ambiguous && !track.forced && tidy(track.title));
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

type Props = { tracks: Tracks; onClose: () => void };

/** Audio and subtitles side by side; picking one applies it and closes the menu. */
export function TrackMenu({ tracks: { audio, subtitles, selection, select }, onClose }: Props) {
  const subtitleOn = subtitles.some(({ index }) => index === selection?.subtitle);
  const pick = (kind: 'audio' | 'subtitle', track: Track | null) => {
    select(kind, track);
    onClose();
  };

  return (
    <SidePanel width={520}>
      <TVFocusGuideView style={styles.columns} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        <View style={styles.audio}>
          <PanelHeading>{t.player.audio}</PanelHeading>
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
          <PanelHeading>{t.player.subtitles}</PanelHeading>
          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            <Option name={t.player.off} selected={!subtitleOn} onPress={() => pick('subtitle', null)} hasTVPreferredFocus={!subtitleOn} />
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
    </SidePanel>
  );
}

const styles = StyleSheet.create({
  columns: { flex: 1, flexDirection: 'row', gap: space.lg, paddingHorizontal: space.lg, paddingTop: space.xl },
  audio: { width: 190 },
  subtitles: { flex: 1 },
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
