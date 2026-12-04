import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';

import { Markdown } from '@/components/Markdown';
import { TypingDots } from '@/components/TypingDots';
import { parseMarkdown, toPlainText } from '@/lib/markdown';
import { useTheme } from '@/theme';
import type { UiMessage } from './chatReducer';
import { ToolCard } from './ToolCard';

interface Props {
  message: UiMessage;
  onRetry: (id: string) => void;
  onTool: (id: string, accept: boolean) => void;
}

export const MessageBubble = memo(function MessageBubble({ message, onRetry, onTool }: Props) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);

  if (message.role === 'user') {
    return (
      <Animated.View entering={FadeInDown.duration(180)} style={styles.userRow}>
        <View style={[styles.userBubble, { backgroundColor: theme.color.userBubble }]}>
          <Text selectable style={[theme.font.body, { color: theme.color.onUserBubble }]}>
            {message.text}
          </Text>
        </View>
      </Animated.View>
    );
  }

  const copy = async () => {
    await Clipboard.setStringAsync(toPlainText(parseMarkdown(message.text)));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const waiting = message.status === 'sending';
  const streaming = message.status === 'streaming';
  const showActions = message.status === 'done' || message.status === 'stopped' || message.status === 'failed';

  return (
    <Animated.View entering={FadeIn.duration(160)} style={styles.assistantRow}>
      <View style={[styles.avatar, { backgroundColor: theme.color.accentSoft }]}>
        <Ionicons name="sparkles" size={14} color={theme.color.accent} />
      </View>

      <View style={styles.assistantBody}>
        {waiting ? (
          <TypingDots color={theme.color.textFaint} />
        ) : message.text ? (
          <Markdown text={message.text} color={theme.color.text} streaming={streaming} />
        ) : null}

        {message.tool ? (
          <ToolCard tool={message.tool} onAccept={() => onTool(message.id, true)} onDecline={() => onTool(message.id, false)} />
        ) : null}

        {message.status === 'failed' && message.error ? (
          <View style={[styles.error, { backgroundColor: theme.color.dangerSoft }]} accessibilityRole="alert">
            <Ionicons name="alert-circle" size={16} color={theme.color.danger} />
            <Text style={[theme.font.small, styles.errorText, { color: theme.color.danger }]}>{message.error.message}</Text>
          </View>
        ) : null}

        {showActions ? (
          <View style={styles.actions}>
            {message.status === 'stopped' ? (
              <Text style={[theme.font.small, { color: theme.color.textFaint }]}>Stopped</Text>
            ) : null}
            {message.text ? (
              <ActionChip icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? 'Copied' : 'Copy'} onPress={copy} />
            ) : null}
            {message.status === 'stopped' || message.error?.retryable ? (
              <ActionChip icon="refresh" label="Retry" onPress={() => onRetry(message.id)} />
            ) : null}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
});

function ActionChip({ icon, label, onPress }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? theme.color.accentSoft : 'transparent' }]}
    >
      <Ionicons name={icon} size={14} color={theme.color.textMuted} />
      <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  userRow: { alignItems: 'flex-end', paddingLeft: 48 },
  userBubble: { borderRadius: 20, borderBottomRightRadius: 6, paddingHorizontal: 14, paddingVertical: 10 },
  assistantRow: { flexDirection: 'row', gap: 10, paddingRight: 8 },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  assistantBody: { flex: 1, gap: 6 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9 },
  errorText: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: -6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 },
});
