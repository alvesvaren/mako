import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

import { colors, radius, space } from '@/theme';

import type { IconName } from './button';

type Props = Omit<TextInputProps, 'style'> & {
  /** Drawn before the text, brightening with focus. */
  icon?: IconName;
  /** Drawn after the text, such as a spinner while results load. */
  trailing?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function TextField({ icon, trailing, style, ...props }: Props) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.box, focused && styles.focused, style]}>
      {icon ? <Ionicons name={icon} size={18} color={focused ? colors.text : colors.textFaint} /> : null}
      <TextInput
        placeholderTextColor={colors.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        {...props}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={styles.input}
      />
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 44,
    maxWidth: 460,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  focused: { borderColor: colors.accent },
  input: { flex: 1, alignSelf: 'stretch', padding: 0, color: colors.text, fontSize: 15 },
});
