-- Undo for 20261129020000_rename_minglos_messages.sql: puts the old name back in the same messages.
do $$
declare f record; d text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prokind = 'f'
             and (p.prosrc like '%the minglos team%' or p.prosrc like '%a minglos host%')
  loop
    d := pg_get_functiondef(f.oid);
    d := replace(replace(d, 'the minglos team', 'the meetra team'), 'a minglos host', 'a meetra host');
    execute d;
  end loop;
end $$;
