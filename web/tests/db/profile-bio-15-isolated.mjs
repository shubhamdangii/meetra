// Run with PGLITE_MODULE pointing at an installed @electric-sql/pglite module.
// Only an in-memory PostgreSQL database is used; no Supabase connection.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const id = '10000000-0000-4000-8000-000000000001';
try {
  await db.exec(`
    create schema private;
    create table public.users (id uuid primary key, avatar_url text, bio text, display_name text,
      city_slug text, occupation text, three_words text[], prompt_a text, profile_score int default 0,
      profile_completed_at timestamptz);
    create table public.user_private (user_id uuid primary key, accepted_rules_at timestamptz,
      email_verified_at timestamptz, full_name text, date_of_birth date, gender text);
    insert into public.users values ('${id}', 'photo', '123456789012345', 'Asha',
      'jaipur','Designer',array['A','B','C'],'Answer',75,null);
    insert into public.user_private values ('${id}',now(),now(),'Asha','1990-01-01','woman');
  `);
  const migration = await readFile(new URL('../../../supabase/migrations/20261208210000_profile_bio_15.sql', import.meta.url),'utf8');
  await db.exec(migration);
  async function profile() {
    return (await db.query('select profile_score, profile_completed_at from public.users where id=$1',[id])).rows[0];
  }
  assert.equal((await profile()).profile_score,100,'migration backfills existing 15-char bio');
  assert.ok((await profile()).profile_completed_at);
  for (const [bio, points] of [[null,75],['',75],['12345678901234',75],['123456789012345',100],['1234567890123456',100],['   12345678901234   ',75],['\t12345678901234\u00a0',75],['😀'.repeat(14),75],['😀'.repeat(15),100],['x'.repeat(80),100]]) {
    await db.query('update public.users set bio=$1 where id=$2',[bio,id]);
    await db.query('select private.refresh_profile_status($1)',[id]);
    const row=await profile();
    assert.equal(row.profile_score,points,JSON.stringify(bio));
    assert.equal(Boolean(row.profile_completed_at),points===100);
  }
  await db.query('update public.user_private set email_verified_at=null where user_id=$1',[id]);
  await db.query('select private.refresh_profile_status($1)',[id]);
  assert.equal((await profile()).profile_score,85,'other score weights untouched');
  console.log('PASS profile SQL: existing backfill, 10 boundary cases and unchanged verification points');
} finally { await db.close(); }
