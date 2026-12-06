-- Send one rating reminder two hours after a hosted event ends to each checked-in guest.
-- The existing admin_notifications push trigger sends it to members who enabled push.

create table if not exists private.review_reminder_sent (
  plan_ref text not null references public.custom_plans (plan_ref) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (plan_ref, user_id)
);
revoke all on private.review_reminder_sent from public, anon, authenticated;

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

do $$
declare existing_job record;
begin
  for existing_job in select jobid from cron.job where jobname = 'meetra-review-reminders' loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
  perform cron.schedule('meetra-review-reminders', '*/5 * * * *', 'select private.send_due_review_reminders()');
end;
$$;
