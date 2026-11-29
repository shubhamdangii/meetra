-- The brand is now "minglos". Replace the old name in messages members and hosts can see
-- ("Only the meetra team can ...", "You're already a meetra host ..."). Function bodies are rewritten in place;
-- internal names (setting keys, cron job name, placeholder e-mail domain) are left as they are.
do $$
declare f record; d text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prokind = 'f'
             and (p.prosrc like '%the meetra team%' or p.prosrc like '%a meetra host%')
  loop
    d := pg_get_functiondef(f.oid);
    d := replace(replace(d, 'the meetra team', 'the minglos team'), 'a meetra host', 'a minglos host');
    execute d;
  end loop;
end $$;
