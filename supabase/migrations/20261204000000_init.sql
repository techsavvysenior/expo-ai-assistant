-- Pocket Assistant schema
--
-- Security model
-- * Every table has Row Level Security on. Users can only ever read their own rows.
-- * Chat messages are written only by the `chat` Edge Function with the service role,
--   so a modified app cannot forge assistant replies or skip the quota.
-- * Users may rename their own threads, but no other column, through a column grant.
-- * The daily quota is counted with one atomic upsert, so parallel requests cannot
--   go over the limit.


-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key text primary key,
  value jsonb not null
);
alter table public.app_settings enable row level security;
insert into public.app_settings (key, value) values ('daily_message_limit', '50');

create or replace function public.daily_message_limit()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::int from public.app_settings where key = 'daily_message_limit'), 50);
$$;

-- ---------------------------------------------------------------------------
-- Threads
-- ---------------------------------------------------------------------------
create table public.threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index threads_user_updated_idx on public.threads (user_id, updated_at desc);

alter table public.threads enable row level security;

create policy "threads: owner can read" on public.threads
  for select to authenticated using (user_id = (select auth.uid()));
create policy "threads: owner can rename" on public.threads
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "threads: owner can delete" on public.threads
  for delete to authenticated using (user_id = (select auth.uid()));

-- Only the title is editable from the app.
revoke insert, update on public.threads from authenticated, anon;
grant update (title) on public.threads to authenticated;

-- ---------------------------------------------------------------------------
-- Messages
-- ---------------------------------------------------------------------------
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.threads (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 32000),
  status text not null default 'done' check (status in ('done', 'stopped', 'failed')),
  client_message_id uuid,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default clock_timestamp(),
  -- Makes "send" idempotent: a retried request reuses the same user message.
  unique (thread_id, client_message_id)
);
create index messages_thread_created_idx on public.messages (thread_id, created_at);

alter table public.messages enable row level security;

create policy "messages: owner can read" on public.messages
  for select to authenticated using (user_id = (select auth.uid()));

revoke insert, update, delete on public.messages from authenticated, anon;

-- Keep the thread list fresh without an extra query from the app.
create or replace function public.touch_thread()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.threads
     set updated_at = now(),
         preview = case when new.role = 'assistant' and new.status = 'done' and new.content <> '' then left(new.content, 160) else preview end
   where id = new.thread_id;
  return new;
end;
$$;

create trigger messages_touch_thread
  after insert on public.messages
  for each row execute function public.touch_thread();

-- ---------------------------------------------------------------------------
-- Reminders (written by the app after the user confirms a tool proposal)
-- ---------------------------------------------------------------------------
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  thread_id uuid references public.threads (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  due_at timestamptz,
  created_at timestamptz not null default now()
);
create index reminders_user_created_idx on public.reminders (user_id, created_at desc);

alter table public.reminders enable row level security;

create policy "reminders: owner can read" on public.reminders
  for select to authenticated using (user_id = (select auth.uid()));
create policy "reminders: owner can delete" on public.reminders
  for delete to authenticated using (user_id = (select auth.uid()));
create policy "reminders: owner can add to own threads" on public.reminders
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      thread_id is null
      or exists (select 1 from public.threads t where t.id = thread_id and t.user_id = (select auth.uid()))
    )
  );

-- ---------------------------------------------------------------------------
-- Daily quota
-- ---------------------------------------------------------------------------
create table public.usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day)
);
alter table public.usage_daily enable row level security;
-- No policies: users read their usage only through usage_today().

-- Counts one message. Returns the new count, or null when the limit is reached.
create or replace function public.consume_quota(p_user uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.usage_daily as u (user_id, day, count)
  values (p_user, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update
    set count = u.count + 1
    where u.count < public.daily_message_limit()
  returning u.count into v_count;
  return v_count;
end;
$$;

-- Gives a message back when the model failed before answering anything.
create or replace function public.refund_quota(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.usage_daily
     set count = greatest(count - 1, 0)
   where user_id = p_user and day = (now() at time zone 'utc')::date;
$$;

revoke execute on function public.consume_quota(uuid) from public, anon, authenticated;
revoke execute on function public.refund_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_quota(uuid) to service_role;
grant execute on function public.refund_quota(uuid) to service_role;

create or replace function public.usage_today()
returns table (used_today integer, daily_limit integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select count from public.usage_daily
                    where user_id = auth.uid() and day = (now() at time zone 'utc')::date), 0),
         public.daily_message_limit();
$$;

revoke execute on function public.usage_today() from public, anon;
grant execute on function public.usage_today() to authenticated;
