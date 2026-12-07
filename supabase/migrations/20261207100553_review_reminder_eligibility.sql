-- Keep the existing schedule and per-person deduplication; only narrow eligibility.
create or replace function private.send_due_review_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare sent_count integer := 0;
begin
  with eligible as (
    select distinct pr.plan_ref, pr.user_id, cp.title
    from public.plan_requests pr
    join public.custom_plans cp on cp.plan_ref = pr.plan_ref
    left join public.host_reviews hr on hr.plan_ref = pr.plan_ref and hr.user_id = pr.user_id
    where pr.status = 'attended'
      and cp.status = 'approved'
      and cp.deleted_at is null
      and cp.ends_at <= now() - interval '2 hours'
      -- Match submit_review: no reminders after the review window closes,
      -- and never ask someone to review an event they created or currently host.
      and coalesce(pr.checked_in_at, cp.ends_at, cp.starts_at) > now() - interval '30 days'
      and cp.created_by is distinct from pr.user_id
      and not exists (select 1 from public.host_profiles h where h.id = cp.host_id and h.user_id = pr.user_id)
      and hr.id is null
  ), claimed as (
    insert into private.review_reminder_sent (plan_ref, user_id)
    select e.plan_ref, e.user_id from eligible e
    on conflict (plan_ref, user_id) do nothing
    returning plan_ref, user_id
  )
  insert into public.admin_notifications (user_id, kind, title, body, link)
  select c.user_id, 'review_reminder', 'How was your Minglos night?',
    'Leave a quick rating or note for ' || e.title || '. Your feedback helps the next solo guest feel at home.',
    '/saved/'
  from claimed c
  join eligible e on e.plan_ref = c.plan_ref and e.user_id = c.user_id;

  get diagnostics sent_count = row_count;
  return sent_count;
end;
$$;
revoke all on function private.send_due_review_reminders() from public, anon, authenticated;
