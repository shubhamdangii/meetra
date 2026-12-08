-- Confirmed guests may review completed events without a check-in.
-- Existing review rows and public summary remain unchanged.
create or replace function public.submit_review(p_plan_ref text, p_rating int, p_comment text default '', p_tags text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); c public.custom_plans;
  t text[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_tags, '{}')) x
                        where x = any (array['welcome', 'flowing', 'safe', 'fun', 'organised'])), '{}');
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Rating must be 1 to 5'; end if;
  select * into c from public.custom_plans where plan_ref = p_plan_ref for share;
  if c.id is null or c.status <> 'approved' or c.deleted_at is not null then
    raise exception 'This plan is unavailable for reviews' using errcode = 'check_violation';
  end if;
  if c.created_by = me or exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id = me) then
    raise exception 'You hosted or created this plan, so you cannot rate it' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.plan_requests pr
    where pr.plan_ref = p_plan_ref and pr.user_id = me
      and pr.status in ('approved', 'attended') and pr.refund_status is null
      and (c.price_type = 'free' or c.price = 0 or pr.paid_at is not null)
    for share;
  if not found then
    raise exception 'Only confirmed free or paid bookings can review this plan' using errcode = 'insufficient_privilege';
  end if;
  if c.ends_at is null or now() < c.ends_at then
    raise exception 'Reviews open after the event ends' using errcode = 'check_violation';
  end if;
  if c.ends_at <= now() - interval '30 days' then
    raise exception 'Reviews close 30 days after the plan';
  end if;
  insert into public.host_reviews (plan_ref, event_id, host_id, user_id, rating, comment, tags)
  values (p_plan_ref, c.id, c.host_id, me, p_rating, left(trim(coalesce(p_comment, '')), 600), t)
  on conflict (plan_ref, user_id) do update set rating = excluded.rating, comment = excluded.comment, tags = excluded.tags, created_at = now();
end $$;
revoke all on function public.submit_review(text, int, text, text[]) from public, anon;
grant execute on function public.submit_review(text, int, text, text[]) to authenticated;
