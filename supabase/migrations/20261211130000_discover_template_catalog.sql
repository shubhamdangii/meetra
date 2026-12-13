-- Extend the existing allowlist for the eight reusable sports ideas.
-- Preserve all historical dated-event votes and account/device protections.
create or replace function public.record_discover_swipe(p_device uuid, p_plan_ref text, p_direction text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := private.current_user_id(); v_valid boolean;
begin
  if p_device is null or p_plan_ref is null or p_plan_ref !~ '^[a-z0-9][a-z0-9-]{2,120}$' or (p_direction is not null and p_direction not in ('right','left')) then
    raise exception 'Invalid swipe';
  end if;
  if auth.uid() is not null and v_user is null then raise exception 'Account unavailable'; end if;
  select exists(select 1 from public.custom_plans c where c.plan_ref=p_plan_ref and c.status='approved' and c.is_active is not false and c.deleted_at is null)
    or exists(select 1 from public.cities c cross join unnest(array['2am-deep-talks','acoustic-jam','back-to-back-draw','bluff-and-deal','boards-and-chai','bollywood-charades','bonfire-jam','book-swap','books-and-bites','bowling-bash','cake-painting','candle-making','chai-and-poetry','chugli-club','city-scavenger-hunt','coffee-rave','cooking-club','craft-and-chill','cycling-club','escape-room','fake-shaadi','find-your-pair','go-karting-night','gta-goat','heritage-walk','home-cinema','hoop-and-chill','hot-seat','hot-takes-night','human-bingo','improv-comedy','introverts-dinner','jenga-questions','karaoke-chaos','laser-tag','life-and-lunch','listening-party','mafia-night','most-likely-to','movie-pitch','murder-mystery','mystery-dinner','open-mic','origami-and-coffee','photo-walk','pickleball-and-dinner','potluck-picnic','pottery-and-chai','powerpoint-night','quiz-night','rage-room','rock-climbing','run-and-coffee','salsa-social','silent-reading','sip-and-paint','sketch-walk','smash-and-chai','spyfall','stargazing-trip','street-food-walk','sunday-breakfast-club','sunrise-trek','supper-club','techies-unwind','tote-painting','turf-showdown','two-truths-lie','undercover','uno-chaos','volunteer-drive','wavelength','whose-story','pickleball','turf-cricket','badminton','padel','tennis','table-tennis','turf-football','basketball']) t(slug) where c.is_live and p_plan_ref='idea-'||t.slug||'-'||c.slug)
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


revoke all on function public.record_discover_swipe(uuid,text,text) from public;
grant execute on function public.record_discover_swipe(uuid,text,text) to anon,authenticated;
notify pgrst, 'reload schema';
