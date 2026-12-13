-- Run only on disposable PostgreSQL after fixture and migration.
create trigger custom_plan_rules before insert or update on public.custom_plans for each row execute function private.custom_plan_rules();
create trigger request_open before insert on public.plan_requests for each row execute function private.plan_request_open();
do $$
declare f public.custom_plans; p public.custom_plans; old public.custom_plans;
begin
 insert into public.custom_plans(plan_ref,city_slug,title,area,price,price_type,seats,status,starts_at,ends_at) values ('xfree','delhi','Free','Area',0,'free',8,'approved',now()+interval '1 hour',now()+interval '3 hours') returning * into f;
 if f.booking_closes_at <> f.ends_at then raise exception 'Free default cutoff incorrect'; end if;
 insert into public.custom_plans(plan_ref,city_slug,title,area,price,price_type,seats,status,starts_at,ends_at) values ('xpaid','delhi','Paid','Area',100,'reservation',8,'approved',now()+interval '3 hours',now()+interval '4 hours') returning * into p;
 if p.booking_closes_at <> p.starts_at-interval '2 hours' then raise exception 'Paid default cutoff incorrect'; end if;
 insert into public.custom_plans(plan_ref,city_slug,title,area,price,price_type,seats,status,starts_at,ends_at,booking_closes_at) values ('xold','delhi','Old','Area',0,'free',8,'approved',now()+interval '3 hours',now()+interval '4 hours',now()+interval '2 hours') returning * into old;
 update public.custom_plans set seats=10 where id=old.id;
 if (select booking_closes_at from public.custom_plans where id=old.id) <> old.booking_closes_at then raise exception 'Existing deadline was rewritten'; end if;
 alter table public.custom_plans disable trigger custom_plan_rules;
 update public.custom_plans set starts_at=now()-interval '1 hour',ends_at=now()+interval '1 hour',booking_closes_at=now()+interval '1 hour' where id=f.id;
 update public.custom_plans set starts_at=now()+interval '1 hour',ends_at=now()+interval '2 hours',booking_closes_at=now()-interval '1 hour' where id=p.id;
 alter table public.custom_plans enable trigger custom_plan_rules;
 if not private.plan_open('xfree') or private.booking_review_closed('xfree') then raise exception 'Live free booking should be open'; end if;
 if private.plan_open('xpaid') or not private.booking_review_closed('xpaid') then raise exception 'Paid cutoff should close booking'; end if;
 insert into public.plan_requests(plan_ref,status,party_size) values('xfree','pending',1);
 begin
  insert into public.plan_requests(plan_ref,status,party_size) values('xpaid','pending',1);
  raise exception 'Closed paid request accepted';
 exception when check_violation then null; end;
end $$;

-- Require complete publication even when no host is assigned.
create constraint trigger verified_publication after insert or update on public.custom_plans deferrable initially deferred for each row execute function private.require_verified_publication();
do $$
declare ev_id bigint;
begin
 begin
  insert into public.custom_plans(plan_ref,city_slug,title,area,price,price_type,seats,status,starts_at,ends_at) values ('xincomplete','delhi','Incomplete','Area',0,'free',8,'approved',now()+interval '2 hours',now()+interval '4 hours');
  set constraints all immediate;
  raise exception 'Incomplete publication accepted';
 exception when check_violation then null; end;
 set constraints all deferred;
 insert into public.custom_plans(plan_ref,city_slug,title,area,price,price_type,seats,status,starts_at,ends_at,blurb,steps,image_url) values ('xcomplete','delhi','Complete','Area',0,'free',8,'approved',now()+interval '2 hours',now()+interval '4 hours','Friendly event description.',array['Meet','Play'],'/images/cover.webp') returning id into ev_id;
 insert into public.event_locations(plan_id,address) values(ev_id,'Venue address');
 set constraints all immediate;
end $$;
