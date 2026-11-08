import { episodeLabel, type BaseItem } from '@/lib/jellyfin/api';
import { landscapeUrl, posterUrl } from '@/lib/jellyfin/images';
import { cardSize } from '@/theme';

import { Card } from './card';

type Variant = keyof typeof cardSize;

type Props = {
  item: BaseItem;
  variant: Variant;
  onPress: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  hasTVPreferredFocus?: boolean;
  snapOffset?: number;
  selected?: boolean;
  /** Shown among a series' own episodes, where the series name would only repeat itself. */
  withinSeries?: boolean;
  /** Artwork only, without the title and subtitle below it. */
  untitled?: boolean;
};

const imageFor = { poster: posterUrl, landscape: landscapeUrl } satisfies Record<Variant, unknown>;

export function captions(item: BaseItem, variant: Variant, withinSeries = false) {
  if (item.Type === 'Episode' && withinSeries) {
    return { title: item.IndexNumber == null ? item.Name : `${item.IndexNumber}. ${item.Name ?? ''}`.trim() };
  }
  if (item.Type === 'Episode' && variant === 'landscape') {
    return { title: item.SeriesName ?? item.Name, subtitle: [episodeLabel(item), item.Name].filter(Boolean).join(' · ') };
  }
  return { title: item.Name, subtitle: item.ProductionYear?.toString() };
}

/**
 * A bar for playback in progress; for a series or season, the episodes still unwatched once some are.
 * Jellyfin's PlayedPercentage on those is the share of episodes watched, which as a bar reads like a
 * position in a video.
 */
const FOLDERS = new Set(['Series', 'Season', 'BoxSet']);

export function progressOf({ Type, UserData }: BaseItem) {
  if (!FOLDERS.has(Type ?? '')) return { progress: UserData?.PlayedPercentage ?? 0 };
  const started = (UserData?.PlayedPercentage ?? 0) > 0;
  return { progress: 0, unwatched: started && !UserData?.Played ? (UserData?.UnplayedItemCount ?? undefined) : undefined };
}

export function MediaCard({ item, variant, onPress, onLongPress, onFocus, onBlur, hasTVPreferredFocus, snapOffset, selected, withinSeries, untitled }: Props) {
  return (
    <Card
      id={item.Id}
      variant={variant}
      imageUri={imageFor[variant](item, cardSize[variant])}
      {...progressOf(item)}
      watched={Boolean(item.UserData?.Played)}
      onPress={onPress}
      onLongPress={onLongPress}
      onFocus={onFocus}
      onBlur={onBlur}
      hasTVPreferredFocus={hasTVPreferredFocus}
      snapOffset={snapOffset}
      selected={selected}
      untitled={untitled}
      {...captions(item, variant, withinSeries)}
    />
  );
}
