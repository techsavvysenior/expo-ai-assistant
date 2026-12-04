import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme';

/** Shows today's message allowance. Turns amber at 80% and red when used up. */
export function UsageMeter({ used, limit }: { used: number; limit: number }) {
  const theme = useTheme();
  if (!limit) return null;
  const ratio = Math.min(1, used / limit);
  const color = ratio >= 1 ? theme.color.danger : ratio >= 0.8 ? theme.color.warning : theme.color.accent;

  return (
    <View
      style={styles.root}
      accessibilityRole="progressbar"
      accessibilityLabel="Messages used today"
      accessibilityValue={{ min: 0, max: limit, now: used }}
    >
      <View style={styles.labels}>
        <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{"Today's messages"}</Text>
        <Text style={[theme.font.small, { color: theme.color.text, fontWeight: '600' }]}>
          {used} / {limit}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.color.border }]}>
        <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 6 },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
