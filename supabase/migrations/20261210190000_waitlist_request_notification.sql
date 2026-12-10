-- First request enters the approval queue (pending) or capacity queue
-- (waitlisted). Only change the notification copy, never the stored status,
-- ordering, approval, payment or email outbox claim rules.
begin;
create or replace function private.notify_member_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare t text := private.plan_title(new.plan_ref);
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform private.notify(new.user_id, 'seat_requested', '📨 Seat request received',
        'You''re on the waitlist for ' || t || '. Our team is reviewing your request. Your seat is not confirmed yet. Check your inbox and Spam, Junk or Promotions folder for updates.', '/event/?id=' || new.plan_ref);
    elsif new.status = 'waitlisted' then
      perform private.notify(new.user_id, 'seat_waitlisted', '🕒 You''re on the waiting list',
        'You''re waiting for availability at ' || t || '. Your seat is not confirmed. Check your inbox and Spam, Junk or Promotions folder for updates.', '/saved/');
    end if;
  elsif old.status = 'cancelled' and new.status = 'pending' then
    perform private.notify(new.user_id, 'seat_requested', '📨 Seat request received',
      'You''re on the waitlist for ' || t || '. Our team is reviewing your request. Your seat is not confirmed yet. Check your inbox and Spam, Junk or Promotions folder for updates.', '/event/?id=' || new.plan_ref);
  -- cancelled -> waitlisted already gets the status-change notification.
  elsif new.status is not distinct from old.status and new.status in ('pending', 'waitlisted', 'approved')
        and (new.party_size is distinct from old.party_size or new.icebreaker is distinct from old.icebreaker) then
    perform private.notify(new.user_id, 'seat_updated', '✏️ Seat request updated',
      'Your request for ' || t || ' was updated.', '/event/?id=' || new.plan_ref);
  end if;
  return new;
end $$;
commit;
