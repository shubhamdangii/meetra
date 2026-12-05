-- The applicant hears about every team decision on their host application (bell + phone push via the
-- existing admin_notifications push trigger), and the row streams live to their /host/ page.
create or replace function private.notify_host_applicant()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; t text; b text;
begin
  if new.status is distinct from old.status then
    k := 'host_app_' || new.status;
    case new.status
      when 'shortlisted' then t := 'Host application shortlisted 🎉'; b := 'Great news! 🎉 Your Minglos Host application has been shortlisted. Our team will contact you soon.';
      when 'call_scheduled' then t := 'Verification call scheduled'; b := 'Your Minglos Host verification call has been scheduled. Check your application for details.';
      when 'trial' then t := 'Moved to Trial Plan'; b := 'You''re one step closer! Your Minglos Host application has moved to the Trial Plan stage.';
      when 'approved' then t := 'You''re a Minglos Host 🎉'; b := 'Congratulations! 🎉 Your Minglos Host application has been approved. Welcome to the Minglos community!';
      when 'rejected' then t := 'Host application update'; b := 'Your Minglos Host application status has been updated. Please check your application for details.';
      else return new;   -- applied, waitlisted, withdrawn (the applicant's own action): no message
    end case;
  elsif new.status = 'call_scheduled' and new.team_note is distinct from old.team_note and coalesce(trim(new.team_note), '') <> '' then
    k := 'host_app_call_updated'; t := 'Verification call updated';
    b := 'Your Minglos Host verification call details have been updated. Check your application for details.';
  else
    return new;
  end if;
  -- no duplicates: the same message to the same person within 2 minutes is sent once (double clicks, retries)
  if exists (select 1 from public.admin_notifications n where n.user_id = new.user_id and n.kind = k
             and n.created_at > now() - interval '2 minutes') then return new; end if;
  perform private.notify(new.user_id, k, t, b, '/host/');
  return new;
end $$;
drop trigger if exists host_applications_notify_applicant on public.host_applications;
create trigger host_applications_notify_applicant after update of status, team_note on public.host_applications
  for each row execute function private.notify_host_applicant();

-- live updates: the applicant's own row only (row level security still applies)
do $$ begin
  begin alter publication supabase_realtime add table public.host_applications; exception when duplicate_object then null; end;
end $$;
