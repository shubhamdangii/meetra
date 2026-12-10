-- Homepage editorial control. Existing installations start with the current Santa banner.
create table private.homepage_trending_settings (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'manual' check (mode in ('manual','automatic')),
  manual_game text not null default 'secret-santa',
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);
revoke all on private.homepage_trending_settings from public, anon, authenticated;
insert into private.homepage_trending_settings(singleton) values(true);
create index if not exists game_play_sessions_recent_idx on private.game_play_sessions(started_at,game_id);

create function private.trending_game_ids() returns text[]
language sql immutable set search_path='' as $$
 select array['first-table','house-party','deep-end','this-or-that','never-have-i-ever','truth-or-dare',
 'speed-friending','undercover','mafia','heads-up','hot-seat','would-you-rather','emoji-charades',
 'two-truths','secret-vote','spin','antakshari','taboo','dumb-charades','trivia','word-chain','story-chain','secret-santa']::text[]
$$;
create function private.trending_game_rank() returns table(game_id text,play_count bigint)
language sql stable set search_path='' as $$
 select g.game_id,count(s.session_id)::bigint from unnest(private.trending_game_ids()) g(game_id)
 join private.game_play_sessions s on s.game_id=g.game_id
 where s.started_at >= now()-interval '7 days' and s.started_at <= now()
 group by g.game_id order by count(s.session_id) desc,g.game_id
$$;
create function private.homepage_trending_effective() returns text
language sql stable set search_path='' as $$
 select case when s.mode='manual' then s.manual_game
 else coalesce((select r.game_id from private.trending_game_rank() r order by r.play_count desc,r.game_id limit 1),'secret-santa') end
 from private.homepage_trending_settings s where singleton
$$;

-- Public consumer only needs the featured game ID, not administrative metadata.
create function public.homepage_trending_game() returns text
language sql stable security definer set search_path='' as $$
 select private.homepage_trending_effective()
$$;
create function public.admin_homepage_trending() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not private.is_admin() then raise exception 'Main admin only' using errcode='insufficient_privilege'; end if;
 return (select jsonb_build_object('mode',s.mode,'manual_game',s.manual_game,'revision',s.revision,
 'updated_at',s.updated_at,'effective_game',private.homepage_trending_effective(),
 'rankings',coalesce((select jsonb_agg(to_jsonb(r) order by r.play_count desc,r.game_id) from private.trending_game_rank() r),'[]'::jsonb))
 from private.homepage_trending_settings s where singleton);
end $$;
create function public.admin_set_homepage_trending(p_mode text,p_game text,p_revision bigint) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not private.is_admin() then raise exception 'Main admin only' using errcode='insufficient_privilege'; end if;
 if p_mode is null or p_mode not in ('manual','automatic') or p_game is null or not (p_game=any(private.trending_game_ids())) then
  raise exception 'Choose a valid mode and game';
 end if;
 update private.homepage_trending_settings set mode=p_mode,manual_game=p_game,revision=revision+1,updated_at=now()
 where singleton and revision=p_revision;
 if not found then raise exception 'Settings changed. Refresh before saving again.'; end if;
 return public.admin_homepage_trending();
end $$;

-- Online counts are written by successful server state transitions, not page visits or joins.
-- Each newly started round sequence counts once; next turns and assignment repairs do not count.
create function private.count_online_game_start() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.phase='lobby' and new.phase<>'lobby' and new.round_no=1 and new.game=any(private.trending_game_ids()) then
  insert into private.game_play_sessions(game_id,session_id) values(new.game,gen_random_uuid());
 end if;
 return new;
end $$;
create trigger trending_online_game_start after update of phase,round_no on private.game_rooms
for each row execute function private.count_online_game_start();

create function private.count_santa_game_start() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.drawn_at is null and new.drawn_at is not null then
  insert into private.game_play_sessions(game_id,session_id) values('secret-santa',gen_random_uuid());
 end if;
 return new;
end $$;
create trigger trending_santa_game_start after update of drawn_at on public.santa_games
for each row execute function private.count_santa_game_start();

revoke all on function private.trending_game_ids(),private.trending_game_rank(),private.homepage_trending_effective(),
 private.count_online_game_start(),private.count_santa_game_start() from public,anon,authenticated;
revoke all on function public.homepage_trending_game(),public.admin_homepage_trending(),public.admin_set_homepage_trending(text,text,bigint) from public,anon,authenticated;
grant execute on function public.homepage_trending_game() to anon,authenticated;
grant execute on function public.admin_homepage_trending(),public.admin_set_homepage_trending(text,text,bigint) to authenticated;
