-- Ensure fresh/staging databases have the same API permissions as existing installations.
-- RLS remains enabled. These grants authorize the UI's existing operations only.
grant select on public.santa_games, public.santa_players, public.santa_pairs,
  public.santa_media, public.santa_votes, public.santa_join_requests to authenticated;
grant insert, delete on public.santa_media to authenticated;
grant usage on sequence public.santa_media_id_seq to authenticated;

-- Version the existing Discover SQL so fresh installs do not miss the RPCs.
-- All changes are additive/idempotent; existing swipe data is preserved.
-- Distinguish genuine Discover gestures from existing interest buttons.
-- Existing reactions and records are preserved.
alter table public.plan_interest add column if not exists swipe_direction text check (swipe_direction in ('right','left'));
alter table public.plan_interest add column if not exists swiped_at timestamptz;
create index if not exists plan_interest_swipe_idx on public.plan_interest(plan_ref, swipe_direction) where swipe_direction is not null;

create or replace function public.record_discover_swipe(p_device uuid, p_plan_ref text, p_direction text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := private.current_user_id(); v_valid boolean;
begin
  if p_device is null or p_plan_ref is null or p_plan_ref !~ '^[a-z0-9][a-z0-9-]{2,120}$' or (p_direction is not null and p_direction not in ('right','left')) then
    raise exception 'Invalid swipe';
  end if;
  if auth.uid() is not null and v_user is null then raise exception 'Account unavailable'; end if;
  select exists(select 1 from public.custom_plans c where c.plan_ref=p_plan_ref and c.status='approved' and c.is_active is not false and c.deleted_at is null)
    or exists(select 1 from public.cities c cross join unnest(array['2am-deep-talks','acoustic-jam','back-to-back-draw','bluff-and-deal','boards-and-chai','bollywood-charades','bonfire-jam','book-swap','books-and-bites','bowling-bash','cake-painting','candle-making','chai-and-poetry','chugli-club','city-scavenger-hunt','coffee-rave','cooking-club','craft-and-chill','cycling-club','escape-room','fake-shaadi','find-your-pair','go-karting-night','gta-goat','heritage-walk','home-cinema','hoop-and-chill','hot-seat','hot-takes-night','human-bingo','improv-comedy','introverts-dinner','jenga-questions','karaoke-chaos','laser-tag','life-and-lunch','listening-party','mafia-night','most-likely-to','movie-pitch','murder-mystery','mystery-dinner','open-mic','origami-and-coffee','photo-walk','pickleball-and-dinner','potluck-picnic','pottery-and-chai','powerpoint-night','quiz-night','rage-room','rock-climbing','run-and-coffee','salsa-social','silent-reading','sip-and-paint','sketch-walk','smash-and-chai','spyfall','stargazing-trip','street-food-walk','sunday-breakfast-club','sunrise-trek','supper-club','techies-unwind','tote-painting','turf-showdown','two-truths-lie','undercover','uno-chaos','volunteer-drive','wavelength','whose-story']) t(slug) where c.is_live and p_plan_ref='idea-'||t.slug||'-'||c.slug)
    into v_valid;
  if not v_valid then raise exception 'Plan unavailable'; end if;
  -- Serialize writes to one plan. Account/device repeats cannot race into extra votes.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_plan_ref, 684));
  if exists(select 1 from public.plan_interest where device_id=p_device and plan_ref=p_plan_ref and user_id is not null and user_id is distinct from v_user) then
    raise exception 'Use a new browser session for this account';
  end if;
  if p_direction is null then
    update public.plan_interest set swipe_direction=null,swiped_at=now()
    where plan_ref=p_plan_ref and (device_id=p_device or (v_user is not null and user_id=v_user));
    return;
  end if;
  if v_user is not null then
    update public.plan_interest set swipe_direction=p_direction,swiped_at=now()
    where plan_ref=p_plan_ref and user_id=v_user;
  end if;
  insert into public.plan_interest(device_id,plan_ref,user_id,reaction,swipe_direction,swiped_at)
  values(p_device,p_plan_ref,v_user,case when p_direction='right' then 'interested' else 'skip' end,p_direction,now())
  on conflict(device_id,plan_ref) do update set user_id=excluded.user_id,
    reaction=excluded.reaction,swipe_direction=excluded.swipe_direction,swiped_at=excluded.swiped_at;
end $$;

create or replace function public.discover_swipe_counts(p_refs text[])
returns table(plan_ref text,positive_votes bigint) language plpgsql stable security definer set search_path='' as $$
begin
  if coalesce(cardinality(p_refs),0)>300 then raise exception 'At most 300 plans'; end if;
  return query with latest as (
    select distinct on(pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text))
      pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text) actor,pi.swipe_direction
    from public.plan_interest pi where pi.plan_ref=any(p_refs) and pi.swiped_at is not null
    order by pi.plan_ref,coalesce('u:'||pi.user_id::text,'d:'||pi.device_id::text),pi.swiped_at desc,pi.device_id
  ) select r.ref,count(l.actor) from (select distinct unnest(p_refs) ref) r
    left join latest l on l.plan_ref=r.ref and l.swipe_direction='right'
    group by r.ref order by count(l.actor) desc,r.ref asc;
end $$;

create or replace function public.my_discover_swipes(p_device uuid)
returns table(plan_ref text,direction text) language plpgsql security definer set search_path='' as $$
declare v_user uuid := private.current_user_id(); v_ref text;
begin
  -- Claim this browser's anonymous gestures on sign-in without adding a second vote.
  if v_user is not null then
    for v_ref in select pi.plan_ref from public.plan_interest pi where pi.device_id=p_device and pi.user_id is null order by pi.plan_ref loop
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_ref,684));
      update public.plan_interest pi set user_id=v_user where pi.device_id=p_device and pi.plan_ref=v_ref and pi.user_id is null;
    end loop;
  end if;
  return query select distinct on(pi.plan_ref) pi.plan_ref,pi.swipe_direction from public.plan_interest pi
  where pi.swipe_direction is not null and
    ((pi.device_id=p_device and (pi.user_id is null or pi.user_id=v_user)) or (v_user is not null and pi.user_id=v_user))
  order by pi.plan_ref,pi.swiped_at desc;
end $$;
revoke all on function public.record_discover_swipe(uuid,text,text),public.discover_swipe_counts(text[]),public.my_discover_swipes(uuid) from public;
grant execute on function public.record_discover_swipe(uuid,text,text),public.discover_swipe_counts(text[]),public.my_discover_swipes(uuid) to anon,authenticated;

notify pgrst, 'reload schema';
