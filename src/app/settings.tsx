import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { t } from '@/i18n';
import { classifyError } from '@/lib/errors';
import { useOnline } from '@/lib/network';
import { getSeerrOverride, seerrQueries, setSeerrOverride } from '@/lib/seerr';
import { signOut, useSession } from '@/lib/session';
import { colors, space, type } from '@/theme';

export default function Settings() {
  const session = useSession();
  const queryClient = useQueryClient();
  if (!session) return <Redirect href="/login" />;

  return (
    <View style={styles.screen}>
      <Text style={type.title}>{t.settings.title}</Text>
      <View style={styles.rows}>
        <InfoRow label={t.settings.server} value={`${session.serverName} (${session.server})`} />
        <InfoRow label={t.settings.user} value={session.userName} />
        <InfoRow label={t.settings.version} value={Constants.expoConfig?.version ?? '–'} />
        <SeerrStatus />
      </View>
      <SeerrOverride />
      <View style={styles.actions}>
        <Button
          icon="log-out-outline"
          label={t.settings.signOut}
          onPress={async () => {
            await signOut();
            queryClient.clear();
          }}
        />
      </View>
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
  rows: { gap: space.md },
  row: { flexDirection: 'row', gap: space.lg },
  label: { width: 100 },
  value: { flex: 1 },
  override: { gap: space.sm, maxWidth: 560 },
  overrideRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  error: { color: colors.danger },
  actions: { flexDirection: 'row' },
});
