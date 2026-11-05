import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getCapabilities } from '../../modules/mako-codecs';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { t } from '@/i18n';
import { autoBitrate, BITRATE_CHOICES, getBitrateSetting, measureThroughput, setBitrateSetting, type BitrateSetting } from '@/lib/bitrate';
import { supportRows } from '@/lib/capabilities-text';
import { classifyError } from '@/lib/errors';
import { useOnline } from '@/lib/network';
import { getSeerrOverride, seerrQueries, setSeerrOverride } from '@/lib/seerr';
import { setRememberProfile, signOut, useAccounts, useSession } from '@/lib/session';
import { colors, space, type } from '@/theme';

export default function Settings() {
  const session = useSession();
  // Signing out leaves this screen on its way home; it has nothing to show without a user.
  if (!session) return null;

  return (
    <View style={styles.screen}>
      <Text style={type.title}>{t.settings.title}</Text>
      <View style={styles.columns}>
        <View style={styles.main}>
          <View style={styles.rows}>
            <InfoRow label={t.settings.server} value={`${session.serverName} (${session.server})`} />
            <InfoRow label={t.settings.user} value={session.userName} />
            <InfoRow label={t.settings.version} value={Constants.expoConfig?.version ?? '–'} />
            <SeerrStatus />
          </View>
          <BitratePicker />
          <SeerrOverride />
          <Users />
        </View>
        <PlaybackSupport />
      </View>
    </View>
  );
}

/** With one user this is just sign out and add; switching and the launch picker appear with a second. */
function Users() {
  const { sessions, remember } = useAccounts();
  const several = sessions.length >= 2;

  return (
    <View style={styles.group}>
      <View style={styles.choices}>
        {several ? <Button icon="people-outline" label={t.settings.switchUser} onPress={() => router.push('/profiles')} /> : null}
        <Button icon="person-add-outline" label={t.settings.addUser} onPress={() => router.push('/login')} />
        <Button
          icon="log-out-outline"
          label={t.settings.signOut}
          onPress={() => {
            void signOut();
            router.dismissTo('/');
          }}
        />
      </View>
      {several ? (
        <>
          <View style={styles.choices}>
            <Button
              icon={remember ? 'checkbox' : 'square-outline'}
              label={t.settings.rememberProfile}
              selected={remember}
              onPress={() => void setRememberProfile(!remember)}
            />
          </View>
          <Text style={type.caption}>{t.settings.rememberProfileHint}</Text>
        </>
      ) : null}
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={[type.meta, styles.label]}>{label}</Text>
      <Text style={[type.body, styles.value]}>{value}</Text>
    </View>
  );
}

/** Where Seerr was found, or why it was not: offline, not answering, sign-in refused, or not set up. */
function useSeerrStatus() {
  const online = useOnline();
  const { data: connection, error, isPending, isFetching } = useQuery(seerrQueries.connection());
  if (error) {
    switch (classifyError(error, online)) {
      case 'offline':
        return t.states.offlineTitle;
      case 'unreachable':
        return t.settings.seerrUnreachable;
      case 'signedOut':
        return t.settings.seerrRejected;
      default:
        return t.settings.seerrError(error.message);
    }
  }
  // Pending without fetching means React Query is waiting for the network.
  if (isPending) return isFetching ? t.settings.seerrLooking : t.states.offlineTitle;
  return connection ? t.settings.seerrConnected(connection.base, connection.user.displayName) : t.settings.seerrNotFound;
}

function SeerrStatus() {
  return <InfoRow label={t.settings.seerr} value={useSeerrStatus()} />;
}

function BitratePicker() {
  const queryClient = useQueryClient();
  const { data: setting } = useQuery({ queryKey: ['settings', 'bitrate'], queryFn: getBitrateSetting });
  const { data: throughput } = useQuery({
    queryKey: ['settings', 'throughput'],
    queryFn: measureThroughput,
    enabled: setting === 'auto',
    staleTime: Infinity,
  });
  const choose = useMutation({
    mutationFn: (next: BitrateSetting) => setBitrateSetting(next),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['settings', 'bitrate'] }),
  });
  const autoMbit = throughput ? Math.round(autoBitrate(throughput) / 1_000_000) : undefined;

  return (
    <View style={styles.group}>
      <Text style={type.caption}>{t.settings.bitrate}</Text>
      <View style={styles.choices}>
        <Button label={t.settings.bitrateAuto(autoMbit)} selected={setting === 'auto'} onPress={() => choose.mutate('auto')} />
        {BITRATE_CHOICES.map((bitrate) => (
          <Button key={bitrate} label={String(bitrate / 1_000_000)} selected={setting === bitrate} onPress={() => choose.mutate(bitrate)} />
        ))}
      </View>
      <Text style={type.caption}>{t.settings.bitrateHint}</Text>
    </View>
  );
}

/** What the device reported for its device profile, so unexpected transcoding can be explained. */
function PlaybackSupport() {
  const [capabilities] = useState(getCapabilities);
  return (
    <View style={styles.support}>
      <Text style={type.section}>{t.settings.support}</Text>
      {capabilities ? (
        supportRows(capabilities).map(({ label, value }) => (
          <View key={label} style={styles.supportRow}>
            <Text style={type.caption}>{label}</Text>
            <Text style={type.meta}>{value}</Text>
          </View>
        ))
      ) : (
        <Text style={type.meta}>{t.settings.supportFallback}</Text>
      )}
    </View>
  );
}

function SeerrOverride() {
  const queryClient = useQueryClient();
  const { data: saved } = useQuery({ queryKey: ['settings', 'seerrOverride'], queryFn: getSeerrOverride });
  const [draft, setDraft] = useState<string>();
  const value = draft ?? saved ?? '';

  const save = useMutation({
    mutationFn: () => setSeerrOverride(value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['seerr', 'connection'] }),
  });

  return (
    <View style={styles.override}>
      <Text style={type.caption}>{t.settings.seerrAddress}</Text>
      <View style={styles.overrideRow}>
        <View style={styles.flex}>
          <TextField value={value} onChangeText={setDraft} placeholder="seerr.example.com" keyboardType="url" onSubmitEditing={() => save.mutate()} />
        </View>
        <Button label={save.isPending ? t.settings.saving : t.settings.save} onPress={() => save.mutate()} />
      </View>
      {save.isError ? <Text style={[type.meta, styles.error]}>{t.settings.saveFailed}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: space.gutter, gap: space.lg },
  columns: { flex: 1, flexDirection: 'row', gap: space.xl },
  main: { flex: 1, gap: space.lg },
  group: { gap: space.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  support: { width: 340, gap: space.sm },
  supportRow: { gap: 2 },
  rows: { gap: space.md },
  row: { flexDirection: 'row', gap: space.lg },
  label: { width: 100 },
  value: { flex: 1 },
  override: { gap: space.sm, maxWidth: 560 },
  overrideRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  error: { color: colors.danger },
});
