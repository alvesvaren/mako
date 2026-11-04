import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';

import { t } from '@/i18n';
import { classifyError, describeProblem } from '@/lib/errors';
import { useOnline } from '@/lib/network';
import { colors, space, type } from '@/theme';

import { Button, type IconName } from './button';

type Action = { label: string; onPress: () => void };

type StateViewProps = {
  icon: IconName;
  title: string;
  message?: string;
  action?: Action;
  /** A second, lesser action beside the first, such as going back. */
  secondaryAction?: Action;
  /** Takes focus when shown, so the remote lands on the action instead of nothing. */
  autoFocus?: boolean;
  /** Fills the screen and centers; otherwise sits inline in a row or list. */
  fill?: boolean;
  tone?: 'neutral' | 'danger';
};

/** A quiet icon, a line of text and at most one action: the shape of every empty and error state. */
export function StateView({ icon, title, message, action, secondaryAction, autoFocus, fill, tone = 'neutral' }: StateViewProps) {
  return (
    <View style={[styles.base, fill && styles.fill]}>
      <Ionicons name={icon} size={fill ? 40 : 28} color={tone === 'danger' ? colors.danger : colors.textFaint} />
      <Text style={[fill ? type.title : type.section, styles.center]}>{title}</Text>
      {message ? <Text style={[type.meta, styles.center, styles.message]}>{message}</Text> : null}
      {action || secondaryAction ? (
        <View style={styles.action}>
          {action ? <Button label={action.label} onPress={action.onPress} hasTVPreferredFocus={autoFocus} /> : null}
          {secondaryAction ? <Button label={secondaryAction.label} onPress={secondaryAction.onPress} hasTVPreferredFocus={autoFocus && !action} /> : null}
        </View>
      ) : null}
    </View>
  );
}

type EmptyStateProps = Omit<StateViewProps, 'tone'>;

/** Nothing to show, and nothing is wrong: an empty library, no search hits. */
export function EmptyState(props: EmptyStateProps) {
  return <StateView {...props} />;
}

type ErrorStateProps = {
  error: unknown;
  onRetry?: () => void;
  /** Offers a way out beside retry: the only action left while offline or when retrying won't help. */
  onBack?: () => void;
  /** The server's URL, named in the "can't reach" message. */
  server?: string;
  autoFocus?: boolean;
  fill?: boolean;
};

/**
 * A failed load, explained by its cause: offline, server down, signed out, missing, or other.
 * While offline it says so even before a request fails, since React Query pauses instead.
 */
export function ErrorState({ error, onRetry, onBack, server, autoFocus, fill = true }: ErrorStateProps) {
  const online = useOnline();
  const problem = classifyError(error, online);
  const { icon, title, message } = describeProblem(problem, { error, server });
  // Offline retries happen on their own when the network returns.
  const action = onRetry && problem !== 'offline' ? { label: t.common.retry, onPress: onRetry } : undefined;
  const secondaryAction = onBack ? { label: t.common.back, onPress: onBack } : undefined;
  return <StateView icon={icon} title={title} message={message} action={action} secondaryAction={secondaryAction} autoFocus={autoFocus} fill={fill} tone={problem === 'generic' ? 'danger' : 'neutral'} />;
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.gutter },
  fill: { flex: 1, justifyContent: 'center' },
  center: { textAlign: 'center' },
  message: { maxWidth: 420 },
  action: { flexDirection: 'row', gap: space.sm, marginTop: space.md },
});
