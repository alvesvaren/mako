import { ScrollView, StyleSheet, TVFocusGuideView } from 'react-native';

import { MenuOption } from '@/components/menu-option';
import { t } from '@/i18n';
import { formatRate } from '@/lib/format';
import { space } from '@/theme';

import { PanelHeading, SidePanel } from './side-panel';

/** The speeds on offer. The player keeps the pitch at all of them. */
export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

type Props = { rate: number; onPick: (rate: number) => void; onClose: () => void };

/** Playback speed; picking one applies it and closes the menu. */
export function SpeedMenu({ rate, onPick, onClose }: Props) {
  const pick = (value: number) => {
    onPick(value);
    onClose();
  };

  return (
    <SidePanel width={220}>
      <TVFocusGuideView style={styles.column} trapFocusUp trapFocusDown trapFocusLeft trapFocusRight>
        <PanelHeading>{t.player.speed}</PanelHeading>
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {PLAYBACK_RATES.map((value) => (
            <MenuOption
              key={value}
              name={formatRate(value)}
              detail={value === 1 ? t.player.normalSpeed : undefined}
              selected={value === rate}
              hasTVPreferredFocus={value === rate}
              onPress={() => pick(value)}
            />
          ))}
        </ScrollView>
      </TVFocusGuideView>
    </SidePanel>
  );
}

const styles = StyleSheet.create({
  column: { flex: 1, paddingHorizontal: space.lg, paddingTop: space.xl },
  list: { gap: 2, paddingBottom: space.xl },
});
