<p align="center">
  <img src="docs/media/banner.png" alt="Pocket Assistant, a streaming AI chat app for iOS, Android and web" width="100%">
</p>

<h1 align="center">Pocket Assistant</h1>
<p align="center"><b>AI chat for iOS, Android and web</b></p>

<p align="center">
  <a href="https://github.com/techsavvysenior/expo-ai-assistant/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/techsavvysenior/expo-ai-assistant/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Expo SDK 58" src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white">
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white">
  <img alt="Supabase" src="https://img.shields.io/badge/Supabase-Edge%20Functions%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

A production-style AI assistant built with **Expo (React Native)**, **Expo Router** and **Supabase**. Replies stream token by token from a **Supabase Edge Function** that keeps the model API key on the server, enforces a per-user daily quota, screens input, and only lets the model *propose* actions that the user confirms.

It runs in **demo mode with zero setup**, so you can try the whole UI in Expo Go or a browser in a minute, then switch to a real model by adding two keys.

> This is a public sample project by Adil Hussain, written to show how I structure AI features in mobile apps. It is not client work.

## See it in action

<table>
  <tr>
    <td width="40%" align="center"><img src="docs/media/demo.gif" alt="Tapping a suggested prompt: the reply streams in, the assistant proposes a reminder and the user adds it" width="300"></td>
    <td>

**Tap a suggestion and watch it work**

1. The reply streams in token by token, with a Stop button while it runs.
2. The model proposes a reminder instead of creating it.
3. Nothing is saved until the user taps **Add reminder**.

<sub>Recorded from the web build in demo mode, at real speed.</sub>

</td>
  </tr>
</table>

<p align="center">
  <img src="docs/media/screens.png" alt="Six screens: suggested prompts, streaming with Stop, a reminder to confirm, Markdown and code, an error with Retry, and the chat list with the daily quota" width="100%">
</p>

## What it shows

