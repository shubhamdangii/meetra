-- Welcome new host accounts from application approval or invitation linking too.
-- The existing direct promotion RPC owns its email + WhatsApp entries; defer so
-- that they win the unique(host_id, channel) constraint. No historical backfill.
begin;
create function private.queue_host_welcome_email() returns trigger
language plpgsql security definer set search_path='' as $$
declare identity_id uuid; email_address text; email_state text;
begin
  if new.user_id is null or new.status <> 'active' or new.deleted_at is not null
     or coalesce(new.account_reapproval_required,false) then return new; end if;
  if tg_op='UPDATE' then
    -- Profile edits, activation of old accounts and account restoration aren't new grants.
    if old.user_id is not null or old.deleted_at is not null
       or coalesce(old.account_reapproval_required,false) then return new; end if;
  end if;
  -- Re-read the final committed candidate; a revoked/reassigned role is not a welcome.
  select a.id,private.clean_email(a.email) into identity_id,email_address
  from public.host_profiles h
  join public.users u on u.id=h.user_id and not u.is_banned
  join auth.users a on a.id=u.auth_id
    and a.email_confirmed_at is not null and (a.banned_until is null or a.banned_until<=now())
  where h.id=new.id and h.user_id=new.user_id and h.status='active'
    and h.deleted_at is null and not coalesce(h.account_reapproval_required,false);
  if not found then return new; end if;
  email_state:=case when email_address is null then 'skipped'
    when private.host_promotion_channel_on('email') then 'pending' else 'disabled' end;
  insert into private.host_promotion_outbox(host_id,user_id,auth_id,channel,state,outcome)
    values(new.id,new.user_id,identity_id,'email',email_state,
      case when email_address is null then 'no_verified_email' end)
    on conflict(host_id,channel) do nothing;
  return new;
end $$;
revoke all on function private.queue_host_welcome_email() from public,anon,authenticated;
create constraint trigger host_welcome_email_on_grant
  after insert or update of user_id on public.host_profiles
  deferrable initially deferred for each row execute function private.queue_host_welcome_email();
commit;
