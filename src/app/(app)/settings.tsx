import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';

import { Button } from '@/components/Button';
import { UsageMeter } from '@/components/UsageMeter';
import { config, isDemo } from '@/lib/config';
import { repository } from '@/lib/services';
import { useSession } from '@/providers/SessionProvider';
import { useTheme, type Theme } from '@/theme';

function Row({ theme, icon, label, value }: { theme: Theme; icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={theme.color.textMuted} />
      <Text style={[theme.font.body, styles.flex, { color: theme.color.text }]}>{label}</Text>
      <Text style={[theme.font.small, { color: theme.color.textMuted }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export default function Settings() {
  const theme = useTheme();
  const { email, signOut } = useSession();
  const [usage, setUsage] = useState<{ usedToday: number; dailyLimit: number } | null>(null);

  useEffect(() => {
    repository.usage().then(setUsage).catch(() => undefined);
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.root}>
      <View style={[styles.card, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
        <Row theme={theme} icon="person-circle-outline" label="Account" value={email ?? ''} />
        <View style={[styles.sep, { backgroundColor: theme.color.border }]} />
        <Row theme={theme} icon="server-outline" label="Backend" value={isDemo ? 'Demo (on device)' : new URL(config.supabaseUrl).host} />
        <View style={[styles.sep, { backgroundColor: theme.color.border }]} />
        <Row theme={theme} icon="information-circle-outline" label="Version" value={Constants.expoConfig?.version ?? '1.0.0'} />
      </View>

      {usage ? (
        <View style={[styles.card, styles.pad, { backgroundColor: theme.color.surface, borderColor: theme.color.border }]}>
          <UsageMeter used={usage.usedToday} limit={usage.dailyLimit} />
          <Text style={[theme.font.small, { color: theme.color.textMuted }]}>
            The allowance is enforced on the server, so it cannot be bypassed by editing the app.
          </Text>
        </View>
      ) : null}

      {!isDemo ? <Button title="Sign out" variant="danger" icon="log-out-outline" onPress={signOut} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, gap: 16 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  pad: { padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 52 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 46 },
  flex: { flex: 1 },
});
