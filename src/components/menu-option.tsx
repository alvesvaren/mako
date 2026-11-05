import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radius, space } from '@/theme';

type Props = { name: string; detail?: string; selected: boolean; onPress: () => void; hasTVPreferredFocus?: boolean };

/** One line in a menu: inverts while focused, and a check marks the chosen ones. */
export function MenuOption({ name, detail, selected, onPress, hasTVPreferredFocus }: Props) {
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

const styles = StyleSheet.create({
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
