import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusScale } from '@/hooks/motion';
import { t } from '@/i18n';
import { userImageUrl } from '@/lib/jellyfin/images';
import { switchTo, useAccounts, type Session } from '@/lib/session';
import { colors, space, type } from '@/theme';

const AVATAR = 96;

/** Who is watching: the saved users, picked at launch or when switching from Settings. */
export default function Profiles() {
  const { sessions, activeId } = useAccounts();
  const focusedId = activeId ?? sessions[0]?.userId;

  const pick = (userId: string) => {
    void switchTo(userId);
    router.dismissTo('/');
  };

  return (
    <View style={styles.screen}>
      <Text style={type.title}>{t.settings.whoIsWatching}</Text>
      <View style={styles.profiles}>
        {sessions.map((session) => (
          <Profile key={session.userId} session={session} onPress={() => pick(session.userId)} hasTVPreferredFocus={session.userId === focusedId} />
        ))}
      </View>
    </View>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');

type ProfileProps = { session: Session; onPress: () => void; hasTVPreferredFocus: boolean };

/** Avatar and name. The initials show through when the user has no picture. */
function Profile({ session, onPress, hasTVPreferredFocus }: ProfileProps) {
  const { focused, scale, onFocus, onBlur } = useFocusScale();
  return (
    <View style={styles.profile}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable onPress={onPress} onFocus={onFocus} onBlur={onBlur} hasTVPreferredFocus={hasTVPreferredFocus} style={[styles.avatar, focused && styles.focused]}>
          <Text style={styles.initials}>{initials(session.userName)}</Text>
          <Image source={userImageUrl(session, AVATAR)} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        </Pressable>
      </Animated.View>
      <Text style={[type.body, styles.name, focused && styles.nameFocused]} numberOfLines={1}>
        {session.userName}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', gap: space.xl },
  profiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xl, paddingHorizontal: space.gutter },
  profile: { width: AVATAR + space.lg, alignItems: 'center', gap: space.sm },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: 'transparent',
  },
  focused: { borderColor: colors.focusRing },
  initials: { color: colors.textDim, fontSize: 32, fontWeight: '700' },
  name: { color: colors.textDim },
  nameFocused: { color: colors.text },
});
