-- Undo migration 20261203000000 (Secret Santa online). Deletes every online game, post, vote and file.
drop function if exists public.santa_create(text, text, text, timestamptz, boolean, text), public.santa_join(text, text),
  public.santa_leave(uuid, uuid), public.santa_draw(uuid), public.santa_set_reveal(uuid, timestamptz),
  public.santa_vote(uuid, text, bigint), public.santa_delete(uuid);
drop policy if exists santa_files_read on storage.objects; drop policy if exists santa_files_add on storage.objects;
drop policy if exists santa_files_remove on storage.objects;
delete from storage.objects where bucket_id = 'santa-media'; delete from storage.buckets where id = 'santa-media';
drop table if exists public.santa_votes, public.santa_media, public.santa_pairs, public.santa_players, public.santa_games;
drop function if exists private.santa_is_host(uuid), private.santa_is_player(uuid), private.santa_revealed(uuid), private.santa_folder_game(text);
delete from supabase_migrations.schema_migrations where version = '20261203000000';
