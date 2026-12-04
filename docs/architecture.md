# Architecture

## Layers

```mermaid
flowchart LR
  subgraph App[Expo app]
    UI[Screens and components] --> Hook[useChat]
    Hook --> Reducer[chatReducer state machine]
    Hook --> Transport{{ChatTransport}}
    UI --> Repo{{ChatRepository}}
  end
  Transport -->|demo| DemoT[demoTransport]
  Transport -->|real| SupaT[supabaseTransport, expo/fetch + SSE]
  Repo -->|demo| DemoR[device storage]
  Repo -->|real| SupaR[Postgres via RLS]
  SupaT --> Fn[Edge Function chat]
  Fn --> Handler[handleChat, pure and tested]
  Handler --> Provider{{ChatProvider}}
  Provider --> Anthropic
  Provider --> OpenAI[OpenAI-compatible]
  Handler --> DB[(Postgres)]
```

Screens only depend on two interfaces, `ChatTransport` (stream one turn) and `ChatRepository` (everything else). `src/lib/services.ts` picks the demo or Supabase implementation once, based on whether the Supabase keys are set.

## Wire protocol

`POST /functions/v1/chat` with `{ threadId: uuid | null, message: string, clientMessageId: uuid }`.

Errors that happen before streaming starts are plain JSON with an HTTP status:

| Status | code | Meaning |
| --- | --- | --- |
| 400 | `bad_request` | Body failed validation |
| 401 | `unauthorized` | Missing or expired session |
| 404 | `bad_request` | Thread is not the caller's |
| 429 | `quota_exceeded` | Daily allowance used up |

Otherwise the response is `text/event-stream` with these events, in this order:

| Event | Payload | When |
| --- | --- | --- |
| `thread` | `{ threadId, title }` | Only when a new thread was created |
| `usage` | `{ usedToday, dailyLimit }` | Once, before the reply |
| `delta` | `{ text }` | Every text chunk |
| `tool` | `{ tool: { id, name, input } }` | The model proposed a validated action |
| `done` | `{ messageId }` | Reply stored |
| `error` | `{ code, message }` | Failure after streaming started |

The app ignores event types it does not know, so the server can add events without breaking older builds. `src/lib/protocol.ts` and `supabase/functions/_shared/protocol.ts` must be identical; a Jest test enforces it.

## Message lifecycle

```mermaid
stateDiagram-v2
  [*] --> sending: send()
  sending --> streaming: first delta
  sending --> failed: error
  streaming --> done: done
  streaming --> failed: error
  streaming --> stopped: stop()
  sending --> stopped: stop()
  failed --> sending: retry() if retryable
  stopped --> sending: retry()
  done --> [*]
```

Late events for a message that already left `sending`/`streaming` are ignored by the reducer, which removes a whole class of race conditions around Stop.

## Data model

| Table | Written by | Read by |
| --- | --- | --- |
| `threads` | Edge Function (create), user (rename `title` only, delete) | owner |
| `messages` | Edge Function only | owner |
| `reminders` | user, only for own threads | owner |
| `usage_daily` | `consume_quota` / `refund_quota` (service role only) | owner via `usage_today()` |
| `app_settings` | admins | functions |

`consume_quota` is a single `insert ... on conflict do update ... where count < limit returning count`, so two parallel requests cannot both take the last message of the day.

## Failure handling

| Situation | What happens |
| --- | --- |
| Network drops mid-reply | App shows a retryable error. Server saves what it had as `failed`. |
| Model overloaded / rate limited | `ProviderError(retryable)`. If nothing was streamed yet the quota is refunded. |
| User presses Stop | App aborts the fetch, the function's request signal fires, the upstream model call is cancelled, partial text is saved as `stopped`. |
| Same message sent twice | Unique `(thread_id, client_message_id)` keeps one copy. |
| Model invents a tool or bad input | Dropped and logged; the app never sees it. |
