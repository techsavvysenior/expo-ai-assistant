import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { LIMITS } from '@/lib/protocol';
import { useTheme } from '@/theme';

interface Props {
  busy: boolean;
  disabled?: boolean;
  disabledReason?: string;
  onSend: (text: string) => void;
  onStop: () => void;
}

/** Message input. The send button turns into Stop while a reply streams. */
export function Composer({ busy, disabled, disabledReason, onSend, onStop }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const remaining = LIMITS.maxMessageChars - text.length;
  const canSend = !busy && !disabled && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText('');
  };

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 10), backgroundColor: theme.color.background }]}>
      {disabled && disabledReason ? (
        <Text style={[theme.font.small, styles.notice, { color: theme.color.textMuted }]}>{disabledReason}</Text>
      ) : null}
      <View style={[styles.field, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={disabled ? 'Messaging is paused' : 'Message'}
          placeholderTextColor={theme.color.textFaint}
          multiline
          // One visible row on web; native inputs grow with their content.
          {...(Platform.OS === 'web' ? { numberOfLines: 1 } : null)}
          maxLength={LIMITS.maxMessageChars}
          editable={!disabled}
          style={[theme.font.body, styles.input, { color: theme.color.text }]}
          accessibilityLabel="Message"
          onKeyPress={(e) => {
            // Enter sends on web and hardware keyboards; Shift+Enter adds a line.
            const native = e.nativeEvent as unknown as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && native.key === 'Enter' && !native.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
        />
        {busy ? (
          <Pressable onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop generating" style={[styles.send, { backgroundColor: theme.color.text }]}>
            <View style={[styles.stopSquare, { backgroundColor: theme.color.background }]} />
          </Pressable>
        ) : (
          <Pressable
            onPress={submit}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send message"
            accessibilityState={{ disabled: !canSend }}
            style={({ pressed }) => [
              styles.send,
              { backgroundColor: canSend ? (pressed ? theme.color.accentPressed : theme.color.accent) : theme.color.border },
            ]}
          >
            <Ionicons name="arrow-up" size={18} color={canSend ? theme.color.onAccent : theme.color.textFaint} />
          </Pressable>
        )}
      </View>
      {remaining < 300 ? (
        <Text style={[theme.font.small, styles.counter, { color: remaining < 50 ? theme.color.danger : theme.color.textFaint }]}>
          {remaining} characters left
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 12, paddingTop: 8 },
  notice: { textAlign: 'center', marginBottom: 8 },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: { flex: 1, maxHeight: 140, paddingTop: Platform.OS === 'ios' ? 8 : 6, paddingBottom: 8, outlineStyle: 'none' } as object,
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  stopSquare: { width: 12, height: 12, borderRadius: 2 },
  counter: { textAlign: 'right', marginTop: 4, marginRight: 8 },
});
