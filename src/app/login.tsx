import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { QrCode } from '@/components/qr-code';
import { TextField } from '@/components/text-field';
import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import { checkQuickConnect, finishQuickConnect, findServer, quickConnectUrl, startQuickConnect } from '@/lib/jellyfin/auth';
import { useOnline } from '@/lib/network';
import { getSession, newDeviceId, signIn } from '@/lib/session';
import { colors, radius, space, type } from '@/theme';

const POLL_MS = 2000;
const QR_SIZE = 216;

/** Our own errors already read well; network and HTTP failures are named by their cause. */
function describeLoginError(error: Error, online: boolean) {
  const problem = classifyError(error, online);
  return problem === 'generic' ? error.message : describeProblem(problem).title;
}

/** Signs a user in, the first one or another one beside those already saved. */
export default function Login() {
  const online = useOnline();
  // Another user joins the server already in use, so its address is filled in.
  const [knownServer] = useState(() => getSession()?.server);
  const [address, setAddress] = useState(knownServer ?? '');
  const [deviceId] = useState(newDeviceId);

  const connect = useMutation({
    mutationFn: async (input: string) => {
      const server = await findServer(input, deviceId);
      const { Code, Secret } = await startQuickConnect(server.url, deviceId);
      return { server, code: Code, secret: Secret };
    },
  });

  const pending = connect.data;
  const poll = useQuery({
    queryKey: ['quickConnect', pending?.secret],
    enabled: Boolean(pending),
    // Stops once approved: the sign-in clears the cache, and this query with it, while it still polls.
    refetchInterval: ({ state }) => (state.data ? false : POLL_MS),
    gcTime: 0,
    queryFn: async () => {
      if (!pending) return false;
      const { Authenticated } = await checkQuickConnect(pending.server.url, pending.secret, deviceId);
      if (!Authenticated) return false;
      await signIn(await finishQuickConnect(pending.server, pending.secret, deviceId));
      router.dismissTo('/');
      return true;
    },
  });

  // While offline, React Query holds the connect and the polling until the network returns, so
  // that is said instead of an error.
  const problem = !online ? t.states.offlineTitle : connect.error ? describeLoginError(connect.error, online) : null;

  return (
    <View style={[styles.screen, pending && styles.split]}>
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
              autoFocus={!knownServer}
              keyboardType="url"
              returnKeyType="go"
            />
            {problem ? <Text style={[type.meta, online && styles.error]}>{problem}</Text> : null}
            <View style={styles.actions}>
              <Button
                label={connect.isPending ? t.login.connecting : t.login.continue}
                icon="arrow-forward"
                disabled={!address.trim() || connect.isPending}
                hasTVPreferredFocus={Boolean(knownServer)}
                onPress={() => connect.mutate(address)}
              />
            </View>
          </>
        )}
      </View>
      {pending ? <ScanCard url={quickConnectUrl(pending.server.url, pending.code)} /> : null}
    </View>
  );
}

/** The same code as a QR code, for a phone to open the server's approval page without typing it. */
function ScanCard({ url }: { url: string }) {
  return (
    <View style={styles.scan}>
      <View style={styles.halo}>
        <QrCode value={url} size={QR_SIZE} />
      </View>
      <View style={styles.scanHint}>
        <Ionicons name="phone-portrait-outline" size={14} color={colors.textDim} />
        <Text style={type.meta}>{t.login.scanHint}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, justifyContent: 'center', paddingHorizontal: space.gutter * 2 },
  // Code and steps on the left, the QR code beside them.
  split: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xl * 2 },
  panel: { flexShrink: 1, maxWidth: 460, gap: space.md },
  scan: { alignItems: 'center', gap: space.md },
  // A soft accent frame that ties the light card to the dark screen.
  halo: { padding: space.sm, borderRadius: radius.lg + space.sm, backgroundColor: colors.accentDim },
  scanHint: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  lead: { color: colors.textDim },
  error: { color: colors.danger },
  code: { color: colors.text, fontSize: 56, fontWeight: '700', letterSpacing: 12, marginVertical: space.md },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
});
