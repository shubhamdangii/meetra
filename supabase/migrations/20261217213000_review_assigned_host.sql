DO $patch$
DECLARE
  fn text := pg_get_functiondef('public.submit_review(text,integer,text,text[])'::regprocedure);
  old_guard text := 'if c.created_by = me or exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id = me) then';
  new_guard text := 'if (c.created_by = me and not exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id <> me)) or exists (select 1 from public.host_profiles h where h.id = c.host_id and h.user_id = me) then';
BEGIN
  IF strpos(fn,new_guard)>0 THEN RETURN; END IF;
  IF strpos(fn,old_guard)=0 THEN RAISE EXCEPTION 'Unexpected review guard, aborting'; END IF;
  EXECUTE replace(replace(fn,old_guard,new_guard),'You hosted or created this plan, so you cannot rate it','You cannot review an event you host or a hostless listing you created');
END $patch$;