import { usePlayedToggle } from '@/hooks/played';
import { t } from '@/i18n';
import type { BaseItem } from '@/lib/jellyfin/api';

import { Button } from './button';

type Props = {
  /** A movie, an episode or a whole series. */
  item: BaseItem;
  onFocus?: () => void;
};

/** Icon-only toggle between watched and unwatched: a filled check while watched. */
export function PlayedButton({ item, onFocus }: Props) {
  const { isPlayed, toggle } = usePlayedToggle();
  const played = isPlayed(item);
  return (
    <Button
      icon={played ? 'checkmark-circle' : 'checkmark-circle-outline'}
      accessibilityLabel={played ? t.item.markUnplayed : t.item.markPlayed}
      onPress={() => toggle(item)}
      onFocus={onFocus}
    />
  );
}
