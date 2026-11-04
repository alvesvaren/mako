import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TVFocusGuideView, View } from 'react-native';

import { t } from '@/i18n';
import { formatDay, type SeasonEntry, type SeasonState } from '@/lib/seerr';
import { colors, motion, radius, space, type } from '@/theme';

import type { IconName } from './button';

const ROW_HEIGHT = 44;

/** A requestable season shows a checkbox; the rest show where they stand. */
const stateIcon: Record<SeasonState, IconName> = {
  missing: 'square-outline',
  available: 'checkmark-circle',
  partial: 'contrast-outline',
  processing: 'arrow-down-circle-outline',
  requested: 'time-outline',
  blocked: 'ban-outline',
};

const stateLabel: Record<SeasonState, string | undefined> = {
  available: t.request.statusAvailable,
  partial: t.request.statusPartial,
  processing: t.request.statusProcessing,
  requested: t.request.statusPending,
  blocked: t.request.statusBlocklisted,
  missing: undefined,
};

/** `10 episodes · 2019`, or the premiere date while it is still ahead. */
function seasonMeta({ episodeCount, airDate }: SeasonEntry) {
  const episodes = episodeCount ? t.request.episodes(episodeCount) : t.request.noEpisodesYet;
  const upcoming = airDate && new Date(`${airDate.slice(0, 10)}T23:59:59`).getTime() >= Date.now();
  const when = airDate && (upcoming ? formatDay(airDate) : airDate.slice(0, 4));
  return [episodes, when].filter(Boolean).join('  ·  ');
}

type RowProps = {
  season: SeasonEntry;
  picked: boolean;
  disabled?: boolean;
  onToggle: (seasonNumber: number) => void;
  onFocus?: () => void;
  hasTVPreferredFocus?: boolean;
};

/**
 * One season: a checkbox while it can be requested, otherwise its state. Seasons that cannot be picked
 * still take focus, so the remote can scroll through the whole list.
 */
function SeasonRow({ season, picked, disabled, onToggle, onFocus, hasTVPreferredFocus }: RowProps) {
  const [focused, setFocused] = useState(false);
  const requestable = season.state === 'missing';
  const icon = picked ? 'checkbox' : stateIcon[season.state];
  const tint = focused ? colors.bg : picked ? colors.accent : requestable ? colors.text : colors.textDim;
  const label = stateLabel[season.state];

  return (
    <Pressable
      onPress={() => requestable && !disabled && onToggle(season.seasonNumber)}
      onFocus={() => {
        setFocused(true);
        onFocus?.();
      }}
      onBlur={() => setFocused(false)}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: picked, disabled: !requestable || disabled }}
      style={[styles.row, picked && styles.picked, focused && styles.focused]}
    >
      <Ionicons name={icon} size={18} color={tint} />
      <View style={styles.text}>
        <Text style={[styles.name, { color: focused ? colors.bg : requestable ? colors.text : colors.textDim }]} numberOfLines={1}>
          {t.request.season(season.seasonNumber)}
        </Text>
        <Text style={[type.caption, focused && styles.focusedMeta]} numberOfLines={1}>
          {seasonMeta(season)}
        </Text>
      </View>
      {label ? <Text style={[type.caption, focused && styles.focusedMeta]}>{label}</Text> : null}
    </Pressable>
  );
}

type Props = {
  seasons: SeasonEntry[];
  picked: ReadonlySet<number>;
  onToggle: (seasonNumber: number) => void;
  /** While a request is on its way: rows keep focus but no longer toggle. */
  disabled?: boolean;
  /** Puts the initial focus on the first season that can be picked, when nothing else should have it. */
  autoFocus?: boolean;
  onFocus?: () => void;
};

/** A series' seasons as a vertical, focusable list to pick which ones to request. */
export function SeasonPicker({ seasons, picked, onToggle, disabled, autoFocus, onFocus }: Props) {
  const firstRequestable = seasons.find(({ state }) => state === 'missing')?.seasonNumber ?? seasons[0]?.seasonNumber;
  const anyRequestable = seasons.some(({ state }) => state === 'missing');

  return (
    <View style={styles.panel}>
      <Text style={type.section}>{t.request.seasons}</Text>
      {anyRequestable ? <Text style={type.caption}>{t.request.pickHint}</Text> : null}
      {/* Down past the last season, or up past the first, stays in the list. */}
      <TVFocusGuideView style={styles.list} trapFocusUp trapFocusDown trapFocusRight>
      <ScrollView
        style={styles.listScroll}
        contentContainerStyle={styles.listContent}
        // Keeps the next row in view while moving through the list, so it is clear there is more.
        snapToAlignment="item"
        snapToItemPadding={ROW_HEIGHT}
        scrollAnimationDuration={motion.scroll}
        showsVerticalScrollIndicator={false}
      >
        {seasons.map((season) => (
          <SeasonRow
            key={season.seasonNumber}
            season={season}
            picked={picked.has(season.seasonNumber)}
            disabled={disabled}
            onToggle={onToggle}
            onFocus={onFocus}
            hasTVPreferredFocus={autoFocus && season.seasonNumber === firstRequestable}
          />
        ))}
      </ScrollView>
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { width: 280, maxHeight: 440, gap: space.xs },
  // Shrinks to the panel's max height, so a long list scrolls instead of overflowing the screen.
  list: { marginTop: space.sm, flexShrink: 1 },
  listScroll: { flexGrow: 0 },
  listContent: { gap: space.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    height: ROW_HEIGHT,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  picked: { backgroundColor: colors.accentDim },
  focused: { backgroundColor: colors.text },
  text: { flex: 1 },
  name: { fontSize: 13, fontWeight: '600' },
  focusedMeta: { color: colors.surfaceRaised },
});
