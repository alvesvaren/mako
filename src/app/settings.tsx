import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { getSeerrOverride, seerrQueries, setSeerrOverride } from '@/lib/seerr';
import { signOut, useSession } from '@/lib/session';
import { colors, space, type } from '@/theme';

export default function Settings() {
  const session = useSession();
  const queryClient = useQueryClient();
  if (!session) return <Redirect href="/login" />;

  const rows = [
    ['Server', `${session.serverName} (${session.server})`],
    ['Användare', session.userName],
    ['Version', Constants.expoConfig?.version ?? '–'],
  ];

  return (
    <View style={styles.screen}>
      <Text style={type.title}>Inställningar</Text>
      <View style={styles.rows}>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text style={[type.meta, styles.label]}>{label}</Text>
            <Text style={type.body}>{value}</Text>
          </View>
        ))}
        <SeerrStatus />
      </View>
      <SeerrOverride />
      <View style={styles.actions}>
        <Button
          icon="log-out-outline"
          label="Logga ut"
          onPress={async () => {
            await signOut();
            queryClient.clear();
          }}
        />
      </View>
    </View>
  );
}

function SeerrStatus() {
  const { data: connection, isPending, error } = useQuery(seerrQueries.connection());
  const status = isPending
    ? 'Söker…'
    : error
      ? `Fel: ${error.message}`
      : connection
        ? `${connection.base} (${connection.user.displayName ?? 'inloggad'})`
        : 'Hittades inte – installera Streamyfin-pluginet eller ange adressen nedan';
  return (
    <View style={styles.row}>
      <Text style={[type.meta, styles.label]}>Seerr</Text>
      <Text style={[type.body, styles.value]}>{status}</Text>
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
      <Text style={type.caption}>Seerr-adress (lämna tomt för automatisk)</Text>
      <View style={styles.overrideRow}>
        <View style={styles.flex}>
          <TextField value={value} onChangeText={setDraft} placeholder="seerr.example.com" keyboardType="url" onSubmitEditing={() => save.mutate()} />
        </View>
        <Button label={save.isPending ? 'Sparar…' : 'Spara'} onPress={() => save.mutate()} />
      </View>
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
  actions: { flexDirection: 'row' },
});
