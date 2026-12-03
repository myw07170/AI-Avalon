create table public.tts_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  usage_day date not null,
  calls integer not null check (calls between 1 and 200),
  characters integer not null check (characters between 1 and 50000)
);

alter table public.tts_usage enable row level security;
revoke all on public.tts_usage from public, anon, authenticated, service_role;
grant select, insert, update on public.tts_usage to service_role;

create function public.reserve_tts_quota(p_user_id uuid, p_characters integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  utc_day date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if p_user_id is null or p_characters is null or p_characters not between 1 and 1200 then
    return false;
  end if;

  insert into public.tts_usage as usage (user_id, usage_day, calls, characters)
  values (p_user_id, utc_day, 1, p_characters)
  on conflict (user_id) do update set
    usage_day = excluded.usage_day,
    calls = case when usage.usage_day = excluded.usage_day then usage.calls + 1 else 1 end,
    characters = case when usage.usage_day = excluded.usage_day
      then usage.characters + excluded.characters else excluded.characters end
  where usage.usage_day < excluded.usage_day
    or (usage.usage_day = excluded.usage_day
      and usage.calls < 200
      and usage.characters + excluded.characters <= 50000);

  return found;
end;
$$;

revoke all on function public.reserve_tts_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.reserve_tts_quota(uuid, integer) to service_role;
