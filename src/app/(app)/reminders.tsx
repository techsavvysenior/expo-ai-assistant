import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import type { Reminder } from '@/lib/data/types';
import { dueLabel } from '@/lib/format';
import { repository } from '@/lib/services';
import { useTheme } from '@/theme';

export default function Reminders() {
  const theme = useTheme();
  const [items, setItems] = useState<Reminder[] | null>(null);

  useFocusEffect(
    useCallback(() => {
      repository.listReminders().then(setItems).catch(() => setItems([]));
    }, []),
  );

  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(r) => r.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      ListEmptyComponent={
        items ? (
          <View style={styles.empty}>
            <Ionicons name="alarm-outline" size={40} color={theme.color.textFaint} />
            <Text style={[theme.font.heading, { color: theme.color.text }]}>No reminders yet</Text>
            <Text style={[theme.font.body, styles.center, { color: theme.color.textMuted }]}>
              Ask the assistant to remind you about something. It will propose one and you confirm it.
            </Text>
          </View>
        ) : undefined
      }
      renderItem={({ item }) => (
        <View style={[styles.row, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
          <View style={[styles.icon, { backgroundColor: theme.color.accentSoft }]}>
            <Ionicons name="alarm-outline" size={18} color={theme.color.accent} />
          </View>
          <View style={styles.text}>
            <Text style={[theme.font.heading, { color: theme.color.text }]}>{item.title}</Text>
            <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{dueLabel(item.dueAt)}</Text>
          </View>
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10 },
  center: { textAlign: 'center' },
  empty: { alignItems: 'center', gap: 8, paddingTop: 60, paddingHorizontal: 24 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
});