**Chat experience**
- Token-by-token streaming over Server-Sent Events, using `expo/fetch` (React Native's default `fetch` buffers the whole body, so it cannot stream).
- **Stop** button that cancels the request end to end: the app aborts, the Edge Function stops paying for tokens, and the partial reply is saved as *stopped*.
- **Retry** for failed or stopped replies. Retries are idempotent on the server (`clientMessageId` + a unique index), so a flaky network never duplicates a message.
- Safe streaming Markdown: headings, lists, quotes, inline code, links and fenced code blocks with a copy button. Half-finished syntax renders as plain text until it closes.
- Saved conversations, thread titles, previews, pull to refresh, long-press delete, deep-linkable URLs (`/chat/<id>`).
- Light and dark themes from one token set, haptics on native, Reduce Motion respected, screen-reader labels throughout.

**AI engineering**
- **Provider abstraction**: Anthropic Messages API or any OpenAI-compatible Chat Completions endpoint, chosen by an environment variable. Switching vendors needs no app release.
- **Tool calls with a human in the loop**: the model can propose a reminder (`create_reminder`). The app shows a card and nothing is written until the user taps *Add reminder*. Unknown tools and malformed tool input are dropped on the server.
- **Guardrails**: strict request validation, control-character stripping, length limits, prompt-injection phrasing detection (logged, and the system prompt is reinforced), and a system prompt that never claims an action happened.
- **Cost control**: a per-user daily quota counted with one atomic Postgres upsert, refunded automatically when the model fails before answering. Token usage is stored per reply.

**Backend and security**
- Row Level Security on every table. Users can read only their own rows.
- Chat messages can be written **only** by the Edge Function, so a modified app cannot forge assistant replies or skip the quota.
- Users can rename a thread but no other column (column-level grant).
- The model API key lives only in Edge Function secrets, never in the app bundle.

## Quality

| Check | What runs |
| --- | --- |
| `npm run typecheck` | TypeScript strict, `noUncheckedIndexedAccess` |
| `npm run lint` | ESLint with the Expo config and React Hooks rules |
| `npm test` | 39 Jest tests: SSE parser (every byte split, CRLF, multi-byte characters), chat state machine, Markdown parser, event validation, demo engine, protocol drift check |
| `npm run test:functions` | 27 Deno tests: chat handler (streaming order, quota, refunds, stop, tool filtering, injection), both providers against recorded stream shapes, guardrails, and **9 database tests that run the real migration on PGlite** to prove RLS, grants, the quota and idempotent retries |

All of it runs in GitHub Actions on every push (`.github/workflows/ci.yml`).

## Architecture

```mermaid
sequenceDiagram
  autonumber
  participant App as Expo app
  participant Fn as Edge Function (chat)
  participant DB as Postgres (RLS)
  participant LLM as Model provider

  App->>Fn: POST /functions/v1/chat (user JWT, message, clientMessageId)
  Fn->>Fn: validate and screen input
  Fn->>DB: consume_quota(user) atomic upsert
  Fn->>DB: find or create thread, insert user message (idempotent)
  Fn->>DB: load last 20 messages
  Fn->>LLM: stream request (system prompt, history, tools)
  loop every token
    LLM-->>Fn: text delta / tool input fragment
    Fn-->>App: SSE event delta / tool
  end
  Fn->>DB: insert assistant reply (done, stopped or failed) + token usage
  Fn-->>App: SSE event done
  App->>DB: user confirms tool -> insert reminder (RLS checks ownership)
```

More detail, including the event protocol and the reasons behind each decision, is in [docs/architecture.md](docs/architecture.md).

## Quick start (demo mode, no keys)

```bash
git clone https://github.com/techsavvysenior/expo-ai-assistant
cd expo-ai-assistant
npm install
npx expo start        # press i, a or w, or scan the QR code with Expo Go
```

In demo mode replies come from a local script, chats are stored on the device, and the daily allowance is 30 messages. Try *"Remind me to call the dentist tomorrow at 9am"*, *"Help me plan my week"*, or type `/error` to see failure and retry.

## Connect a real model

1. Create a Supabase project and link it: `npx supabase link --project-ref <ref>`
2. Apply the schema: `npx supabase db push`
3. Set the model secrets (see `supabase/functions/.env.example`):
   ```bash
   npx supabase secrets set AI_PROVIDER=anthropic ANTHROPIC_API_KEY=sk-... ANTHROPIC_MODEL=claude-haiku-5-5
   ```
4. Deploy the function: `npx supabase functions deploy chat`
5. Copy `.env.example` to `.env` and add your project URL and publishable key, then restart Expo.

Sign-in uses a 6-digit email code, so it works the same on iOS, Android and web without deep-link setup. Change the daily limit any time with `update app_settings set value = '100' where key = 'daily_message_limit';`.

## Project structure

```
src/
  app/                      Expo Router screens (chats, chat/[id], reminders, settings, sign-in)
  features/chat/            useChat hook, reducer state machine, bubbles, composer, tool card
  components/               Markdown renderer, buttons, usage meter, typing indicator
  lib/
    protocol.ts             Wire contract shared with the Edge Function
    sse.ts                  Incremental SSE parser shared with the Edge Function
    transport/              Supabase streaming transport and the demo transport
    data/                   Repository interface, Supabase and on-device implementations
supabase/
  migrations/               Schema, RLS policies, grants, quota functions
  functions/chat/           Edge Function entry and the testable handler
  functions/_shared/        Providers (Anthropic, OpenAI-compatible), guardrails, protocol
  tests/                    PGlite database tests
```

## Decisions and trade-offs

- **SSE over WebSockets.** One request per turn, works through every proxy and CDN, and the Edge Function stays stateless.
- **The server owns history.** The app sends only the new message; the function loads the last 20 turns. Clients cannot inject fake history, and payloads stay small on mobile networks.
- **Tools are proposals.** Letting a model write data directly is the fastest way to a bad day. The confirmation step costs one tap and keeps the user in control.
- **A small Markdown parser instead of a full library.** Streaming text changes on every token; a purpose-built parser keeps renders cheap and is safe on unfinished input.
- **Prompt-injection detection is a signal, not a wall.** The real protections are that the model cannot act on its own and cannot read anyone else's rows.

## Roadmap ideas

Image input, voice dictation, local notifications for reminders, conversation search with `pg_trgm`, and per-plan limits from a subscriptions table.

## License

MIT. See [LICENSE](LICENSE).
