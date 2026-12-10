// Disposable PostgreSQL test; no external push dispatch.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.PGLITE_MODULE||"@electric-sql/pglite");
const db=new PGlite();
const a="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",b="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
try{
 await db.exec(`
 create role anon; create role authenticated; create schema private;
 create function private.current_user_id() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function private.is_team() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'')='yes'$$;
 create table public.admin_notifications(id bigint primary key,user_id uuid,kind text,read_at timestamptz);
 alter table public.admin_notifications enable row level security;
 grant usage on schema private to authenticated;
 grant select on public.admin_notifications to authenticated;
 create policy admin_notif_read on public.admin_notifications to authenticated using(user_id=private.current_user_id() and (kind='admin_security' or private.is_team()));
 create policy attendance_reminder_read on public.admin_notifications to authenticated using(user_id=private.current_user_id() and kind='attendance_reminder');
 create policy host_review_notification_read on public.admin_notifications to authenticated using(user_id=private.current_user_id() and kind in ('host_seat_review','host_seat_reminder','host_assigned','host_removed'));
 create table public.admin_push_subs(endpoint text primary key,user_id uuid);
 revoke all on public.admin_push_subs from public,anon,authenticated;
 create table private.host_seat_reminders(plan_ref text);
 insert into public.admin_notifications values(1,'${a}','seat_requested',null),(2,'${a}','team_seat_review',null),(3,'${b}','seat_requested',null),(4,'${a}','host_seat_reminder',null),(5,'${a}','admin_security',null),(6,'${a}','host_app_approved',null),(7,'${a}','attendance_reminder',null);
 insert into public.admin_push_subs values('https://push.example.test/a','${a}'),('https://push.example.test/b','${b}');
 `);
 await db.exec(await readFile(new URL("../../../supabase/migrations/20261210210000_member_notification_access.sql",import.meta.url),"utf8"));
 await db.exec(`set test.uid='${a}'; set role authenticated;`);
 const visible=async()=> (await db.query("select id::int from public.admin_notifications order by id")).rows.map(r=>r.id);
 assert.deepEqual(await visible(),[1,4,5,6,7]);
 await db.query("select public.admin_notifications_mark_read(null)");
 assert.deepEqual((await db.query("select id::int from admin_notifications where read_at is not null order by id")).rows.map(r=>r.id),[1,4,5,6,7]);
 assert.equal((await db.query("select public.my_push_sub_registered('https://push.example.test/a') as own,public.my_push_sub_registered('https://push.example.test/b') as other")).rows[0].own,true);
 assert.equal((await db.query("select public.my_push_sub_registered('https://push.example.test/b') as registered")).rows[0].registered,false);
 await db.exec("set test.mfa='yes'");assert.deepEqual(await visible(),[1,2,4,5,6,7]);
 assert.equal((await db.query("select read_at is null as hidden_notice_untouched from public.admin_notifications where id=2")).rows[0].hidden_notice_untouched,true);
 await db.exec("reset role; set role anon");
 await assert.rejects(db.query("select public.my_push_sub_registered('https://push.example.test/a')"),{code:"42501"});
 console.log("PASS: own booking/host alerts visible; other members and admin-only MFA notices isolated; mark read and device ownership scoped");
}finally{await db.close();}
