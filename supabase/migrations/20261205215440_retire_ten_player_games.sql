-- Keep the cleanup and write constraints atomic with respect to old clients.
begin;
lock table public.active_games, public.game_sessions, public.game_start_requests
  in share row exclusive mode;

-- A pending provider transaction must settle before its save can be retired.
do $$
begin
  if exists (
    select 1 from public.active_games g
    join public.game_start_requests r on (r.user_id, r.request_id) = (g.user_id, g.game_id)
    where g.snapshot #>> '{checkpoint,state,config,playerCount}' = '10'
      and r.outcome = 'watcha_pending'
  ) then
    raise exception 'Settle pending ten-player charges before retiring their games';
  end if;
end;
$$;

update public.game_start_requests r
set outcome = 'abandoned', watcha_claim_id = null, watcha_claim_until = null
from public.active_games g
where (r.user_id, r.request_id) = (g.user_id, g.game_id)
  and g.snapshot #>> '{checkpoint,state,config,playerCount}' = '10';

-- Retain billing and AI usage, including for games with no final review.
with retired as (
  delete from public.active_games
  where snapshot #>> '{checkpoint,state,config,playerCount}' = '10'
  returning game_session_id
)
update public.game_sessions s
set status = 'ended', ended_at = coalesce(s.ended_at, now()),
    review_version = null, review_snapshot = null, player_count = null,
    human_seat = null, winner = null, win_reason = null, good_score = null, evil_score = null
where s.id in (select game_session_id from retired)
   or s.player_count = 10
   or s.review_snapshot #>> '{summary,playerCount}' = '10'
   or jsonb_array_length(s.review_snapshot #> '{view,players}') = 10;

alter table public.active_games
  add constraint active_games_playable_player_count check (
    (snapshot #>> '{checkpoint,state,config,playerCount}' in ('5','6','7','8','9')) is true
  );

alter table public.game_sessions
  drop constraint game_sessions_player_count_check,
  add constraint game_sessions_player_count_check check (player_count between 5 and 9),
  add constraint game_sessions_review_player_count_check check (
    review_snapshot is null or (
      player_count is not null and
      review_snapshot #>> '{summary,playerCount}' = player_count::text and
      jsonb_array_length(review_snapshot #> '{view,players}') = player_count
    ) is true
  );
commit;
