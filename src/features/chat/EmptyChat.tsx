import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '@/theme';

const SUGGESTIONS: { icon: keyof typeof Ionicons.glyphMap; label: string; prompt: string }[] = [
  { icon: 'alarm-outline', label: 'Set a reminder', prompt: 'Remind me to call the dentist tomorrow at 9am' },
  { icon: 'calendar-outline', label: 'Plan my week', prompt: 'Help me plan my week' },
  { icon: 'code-slash-outline', label: 'Explain some code', prompt: 'Show me some TypeScript code for cancelling a request' },
];

export function EmptyChat({ onPick }: { onPick: (prompt: string) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.root}>
      <Animated.View entering={FadeInUp.duration(300)} style={[styles.badge, { backgroundColor: theme.color.accentSoft }]}>
        <Ionicons name="sparkles" size={26} color={theme.color.accent} />
      </Animated.View>
      <Text style={[theme.font.title, styles.title, { color: theme.color.text }]}>How can I help?</Text>
      <Text style={[theme.font.body, styles.subtitle, { color: theme.color.textMuted }]}>
        Ask anything. When I suggest an action, like a reminder, you confirm it first.
      </Text>
      <View style={styles.list}>
        {SUGGESTIONS.map((s, i) => (
          <Animated.View key={s.label} entering={FadeInUp.delay(80 * (i + 1)).duration(260)}>
            <Pressable
              onPress={() => onPick(s.prompt)}
              accessibilityRole="button"
              accessibilityHint={`Sends: ${s.prompt}`}
              style={({ pressed }) => [
                styles.suggestion,
                { backgroundColor: pressed ? theme.color.accentSoft : theme.color.surface, borderColor: theme.color.border },
              ]}
            >
              <Ionicons name={s.icon} size={18} color={theme.color.accent} />
              <View style={styles.suggestionText}>
                <Text style={[theme.font.heading, { color: theme.color.text, fontSize: 15 }]}>{s.label}</Text>
                <Text style={[theme.font.small, { color: theme.color.textMuted }]} numberOfLines={1}>
                  {s.prompt}
                </Text>
              </View>
              <Ionicons name="arrow-forward" size={16} color={theme.color.textFaint} />
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', paddingHorizontal: 24, paddingBottom: 40 },
  badge: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  title: { textAlign: 'center', marginTop: 18 },
  subtitle: { textAlign: 'center', marginTop: 8, marginBottom: 24 },
  list: { gap: 10 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  suggestionText: { flex: 1, gap: 2 },
});
