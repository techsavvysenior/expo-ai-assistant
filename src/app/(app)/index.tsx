import { useCallback, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { Link, Stack, useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';

import { UsageMeter } from '@/components/UsageMeter';
import { isDemo } from '@/lib/config';
import type { ThreadSummary } from '@/lib/data/types';
import { relativeTime } from '@/lib/format';
import { repository } from '@/lib/services';
import { useTheme } from '@/theme';

export default function Chats() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [usage, setUsage] = useState<{ usedToday: number; dailyLimit: number } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, quota] = await Promise.all([repository.listThreads(), repository.usage()]);
      setThreads(list);
      setUsage(quota);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
      setThreads((t) => t ?? []);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const confirmDelete = (thread: ThreadSummary) => {
    const remove = async () => {
      setThreads((list) => list?.filter((t) => t.id !== thread.id) ?? null);
      await repository.deleteThread(thread.id).catch(load);
    };
    if (Platform.OS === 'web') {
      if (globalThis.confirm?.(`Delete "${thread.title}"?`)) void remove();
      return;
    }
    Alert.alert('Delete conversation?', `"${thread.title}" will be removed from all your devices.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void remove() },
    ]);
  };

  return (
    <View style={styles.root}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              <Link href="/reminders" asChild>
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="Reminders">
                  <Ionicons name="alarm-outline" size={23} color={theme.color.accent} />
                </Pressable>
              </Link>
              <Link href="/settings" asChild>
                <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="Settings">
                  <Ionicons name="settings-outline" size={22} color={theme.color.accent} />
                </Pressable>
              </Link>
            </View>
          ),
        }}
      />

      <FlatList
        data={threads ?? []}
        keyExtractor={(t) => t.id}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 96 }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={theme.color.accent}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            {isDemo ? (
              <View style={[styles.demo, { backgroundColor: theme.color.accentSoft }]}>
                <Ionicons name="flask-outline" size={16} color={theme.color.accent} />
                <Text style={[theme.font.small, styles.flex, { color: theme.color.text }]}>
                  Demo mode. Replies are scripted and chats stay on this device.
                </Text>
              </View>
            ) : null}
            {usage ? (
              <View style={[styles.card, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
                <UsageMeter used={usage.usedToday} limit={usage.dailyLimit} />
              </View>
            ) : null}
            {error ? <Text style={[theme.font.small, { color: theme.color.danger }]}>{error}</Text> : null}
          </View>
        }
        ListEmptyComponent={
          threads ? (
            <View style={styles.empty}>
              <Ionicons name="chatbubbles-outline" size={40} color={theme.color.textFaint} />
              <Text style={[theme.font.heading, { color: theme.color.text }]}>No conversations yet</Text>
              <Text style={[theme.font.body, styles.center, { color: theme.color.textMuted }]}>
                Start one below. Your chats are saved and you can pick them up any time.
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Animated.View entering={FadeIn} layout={LinearTransition}>
            <Pressable
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
              onLongPress={() => confirmDelete(item)}
              accessibilityRole="button"
              accessibilityHint="Opens the conversation. Long press to delete."
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.color.accentSoft : theme.color.surface, borderColor: theme.color.border },
              ]}
            >
              <View style={styles.rowTop}>
                <Text style={[theme.font.heading, styles.flex, { color: theme.color.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[theme.font.small, { color: theme.color.textFaint }]}>{relativeTime(item.updatedAt)}</Text>
              </View>
              {item.preview ? (
                <Text style={[theme.font.small, { color: theme.color.textMuted }]} numberOfLines={2}>
                  {item.preview.replace(/[#*`>_]/g, '')}
                </Text>
              ) : null}
            </Pressable>
          </Animated.View>
        )}
      />

      <Pressable
        onPress={() => router.push({ pathname: '/chat/[id]', params: { id: 'new' } })}
        accessibilityRole="button"
        accessibilityLabel="New chat"
        style={({ pressed }) => [
          styles.fab,
          { bottom: insets.bottom + 20, backgroundColor: pressed ? theme.color.accentPressed : theme.color.accent, shadowColor: theme.color.accent },
        ]}
      >
        <Ionicons name="create-outline" size={20} color={theme.color.onAccent} />
        <Text style={[styles.fabLabel, { color: theme.color.onAccent }]}>New chat</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  headerActions: { flexDirection: 'row', gap: 20, alignItems: 'center' },
  list: { paddingHorizontal: 16, gap: 10 },
  header: { gap: 10, marginBottom: 6, marginTop: 4 },
  demo: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  row: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  empty: { alignItems: 'center', gap: 8, paddingTop: 60, paddingHorizontal: 24 },
  fab: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    height: 52,
    borderRadius: 26,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  fabLabel: { fontSize: 16, fontWeight: '600' },
});
