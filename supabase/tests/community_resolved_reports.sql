-- Isolated regression fixture, no live database.
create schema private;
create role anon;
create role authenticated;
create table public.community_messages(id bigint primary key,plan_ref text,body text,sender_name text,hidden_at timestamptz);
create table private.community_reports(id bigint primary key,message_id bigint,reason text,created_at timestamptz,resolved_at timestamptz);
create function private.is_admin() returns boolean language sql stable as $$select coalesce(current_setting('test.admin',true),'')='true'$$;
insert into public.community_messages values(1,'fixture','a message','A',null);
insert into private.community_reports values(1,1,'pending',now(),null),(2,1,'resolved',now(),now());
