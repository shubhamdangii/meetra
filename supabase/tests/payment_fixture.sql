-- Synthetic local PostgreSQL fixture. No network extension or real credentials.
create role anon; create role authenticated; create role service_role;
create schema private; create schema net;
create table public.users(id uuid primary key,auth_id uuid,is_banned boolean default false);
create table public.cities(slug text primary key,is_live boolean default true);
create table public.custom_plans(id bigserial primary key,plan_ref text unique default ('xtest-'||gen_random_uuid()),starts_on date,city_slug text,title text,category text,time_label text,end_label text,area text,price int,price_type text,seats int,status text,starts_at timestamptz,ends_at timestamptz,booking_closes_at timestamptz,audience text,deleted_at timestamptz,is_active boolean default true);
create table public.plan_requests(id bigserial primary key,plan_ref text,user_id uuid,party_size smallint,icebreaker text,status text default 'pending',paid_at timestamptz,paid_amount int,refund_status text,unique(user_id,plan_ref));
create table public.payments(id bigserial primary key,user_id uuid,plan_ref text,request_id bigint,party_size smallint,icebreaker text,amount int,currency text default 'INR',rzp_order_id text unique,rzp_payment_id text unique,status text default 'created',paid_at timestamptz,method text,rzp_email text,rzp_contact text,error_reason text);
create table public.refunds(id bigserial primary key,payment_id bigint,amount int,reason text,source text,status text,decided_at timestamptz,sent_at timestamptz);
create table private.app_settings(key text primary key,value text);
create table net.recorded_calls(url text,body jsonb);
create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int) returns bigint language sql as $$ insert into net.recorded_calls values(url,body); select 1::bigint; $$;
create function private.refundable(p_payment bigint) returns integer language sql as $$ select p.amount-coalesce((select sum(r.amount) from public.refunds r where r.payment_id=p.id and r.status in ('processing','processed','pending_approval')),0)::int from public.payments p where p.id=p_payment; $$;
create function private.plan_request_open() returns trigger language plpgsql as $$ declare c public.custom_plans%rowtype; begin select * into c from public.custom_plans where plan_ref=new.plan_ref; if now() >= c.booking_closes_at then raise exception 'Closed'; end if; return new; end $$;
create function private.plan_price(p_ref text) returns boolean language sql as $$ select now() < c.booking_closes_at from public.custom_plans c where plan_ref=p_ref; $$;
insert into public.users values ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222',false);
insert into public.cities values('test-city',true);
insert into private.app_settings values('pay_refund_url','https://never-called.invalid'),('admin_push_secret','synthetic');

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
