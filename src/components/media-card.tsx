import { episodeLabel, type BaseItem } from '@/lib/jellyfin/api';
import { landscapeUrl, posterUrl } from '@/lib/jellyfin/images';
import { cardSize } from '@/theme';

import { Card } from './card';

type Variant = keyof typeof cardSize;

type Props = {
  item: BaseItem;
  variant: Variant;
  onPress: () => void;
  onFocus?: () => void;
  hasTVPreferredFocus?: boolean;
  snapOffset?: number;
  selected?: boolean;
};

const imageFor = { poster: posterUrl, landscape: landscapeUrl } satisfies Record<Variant, unknown>;

function captions(item: BaseItem, variant: Variant) {
  if (item.Type === 'Episode' && variant === 'landscape') {
    return { title: item.SeriesName ?? item.Name, subtitle: [episodeLabel(item), item.Name].filter(Boolean).join(' · ') };
  }
  return { title: item.Name, subtitle: item.ProductionYear?.toString() };
}

export function MediaCard({ item, variant, onPress, onFocus, hasTVPreferredFocus, snapOffset, selected }: Props) {
  return (
    <Card
      id={item.Id}
      variant={variant}
      imageUri={imageFor[variant](item, cardSize[variant])}
      progress={item.UserData?.PlayedPercentage ?? 0}
      watched={Boolean(item.UserData?.Played)}
      onPress={onPress}
      onFocus={onFocus}
      hasTVPreferredFocus={hasTVPreferredFocus}
      snapOffset={snapOffset}
      selected={selected}
      {...captions(item, variant)}
    />
  );
}
