-- Undo migration 20261203010000: re-run the four functions and the santa_media_add policy from
-- supabase/migrations/20261203000000_secret_santa_online.sql (drop policy santa_media_add first), then:
drop function if exists public.santa_status(uuid);
delete from supabase_migrations.schema_migrations where version = '20261203010000';
