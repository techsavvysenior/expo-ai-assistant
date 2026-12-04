import { memo, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';

import { parseMarkdown, type Block, type Inline } from '@/lib/markdown';
import { useTheme, type Theme } from '@/theme';

interface Props {
  text: string;
  color: string;
  /** Shows a blinking caret after the last block while a reply streams. */
  streaming?: boolean;
}

export const Markdown = memo(function Markdown({ text, color, streaming }: Props) {
  const theme = useTheme();
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  const base: TextStyle = { ...theme.font.body, color };

  return (
    <View style={styles.root}>
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} base={base} theme={theme} caret={streaming && i === blocks.length - 1} />
      ))}
    </View>
  );
});

function BlockView({ block, base, theme, caret }: { block: Block; base: TextStyle; theme: Theme; caret?: boolean }) {
  const caretNode = caret ? <Text style={{ color: theme.color.accent }}> ▍</Text> : null;

  switch (block.type) {
    case 'heading':
      return (
        <Text style={[base, { fontSize: block.level === 1 ? 21 : block.level === 2 ? 19 : 17, fontWeight: '700', lineHeight: 26 }]} accessibilityRole="header">
          <Inlines nodes={block.children} base={base} theme={theme} />
          {caretNode}
        </Text>
      );
    case 'paragraph':
      return (
        <Text style={base} selectable>
          <Inlines nodes={block.children} base={base} theme={theme} />
          {caretNode}
        </Text>
      );
    case 'quote':
      return (
        <View style={[styles.quote, { borderLeftColor: theme.color.accent }]}>
          <Text style={[base, { color: theme.color.textMuted }]}>
            <Inlines nodes={block.children} base={base} theme={theme} />
            {caretNode}
          </Text>
        </View>
      );
    case 'list':
      return (
        <View style={styles.list}>
          {block.items.map((item, i) => (
            <View key={i} style={styles.listItem}>
              <Text style={[base, styles.bullet, { color: theme.color.textMuted }]}>{block.ordered ? `${i + 1}.` : '•'}</Text>
              <Text style={[base, styles.listText]} selectable>
                <Inlines nodes={item} base={base} theme={theme} />
                {caret && i === block.items.length - 1 ? caretNode : null}
              </Text>
            </View>
          ))}
        </View>
      );
    case 'code':
      return <CodeBlock lang={block.lang} code={block.text} theme={theme} />;
  }
}

function Inlines({ nodes, base, theme }: { nodes: Inline[]; base: TextStyle; theme: Theme }) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case 'text':
            return node.text;
          case 'bold':
            return (
              <Text key={i} style={{ fontWeight: '700' }}>
                <Inlines nodes={node.children} base={base} theme={theme} />
              </Text>
            );
          case 'italic':
            return (
              <Text key={i} style={{ fontStyle: 'italic' }}>
                <Inlines nodes={node.children} base={base} theme={theme} />
              </Text>
            );
          case 'code':
            return (
              <Text key={i} style={[theme.font.mono, { backgroundColor: theme.color.codeBackground, color: base.color }]}>
                {` ${node.text} `}
              </Text>
            );
          case 'link':
            return (
              <Text
                key={i}
                style={{ color: theme.color.accent, textDecorationLine: 'underline' }}
                accessibilityRole="link"
                onPress={() => void Linking.openURL(node.href)}
              >
                {node.text}
              </Text>
            );
        }
      })}
    </>
  );
}

function CodeBlock({ lang, code, theme }: { lang: string; code: string; theme: Theme }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <View style={[styles.code, { backgroundColor: theme.color.codeBackground, borderColor: theme.color.border }]}>
      <View style={[styles.codeHeader, { borderBottomColor: theme.color.border }]}>
        <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{lang || 'code'}</Text>
        <Pressable onPress={copy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Copy code" style={styles.copy}>
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={theme.color.textMuted} />
          <Text style={[theme.font.small, { color: theme.color.textMuted }]}>{copied ? 'Copied' : 'Copy'}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.codeBody}>
        <Text selectable style={[theme.font.mono, { color: theme.color.text }]}>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  quote: { borderLeftWidth: 3, paddingLeft: 12 },
  list: { gap: 6 },
  listItem: { flexDirection: 'row', gap: 8 },
  bullet: { minWidth: 18 },
  listText: { flex: 1 },
  code: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  codeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 7, borderBottomWidth: StyleSheet.hairlineWidth },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  codeBody: { padding: 12 },
});
