/**
 * Database tests: Row Level Security, column grants and the quota function.
 *
 * Runs the real migration against PGlite (Postgres compiled to WebAssembly)
 * with a small Supabase stub, then acts as different users.
 *
 *   npm run test:db
 */
import { PGlite } from 'npm:@electric-sql/pglite@0.6';
import { deepStrictEqual as assertEquals, rejects as assertRejects } from 'node:assert/strict';

const ALICE = '11111111-1111-4111-8111-111111111111';
const BOB = '22222222-2222-4222-8222-222222222222';

const here = new URL('.', import.meta.url);
const read = (path: string) => Deno.readTextFileSync(new URL(path, here));

async function setup() {
  const db = new PGlite();
  await db.exec(read('./supabase_stub.sql'));
  for (const file of [...Deno.readDirSync(new URL('../migrations/', here))].map((f) => f.name).sort()) {
    await db.exec(read(`../migrations/${file}`));
  }
  await db.exec(`insert into auth.users (id, email) values ('${ALICE}', 'alice@test.dev'), ('${BOB}', 'bob@test.dev');`);
  return db;
}

/** Runs `fn` as a signed-in user, the way PostgREST does it. */
async function asUser<T>(db: PGlite, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
  }
}

async function asService<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  await db.exec('set role service_role;');
  try {
    return await fn();
  } finally {
    await db.exec('reset role;');
  }
}

async function seedThread(db: PGlite, userId: string, title: string) {
  const { rows } = await db.query<{ id: string }>(
    'insert into public.threads (user_id, title) values ($1, $2) returning id',
    [userId, title],
  );
  return rows[0]!.id;
}

Deno.test('users only see their own threads and messages', async () => {
  const db = await setup();
  const aliceThread = await seedThread(db, ALICE, 'Alice plans');
  await seedThread(db, BOB, 'Bob plans');
  await db.query(`insert into public.messages (thread_id, user_id, role, content) values ($1, $2, 'user', 'hi')`, [aliceThread, ALICE]);

  const threads = await asUser(db, BOB, () => db.query<{ title: string }>('select title from public.threads'));
  assertEquals(threads.rows.map((r) => r.title), ['Bob plans']);

  const messages = await asUser(db, BOB, () => db.query('select * from public.messages'));
  assertEquals(messages.rows.length, 0);
});

Deno.test('users cannot write chat messages directly', async () => {
  const db = await setup();
  const thread = await seedThread(db, ALICE, 'Mine');
  await assertRejects(() =>
    asUser(db, ALICE, () =>
      db.query(`insert into public.messages (thread_id, user_id, role, content) values ($1, $2, 'assistant', 'forged')`, [thread, ALICE]),
    ),
  );
});

Deno.test('users can rename their thread but not change its owner', async () => {
  const db = await setup();
  const thread = await seedThread(db, ALICE, 'Old');

  await asUser(db, ALICE, () => db.query(`update public.threads set title = 'New' where id = $1`, [thread]));
  const { rows } = await db.query<{ title: string }>('select title from public.threads where id = $1', [thread]);
  assertEquals(rows[0]!.title, 'New');

  await assertRejects(() => asUser(db, ALICE, () => db.query(`update public.threads set user_id = $1 where id = $2`, [BOB, thread])));
});

Deno.test("a user cannot rename someone else's thread", async () => {
  const db = await setup();
  const thread = await seedThread(db, ALICE, 'Private');
  const result = await asUser(db, BOB, () => db.query(`update public.threads set title = 'Hacked' where id = $1`, [thread]));
  assertEquals(result.affectedRows, 0);
});

Deno.test("reminders cannot be attached to another user's thread", async () => {
  const db = await setup();
  const aliceThread = await seedThread(db, ALICE, 'Alice');

  await asUser(db, ALICE, () => db.query(`insert into public.reminders (thread_id, title) values ($1, 'Mine')`, [aliceThread]));
  await assertRejects(() =>
    asUser(db, BOB, () => db.query(`insert into public.reminders (thread_id, title) values ($1, 'Sneaky')`, [aliceThread])),
  );
  await asUser(db, BOB, () => db.query(`insert into public.reminders (title) values ('Standalone')`));

  const bob = await asUser(db, BOB, () => db.query<{ title: string }>('select title from public.reminders'));
  assertEquals(bob.rows.map((r) => r.title), ['Standalone']);
});

Deno.test('quota stops at the daily limit and refunds work', async () => {
  const db = await setup();
  await db.exec(`update public.app_settings set value = '3' where key = 'daily_message_limit'`);

  const consume = () =>
    asService(db, () => db.query<{ n: number | null }>('select public.consume_quota($1) as n', [ALICE])).then((r) => r.rows[0]!.n);

  assertEquals([await consume(), await consume(), await consume(), await consume()], [1, 2, 3, null]);

  await asService(db, () => db.query('select public.refund_quota($1)', [ALICE]));
  assertEquals(await consume(), 3);

  const usage = await asUser(db, ALICE, () => db.query<{ used_today: number; daily_limit: number }>('select * from public.usage_today()'));
  assertEquals(usage.rows[0], { used_today: 3, daily_limit: 3 });
});

Deno.test('signed-in users cannot call the quota functions', async () => {
  const db = await setup();
  await assertRejects(() => asUser(db, ALICE, () => db.query('select public.consume_quota($1)', [ALICE])));
  await assertRejects(() => asUser(db, ALICE, () => db.query('select public.refund_quota($1)', [ALICE])));
});

Deno.test('assistant replies update the thread preview', async () => {
  const db = await setup();
  const thread = await seedThread(db, ALICE, 'Preview');
  await asService(db, () =>
    db.query(`insert into public.messages (thread_id, user_id, role, content) values ($1, $2, 'assistant', 'Here is your answer')`, [thread, ALICE]),
  );
  const { rows } = await db.query<{ preview: string }>('select preview from public.threads where id = $1', [thread]);
  assertEquals(rows[0]!.preview, 'Here is your answer');
});

Deno.test('retrying a send does not duplicate the user message', async () => {
  const db = await setup();
  const thread = await seedThread(db, ALICE, 'Retry');
  const insert = () =>
    asService(db, () =>
      db.query(
        `insert into public.messages (thread_id, user_id, role, content, client_message_id)
         values ($1, $2, 'user', 'hello', '33333333-3333-4333-8333-333333333333')
         on conflict (thread_id, client_message_id) do nothing`,
        [thread, ALICE],
      ),
    );
  await insert();
  await insert();
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.messages where thread_id = $1', [thread]);
  assertEquals(rows[0]!.n, 1);
});
