import { useMutation, useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { checkQuickConnect, finishQuickConnect, findServer, startQuickConnect } from '@/lib/jellyfin/auth';
import { signIn, useSession } from '@/lib/session';
import { colors, space, type } from '@/theme';

const POLL_MS = 2000;

export default function Login() {
  const session = useSession();
  const [address, setAddress] = useState('');

  const connect = useMutation({
    mutationFn: async (input: string) => {
      const server = await findServer(input);
      const { Code, Secret } = await startQuickConnect(server.url);
      return { server, code: Code, secret: Secret };
    },
  });

  const pending = connect.data;
  const poll = useQuery({
    queryKey: ['quickConnect', pending?.secret],
    enabled: Boolean(pending),
    refetchInterval: POLL_MS,
    gcTime: 0,
    queryFn: async () => {
      if (!pending) return false;
      const { Authenticated } = await checkQuickConnect(pending.server.url, pending.secret);
      if (Authenticated) await signIn(await finishQuickConnect(pending.server, pending.secret));
      return Authenticated;
    },
  });

  if (session) return <Redirect href="/" />;

  return (
    <View style={styles.screen}>
      <View style={styles.panel}>
        <Text style={type.hero}>
          mako<Text style={{ color: colors.accent }}>.</Text>
        </Text>

        {pending ? (
          <>
            <Text style={[type.body, styles.lead]}>
              Öppna Jellyfin på telefonen → Inställningar → Quick Connect och ange koden. Ansluter till {pending.server.name}.
            </Text>
            <Text style={styles.code}>{pending.code}</Text>
            <View style={styles.status}>
              <ActivityIndicator color={colors.accent} />
              <Text style={type.meta}>{poll.isError ? 'Tappade kontakten, försöker igen…' : 'Väntar på godkännande…'}</Text>
            </View>
            <View style={styles.actions}>
              <Button label="Ny kod" icon="refresh" onPress={() => connect.mutate(address)} />
              <Button label="Byt server" onPress={() => connect.reset()} />
            </View>
          </>
        ) : (
          <>
            <Text style={[type.body, styles.lead]}>Ange adressen till din Jellyfin-server.</Text>
            <TextField
              value={address}
              onChangeText={setAddress}
              onSubmitEditing={() => connect.mutate(address)}
              placeholder="jellyfin.example.com"
              autoFocus
              keyboardType="url"
              returnKeyType="go"
            />
            {connect.error ? <Text style={[type.meta, styles.error]}>{connect.error.message}</Text> : null}
            <View style={styles.actions}>
              <Button
                label={connect.isPending ? 'Ansluter…' : 'Fortsätt'}
                icon="arrow-forward"
                disabled={!address.trim() || connect.isPending}
                onPress={() => connect.mutate(address)}
              />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', paddingHorizontal: space.gutter * 2 },
  panel: { maxWidth: 460, gap: space.md },
  lead: { color: colors.textDim },
  error: { color: colors.danger },
  code: { color: colors.text, fontSize: 56, fontWeight: '700', letterSpacing: 12, marginVertical: space.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
});
