/**
 * Runtime configuration.
 *
 * With no Supabase keys the app runs in demo mode: replies stream from a
 * local scripted model and threads are stored on the device. Anyone can
 * clone the repo and try the full UI in Expo Go in under a minute. Add the
 * two keys from `.env.example` to switch to the real backend.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

export const config = {
  mode: url && publishableKey ? ('supabase' as const) : ('demo' as const),
  supabaseUrl: url ?? '',
  supabasePublishableKey: publishableKey ?? '',
  /** Daily message allowance shown in demo mode. The server enforces the real one. */
  demoDailyLimit: 30,
};

export const isDemo = config.mode === 'demo';
