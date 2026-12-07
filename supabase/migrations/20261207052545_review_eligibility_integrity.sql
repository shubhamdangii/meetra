-- Point 32: anyone who attended a plan as a guest (member, host or admin) can rate it and change the rating later,
-- but nobody can rate a plan they hosted or created themselves.
create or replace function public.submit_review(p_plan_ref text, p_rating int, p_comment text default '', p_tags text[] default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := private.current_user_id(); c public.custom_plans; att timestamptz;
  t text[] := coalesce((select array_agg(distinct x) from unnest(coalesce(p_tags, '{}')) x
                        where x = any (array['welcome', 'flowing', 'safe', 'fun', 'organised'])), '{}');
begin
  if me is null then raise exception 'Log in first' using errcode = 'insufficient_privilege'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception 'Rating must be 1 to 5'; end if;
  select pr.checked_in_at into att from public.plan_requests pr where pr.plan_ref = p_plan_ref and pr.user_id = me and pr.status = 'attended';
  if not found then raise exception 'Only people who attended this plan can review it' using errcode = 'insufficient_privilege'; end if;
  select * into c from public.custom_plans where plan_ref = p_plan_ref;
  if c.id is null or c.status <> 'approved' or c.deleted_at is not null then raise exception 'This plan is unavailable for reviews' using errcode = 'check_violation'; end if;
  if c.id is not null and (c.created_by = me
       or exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id = me)) then
    raise exception 'You hosted or created this plan, so you cannot rate it' using errcode = 'insufficient_privilege';
  end if;
  if c.id is not null and now() < c.starts_at + interval '30 minutes' then
    raise exception 'Reviews open 30 minutes after the plan starts' using errcode = 'check_violation';
  end if;
  if coalesce(att, c.ends_at, c.starts_at) <= now() - interval '30 days' then raise exception 'Reviews close 30 days after the plan'; end if;
  insert into public.host_reviews (plan_ref, event_id, host_id, user_id, rating, comment, tags)
  values (p_plan_ref, c.id, c.host_id, me, p_rating, left(trim(coalesce(p_comment, '')), 600), t)
  on conflict (plan_ref, user_id) do update set rating = excluded.rating, comment = excluded.comment, tags = excluded.tags, created_at = now();
end $$;
revoke all on function public.submit_review(text, int, text, text[]) from public, anon;
grant execute on function public.submit_review(text, int, text, text[]) to authenticated;

-- Public aggregate only: all valid ratings contribute, even when the comment feed is capped at 50.
-- Keep the privileged table access in private; expose an invoker wrapper with no row-level personal data.
create or replace function private.completed_plan_review_summary(p_ref text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('avg_rating',avg(r.rating),'rating_count',count(r.rating),'review_count',count(r.id))
  from public.host_reviews r
  where r.plan_ref=p_ref and r.hidden_at is null and exists (
    select 1 from public.custom_plans c where c.plan_ref=p_ref and c.status='approved'
      and c.deleted_at is null and c.ends_at<=now()
  )
$$;
revoke all on function private.completed_plan_review_summary(text) from public;
grant execute on function private.completed_plan_review_summary(text) to anon,authenticated;
create or replace function public.plan_review_summary(p_plan_ref text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.completed_plan_review_summary(p_plan_ref)
$$;
revoke all on function public.plan_review_summary(text) from public;
grant execute on function public.plan_review_summary(text) to anon,authenticated;
