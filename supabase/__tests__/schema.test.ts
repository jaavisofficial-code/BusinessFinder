import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

// Runs supabase/schema.sql on an in-process Postgres with a minimal stand-in for Supabase's auth schema.
const SUPABASE_STUB = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
  grant usage on schema public, auth to anon, authenticated, service_role;
  -- Supabase grants everything in public to these roles by default; the schema must revoke what it doesn't want.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
`;
const U1 = '00000000-0000-0000-0000-000000000001';
const U2 = '00000000-0000-0000-0000-000000000002';

let db: PGlite;
type Row = { granted: number; used: number; usage_day: string; timezone: string; resets_at: Date };
const reserve = async (user: string, n: number, tz = 'Asia/Karachi', limit = 100) =>
  (await db.query<Row>('select granted, used, usage_day::text as usage_day, timezone, resets_at from public.reserve_results($1, $2, $3, $4)', [user, n, limit, tz])).rows[0];

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  const sql = readFileSync(path.resolve('supabase/schema.sql'), 'utf8');
  await db.exec(sql);
  await db.exec(sql); // must be safe to run twice
}, 60_000);

describe('schema.sql', () => {
  it('creates a profile from sign-up metadata, ignoring an invalid timezone', async () => {
    await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"full_name":"Ada","timezone":"Europe/London"}')`, [U1]);
    await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"name":"Bo","timezone":"Mars/Base"}')`, [U2]);
    const { rows } = await db.query<{ id: string; full_name: string; timezone: string | null }>('select id, full_name, timezone from public.profiles order by id');
    expect(rows).toEqual([
      { id: U1, full_name: 'Ada', timezone: 'Europe/London' },
      { id: U2, full_name: 'Bo', timezone: null },
    ]);
  });

  it('never blocks a sign-up, even if creating the profile fails', async () => {
    const U9 = '00000000-0000-0000-0000-000000000009';
    await db.exec("alter table public.profiles add constraint test_no_boom check (full_name is distinct from 'boom')");
    try {
      await db.query(`insert into auth.users (id, raw_user_meta_data) values ($1, '{"full_name":"boom"}')`, [U9]);
      expect((await db.query('select 1 from auth.users where id = $1', [U9])).rows).toHaveLength(1);
      expect((await db.query('select 1 from public.profiles where id = $1', [U9])).rows).toHaveLength(0);
    } finally {
      await db.exec('alter table public.profiles drop constraint test_no_boom');
    }
  });

  it('creates a public avatars bucket', async () => {
    const { rows } = await db.query<{ public: boolean; file_size_limit: number }>("select public, file_size_limit from storage.buckets where id = 'avatars'");
    expect(rows[0]).toMatchObject({ public: true });
    expect(Number(rows[0].file_size_limit)).toBe(2097152);
  });

  it('grants up to the daily limit and never more', async () => {
    expect(await reserve(U1, 60)).toMatchObject({ granted: 60, used: 60 });
    expect(await reserve(U1, 60)).toMatchObject({ granted: 40, used: 100 });
    expect(await reserve(U1, 10)).toMatchObject({ granted: 0, used: 100 });
    expect(await reserve(U1, 0)).toMatchObject({ granted: 0, used: 100 });
  });

  it('keeps the sign-up timezone and fills a missing one only once', async () => {
    expect((await reserve(U1, 0, 'America/New_York')).timezone).toBe('Europe/London');
    expect((await reserve(U2, 0, 'Asia/Karachi')).timezone).toBe('Asia/Karachi');
    expect((await reserve(U2, 0, 'America/New_York')).timezone).toBe('Asia/Karachi');
  });

  it('counts the day in the user timezone and resets at their local midnight', async () => {
    const r = await reserve(U2, 0);
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
    expect(r.usage_day).toBe(local);
    const resets = new Date(r.resets_at);
    expect(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(resets)).toBe('00:00');
    const hoursAway = (resets.getTime() - Date.now()) / 3_600_000;
    expect(hoursAway).toBeGreaterThan(0);
    expect(hoursAway).toBeLessThanOrEqual(24);
  });

  it('refunds undelivered results without going below zero', async () => {
    const r = await reserve(U2, 30);
    await db.query('select public.refund_results($1, $2, $3)', [U2, r.usage_day, 25]);
    expect(await reserve(U2, 0)).toMatchObject({ used: 5 });
    await db.query('select public.refund_results($1, $2, $3)', [U2, r.usage_day, 999]);
    expect(await reserve(U2, 0)).toMatchObject({ used: 0 });
  });

  it('a user without a profile row (created before the trigger) still works, in UTC if no timezone', async () => {
    const U3 = '00000000-0000-0000-0000-000000000003';
    await db.query('insert into auth.users (id) values ($1)', [U3]);
    await db.query('delete from public.profiles where id = $1', [U3]);
    expect(await reserve(U3, 5, 'Not/AZone')).toMatchObject({ granted: 5, timezone: 'UTC' });
  });

  it('visitors cannot call the allowance functions or write usage', async () => {
    const asRole = async (role: string, q: string) => {
      await db.exec(`set role ${role}`);
      try { await db.query(q); return 'ok'; } catch (e) { return (e as Error).message; } finally { await db.exec('reset role'); }
    };
    expect(await asRole('authenticated', `select * from public.reserve_results('${U1}', 1, 1000, 'UTC')`)).toMatch(/permission denied/);
    expect(await asRole('authenticated', `select public.refund_results('${U1}', current_date, 100)`)).toMatch(/permission denied/);
    expect(await asRole('anon', `select * from public.reserve_results('${U1}', 1, 1000, 'UTC')`)).toMatch(/permission denied/);
    expect(await asRole('authenticated', `update public.daily_usage set results = 0`)).toMatch(/permission denied/);
    expect(await asRole('authenticated', `update public.profiles set timezone = 'UTC'`)).toMatch(/permission denied/);
  });
});
