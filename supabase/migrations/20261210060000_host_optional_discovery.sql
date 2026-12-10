-- Public discovery and free seat requests do not require a host yet.
-- Final seat approval and new checkout retain the strict event_ready gate.
create function private.event_listable(p public.custom_plans) returns boolean
language sql stable set search_path='' as $$
 select coalesce(p.status='approved' and p.is_active and p.deleted_at is null
 and not private.event_test_title(p.title),false)
$$;
revoke all on function private.event_listable(public.custom_plans) from public,anon,authenticated;

create or replace function private.require_verified_request() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if tg_op='UPDATE' and not (old.status='cancelled' and new.status in ('pending','waitlisted')) then return new; end if;
 select * into c from public.custom_plans where plan_ref=new.plan_ref for share;
 if not found or not private.event_listable(c) then
  raise exception 'This meetup is not accepting public requests.' using errcode='check_violation';
 end if;
 return new;
end $$;

create or replace function private.require_verified_publication() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.custom_plans;
begin
 if new.status<>'approved' or not new.is_active or new.deleted_at is not null then return new; end if;
 if tg_op='UPDATE' and old.status='approved' and old.is_active and old.deleted_at is null then return new; end if;
 select * into c from public.custom_plans where id=new.id;
 if found and c.status='approved' and c.is_active and c.deleted_at is null and not private.event_listable(c) then
  raise exception 'Cannot publish a QA or test meetup.' using errcode='check_violation';
 end if;
 return new;
end $$;
