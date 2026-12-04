import { readFileSync } from 'fs';
import { join } from 'path';

/**
 * The app and the Edge Function each keep a copy of the wire protocol and the SSE parser,
 * because Supabase deploys only the `supabase/functions` folder. This test
 * fails CI if someone edits one copy and forgets the other.
 */
const root = join(__dirname, '..', '..');

it.each(['protocol.ts', 'sse.ts'])('app and Edge Function share the same %s', (file) => {
  const app = readFileSync(join(root, 'src/lib', file), 'utf8');
  const server = readFileSync(join(root, 'supabase/functions/_shared', file), 'utf8');
  expect(server).toBe(app);
});
