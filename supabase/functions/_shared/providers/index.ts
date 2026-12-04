import { anthropicProvider } from './anthropic.ts';
import { openAiCompatibleProvider } from './openai.ts';
import type { ChatProvider } from './types.ts';

/**
 * Picks the model provider from environment variables, so switching vendors
 * is a `supabase secrets set` away and needs no app release.
 *
 *   AI_PROVIDER=anthropic   ANTHROPIC_API_KEY=...  ANTHROPIC_MODEL=claude-haiku-5-5
 *   AI_PROVIDER=openai      OPENAI_API_KEY=...     OPENAI_MODEL=...  OPENAI_BASE_URL=(optional)
 */
export function providerFromEnv(env: { get(key: string): string | undefined } = Deno.env): ChatProvider {
  const which = (env.get('AI_PROVIDER') ?? 'anthropic').toLowerCase();

  if (which === 'openai') {
    const apiKey = env.get('OPENAI_API_KEY');
    const model = env.get('OPENAI_MODEL');
    if (!apiKey || !model) throw new Error('OPENAI_API_KEY and OPENAI_MODEL must be set');
    return openAiCompatibleProvider({
      apiKey,
      model,
      baseUrl: env.get('OPENAI_BASE_URL') ?? undefined,
    });
  }

  const apiKey = env.get('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set');
  return anthropicProvider({ apiKey, model: env.get('ANTHROPIC_MODEL') ?? 'claude-haiku-5-5' });
}

export * from './types.ts';
