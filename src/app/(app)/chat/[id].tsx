import { useCallback, useMemo } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';

import { Composer } from '@/features/chat/Composer';
import { EmptyChat } from '@/features/chat/EmptyChat';
import { MessageBubble } from '@/features/chat/MessageBubble';
import { useChat } from '@/features/chat/useChat';
import { useTheme } from '@/theme';

export default function ChatScreen() {
  const theme = useTheme();
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { id } = useLocalSearchParams<{ id: string }>();
  const threadId = id && id !== 'new' ? id : null;

  // When the server creates a thread, put its id in the URL so a refresh or
  // deep link reopens the same conversation.
  const onThreadCreated = useCallback((newId: string) => router.setParams({ id: newId }), [router]);
  const { state, loading, loadError, send, stop, retry, resolveTool } = useChat(threadId, onThreadCreated);

  // Inverted list: newest message at the bottom without manual scrolling.
  const data = useMemo(() => [...state.messages].reverse(), [state.messages]);
  const quotaReached = !!state.usage && state.usage.usedToday >= state.usage.dailyLimit;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? headerHeight : 0}
    >
      <Stack.Screen options={{ title: state.title ?? (threadId ? '' : 'New chat') }} />

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.color.accent} />
        </View>
      ) : loadError ? (
        <View style={styles.center}>
          <Text style={[theme.font.body, { color: theme.color.danger }]}>{loadError}</Text>
        </View>
      ) : state.messages.length === 0 ? (
        <EmptyChat onPick={send} />
      ) : (
        <FlatList
          data={data}
          inverted
          keyExtractor={(m) => m.id}
          contentContainerStyle={styles.list}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <MessageBubble message={item} onRetry={retry} onTool={resolveTool} />}
        />
      )}

      <Composer
        busy={!!state.activeId}
        disabled={quotaReached}
        disabledReason="You've reached today's message limit. It resets at midnight."
        onSend={send}
        onStop={stop}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  list: { paddingHorizontal: 16, paddingVertical: 16, gap: 18 },
});
