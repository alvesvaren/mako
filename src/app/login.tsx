import { useMutation, useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { TextField } from '@/components/text-field';
import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import { checkQuickConnect, finishQuickConnect, findServer, startQuickConnect } from '@/lib/jellyfin/auth';
import { useOnline } from '@/lib/network';
import { signIn, useSession } from '@/lib/session';
import { colors, space, type } from '@/theme';

const POLL_MS = 2000;

/** Our own errors already read well; network and HTTP failures are named by their cause. */
function describeLoginError(error: Error, online: boolean) {
  const problem = classifyError(error, online);
  return problem === 'generic' ? error.message : describeProblem(problem).title;
}

export default function Login() {
  const session = useSession();
  const online = useOnline();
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

  // While offline, React Query holds the connect and the polling until the network returns, so
  // that is said instead of an error.
  const problem = !online ? t.states.offlineTitle : connect.error ? describeLoginError(connect.error, online) : null;

  return (
    <View style={styles.screen}>
      <View style={styles.panel}>
        <Text style={type.hero}>
          mako<Text style={{ color: colors.accent }}>.</Text>
        </Text>

        {pending ? (
          <>
            <Text style={[type.body, styles.lead]}>{t.login.quickConnectSteps(pending.server.name)}</Text>
            <Text style={styles.code}>{pending.code}</Text>
            <View style={styles.status}>
              <ActivityIndicator color={colors.accent} />
              <Text style={type.meta}>{!online ? t.states.offlineTitle : poll.isError ? t.login.reconnecting : t.login.waiting}</Text>
            </View>
            <View style={styles.actions}>
              <Button label={t.login.newCode} icon="refresh" onPress={() => connect.mutate(address)} />
              <Button label={t.login.changeServer} onPress={() => connect.reset()} />
            </View>
          </>
        ) : (
          <>
            <Text style={[type.body, styles.lead]}>{t.login.intro}</Text>
            <TextField
              value={address}
              onChangeText={setAddress}
              onSubmitEditing={() => connect.mutate(address)}
              placeholder="jellyfin.example.com"
              autoFocus
              keyboardType="url"
              returnKeyType="go"
            />
            {problem ? <Text style={[type.meta, online && styles.error]}>{problem}</Text> : null}
            <View style={styles.actions}>
              <Button
                label={connect.isPending ? t.login.connecting : t.login.continue}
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
