import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { dueLabel } from '@/lib/format';
import { useTheme } from '@/theme';
import type { UiMessage } from './chatReducer';

interface Props {
  tool: NonNullable<UiMessage['tool']>;
  onAccept: () => void;
  onDecline: () => void;
}

/**
 * The model can only *propose* an action. Nothing is written until the user
 * taps Add, which keeps a person in control of every change the assistant makes.
 */
export function ToolCard({ tool, onAccept, onDecline }: Props) {
  const theme = useTheme();
  const done = tool.state === 'accepted' || tool.state === 'declined';

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={[styles.card, { backgroundColor: theme.color.surfaceRaised, borderColor: theme.color.border }]}
      accessibilityLabel={`Proposed reminder: ${tool.input.title}, ${dueLabel(tool.input.dueAt)}`}
    >
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: theme.color.accentSoft }]}>
          <Ionicons name="alarm-outline" size={18} color={theme.color.accent} />
        </View>
        <View style={styles.titles}>
          <Text style={[theme.font.small, { color: theme.color.textMuted }]}>Proposed reminder</Text>
          <Text style={[theme.font.heading, { color: theme.color.text }]} numberOfLines={2}>
            {tool.input.title}
          </Text>
          <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{dueLabel(tool.input.dueAt)}</Text>
        </View>
      </View>

      {done ? (
        <View style={styles.result}>
          <Ionicons
            name={tool.state === 'accepted' ? 'checkmark-circle' : 'close-circle'}
            size={16}
            color={tool.state === 'accepted' ? theme.color.success : theme.color.textFaint}
          />
          <Text style={[theme.font.small, { color: theme.color.textMuted }]}>
            {tool.state === 'accepted' ? 'Added to your reminders' : 'Dismissed'}
          </Text>
        </View>
      ) : (
        <View style={styles.actions}>
          <Button title="Dismiss" variant="secondary" compact onPress={onDecline} style={styles.flex} disabled={tool.state === 'saving'} />
          <Button title="Add reminder" icon="add" compact onPress={onAccept} loading={tool.state === 'saving'} style={styles.primary} />
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 14, gap: 12, marginTop: 8 },
  header: { flexDirection: 'row', gap: 12 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  titles: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  primary: { flex: 1.6 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
