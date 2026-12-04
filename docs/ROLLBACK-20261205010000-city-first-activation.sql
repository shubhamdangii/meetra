-- Undo migration 20261205010000: re-run the function and trigger from
-- supabase/migrations/20261205000000_city_activation_new_badge.sql (activation time resets on every switch-on), then:
delete from supabase_migrations.schema_migrations where version = '20261205010000';
