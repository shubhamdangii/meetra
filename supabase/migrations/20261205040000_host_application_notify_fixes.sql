-- Fixes for the applicant notifications (20261205030000): a quick correction is never swallowed by the
-- duplicate check, and removing a host (which closes their approved application as rejected) sends no message.
create or replace function private.notify_host_applicant()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text; t text; b text;
begin
  if new.status is distinct from old.status then
    if new.status = 'rejected' and old.status = 'approved' then return new; end if;   -- host removed by the team: no message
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
  -- no duplicates: skip only when the applicant's newest application message (last 2 minutes) is this same one,
  -- so double clicks send once but a quick correction (rejected by mistake, then shortlisted again) still arrives
  if coalesce((select n.kind from public.admin_notifications n where n.user_id = new.user_id and n.kind like 'host\_app\_%'
               and n.created_at > now() - interval '2 minutes' order by n.id desc limit 1), '') = k then return new; end if;
  perform private.notify(new.user_id, k, t, b, '/host/');
  return new;
end $$;
