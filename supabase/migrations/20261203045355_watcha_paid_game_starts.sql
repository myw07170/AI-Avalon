begin;

-- The pending deal occupies the normal active game slot. Only the service role can
-- read its charge details or turn the provider's result into a playable session.
alter table public.game_start_requests
  add column watcha_entitlement_id text,
  add column watcha_idempotency_key uuid,
  add column watcha_ai_call_limit integer,
  add column watcha_claim_id uuid,
  add column watcha_claim_until timestamptz,
  add constraint watcha_pending_has_details check (
    outcome is distinct from 'watcha_pending' or (
      watcha_entitlement_id is not null and watcha_idempotency_key is not null and watcha_ai_call_limit is not null
    )
  );

-- Serialize per account, including the absence of a row during create/delete.
-- SECURITY INVOKER: this RPC is executable only by the backend service role.
create or replace function public.active_game_command(p_user_id uuid, p_operation text, p_payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  g public.active_games;
  r public.game_start_requests;
  v_pending boolean := false;
  v_outcome text;
  v_claim uuid;
  v_now timestamptz;
  s jsonb;
  v_session uuid;
  v_game uuid;
  v_writer uuid;
  v_revision bigint;
begin
  if p_user_id is null then raise exception 'AUTH_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));
  if p_operation = 'finish' and exists(select 1 from public.game_start_requests where user_id = p_user_id and request_id = (p_payload->>'gameId')::uuid and outcome = 'finished') then return '{}'::jsonb; end if;
  select * into g from public.active_games where user_id = p_user_id for update;
  if g.user_id is not null then
    select * into r from public.game_start_requests where user_id = p_user_id and request_id = g.game_id;
    v_pending := coalesce(r.outcome = 'watcha_pending', false);
  end if;
  if p_operation = 'start' then
    s := p_payload->'snapshot';
    v_game := (s->>'gameId')::uuid;
    v_writer := (p_payload->>'writerId')::uuid;
    select outcome into v_outcome from public.game_start_requests where user_id = p_user_id and request_id = v_game;
    if found then
      if v_outcome = 'payment_required' then raise exception 'NO_GAME_CREDITS'; end if;
      if g.game_id is distinct from v_game then raise exception 'GAME_GONE'; end if;
      if g.writer_id is distinct from v_writer then raise exception 'GAME_CONFLICT'; end if;
    else
      if g.user_id is not null then raise exception 'GAME_EXISTS'; end if;
      if s->>'aiMode' = 'remote' then
        if s->'model' <> 'null'::jsonb then
          v_session := public.start_user_llm_game_session(p_user_id, (p_payload->>'aiCallLimit')::integer);
        else
          begin
            v_session := public.start_game_session(p_user_id, (p_payload->>'aiCallLimit')::integer);
          exception when raise_exception then
            if sqlerrm <> 'NO_GAME_CREDITS' or nullif(p_payload->>'watchaEntitlementId', '') is null then
              raise;
            end if;
            v_pending := true;
          end;
        end if;
      end if;
      s := jsonb_set(s, '{gameSessionId}', coalesce(to_jsonb(v_session), 'null'::jsonb));
      if v_pending then
        insert into public.game_start_requests(
          user_id, request_id, outcome, watcha_entitlement_id, watcha_idempotency_key, watcha_ai_call_limit
        ) values (
          p_user_id, v_game, 'watcha_pending', p_payload->>'watchaEntitlementId', gen_random_uuid(), (p_payload->>'aiCallLimit')::integer
        );
      else
        insert into public.game_start_requests(user_id, request_id) values (p_user_id, v_game);
      end if;
      insert into public.active_games(user_id, game_id, game_session_id, snapshot, writer_id, lease_expires_at)
      values(p_user_id, v_game, v_session, s, v_writer, case when not v_pending then now() + interval '45 seconds' end) returning * into g;
    end if;
  elsif p_operation = 'read' then
    if g.user_id is null then return 'null'::jsonb; end if;
  elsif p_operation in ('watcha_claim', 'watcha_defer', 'watcha_settle') then
    v_game := (p_payload->>'gameId')::uuid;
    if g.game_id is distinct from v_game or g.user_id is null then
      if exists(select 1 from public.game_start_requests where user_id = p_user_id and request_id = v_game and outcome = 'payment_required') then
        raise exception 'NO_GAME_CREDITS';
      end if;
      raise exception 'GAME_GONE';
    end if;
    if p_operation = 'watcha_claim' then
      if not v_pending then return 'null'::jsonb; end if;
      if r.watcha_entitlement_id is distinct from p_payload->>'entitlementId' then raise exception 'WATCHA_PENDING'; end if;
      v_now := clock_timestamp();
      if r.watcha_claim_until > v_now then
        return jsonb_build_object('retryAfter', ceil(extract(epoch from r.watcha_claim_until - v_now))::integer);
      end if;
      v_claim := gen_random_uuid();
      update public.game_start_requests set watcha_claim_id = v_claim, watcha_claim_until = v_now + interval '15 seconds'
        where user_id = p_user_id and request_id = v_game;
      return jsonb_build_object('claimId', v_claim, 'idempotencyKey', r.watcha_idempotency_key);
    end if;
    if not v_pending or r.watcha_claim_id is null or r.watcha_claim_id is distinct from (p_payload->>'claimId')::uuid then
      raise exception 'WATCHA_PENDING';
    end if;
    if p_operation = 'watcha_defer' then
      update public.game_start_requests
        set watcha_claim_until = greatest(watcha_claim_until, now() + (p_payload->>'retryAfter')::integer * interval '1 second')
        where user_id = p_user_id and request_id = v_game;
      return 'null'::jsonb;
    end if;
    if p_payload->>'result' = 'insufficient' then
      delete from public.active_games where user_id = p_user_id;
      update public.game_start_requests set outcome = 'payment_required', watcha_claim_id = null, watcha_claim_until = null
        where user_id = p_user_id and request_id = v_game;
      return 'null'::jsonb;
    end if;
    if p_payload->>'result' is distinct from 'consumed' then raise exception 'BAD_REQUEST'; end if;
    insert into public.game_sessions(user_id, ai_call_limit, llm_source)
      values (p_user_id, r.watcha_ai_call_limit, 'platform') returning id into v_session;
    update public.game_start_requests set outcome = null, watcha_claim_id = null, watcha_claim_until = null
      where user_id = p_user_id and request_id = v_game;
    update public.active_games set
        game_session_id = v_session, snapshot = jsonb_set(snapshot, '{gameSessionId}', to_jsonb(v_session)),
        writer_id = (p_payload->>'writerId')::uuid, lease_expires_at = now() + interval '45 seconds', updated_at = now()
      where user_id = p_user_id returning * into g;
    v_pending := false;
  elsif v_pending then
    if g.game_id is distinct from (p_payload->>'gameId')::uuid then raise exception 'GAME_GONE'; end if;
    if p_operation <> 'resume' then raise exception 'WATCHA_PENDING'; end if;
  else
    if g.user_id is null or g.game_id <> (p_payload->>'gameId')::uuid then raise exception 'GAME_GONE'; end if;
    v_writer := (p_payload->>'writerId')::uuid;
    if p_operation = 'resume' then
      if g.writer_id is not null and g.writer_id <> v_writer and g.lease_expires_at > now() and not coalesce((p_payload->>'takeover')::boolean, false) then
        raise exception 'GAME_OCCUPIED';
      end if;
      -- A local unacknowledged write can only belong to this exact generation.
      if (p_payload->'backup'->'handle'->>'epoch')::bigint = g.epoch
         and (p_payload->'backup'->'handle'->>'revision')::bigint > g.revision
         and (p_payload->'backup'->'snapshot'->>'gameId')::uuid = g.game_id
         and (p_payload->'backup'->'snapshot'->>'gameSessionId')::uuid is not distinct from g.game_session_id then
        g.snapshot := p_payload->'backup'->'snapshot';
        g.revision := (p_payload->'backup'->'handle'->>'revision')::bigint;
      end if;
      update public.active_games set snapshot = g.snapshot, revision = g.revision, epoch = epoch + 1,
        writer_id = v_writer, lease_expires_at = now() + interval '45 seconds'
        where user_id = p_user_id returning * into g;
    else
      -- Abandon from the lobby uses the observed epoch and requires explicit takeover if occupied.
      if p_operation = 'abandon' and coalesce((p_payload->>'takeover')::boolean, false) then
        null;
      elsif g.writer_id is distinct from v_writer or g.epoch <> (p_payload->>'epoch')::bigint or g.lease_expires_at <= now() then
        raise exception 'GAME_CONFLICT';
      end if;
      if p_operation = 'save' then
        v_revision := (p_payload->>'revision')::bigint;
        s := p_payload->'snapshot';
        if v_revision < g.revision or (v_revision = g.revision and s <> g.snapshot) then raise exception 'GAME_CONFLICT'; end if;
        if (s->>'gameId')::uuid <> g.game_id or (s->>'gameSessionId')::uuid is distinct from g.game_session_id then raise exception 'GAME_CONFLICT'; end if;
        update public.active_games set snapshot = s, revision = v_revision, updated_at = now(), lease_expires_at = now() + interval '45 seconds'
          where user_id = p_user_id returning * into g;
      elsif p_operation = 'heartbeat' then
        update public.active_games set lease_expires_at = now() + interval '45 seconds' where user_id = p_user_id returning * into g;
      elsif p_operation = 'authorize_ai' then
        if g.game_session_id is null or g.game_session_id <> (p_payload->>'sessionId')::uuid then raise exception 'GAME_CONFLICT'; end if;
        if p_payload->>'source' = 'user' then
          perform public.record_ai_call(p_user_id, g.game_session_id);
        else
          perform public.consume_ai_call(p_user_id, g.game_session_id);
        end if;
        return '{}'::jsonb;
      elsif p_operation = 'release' then
        update public.active_games set writer_id = null, lease_expires_at = null where user_id = p_user_id;
        return '{}'::jsonb;
      elsif p_operation = 'abandon' then
        update public.game_sessions set status = 'ended', ended_at = now() where id = g.game_session_id and user_id = p_user_id and status = 'active';
        delete from public.active_games where user_id = p_user_id;
        update public.game_start_requests set outcome = 'abandoned' where user_id = p_user_id and request_id = g.game_id;
        return '{}'::jsonb;
      elsif p_operation = 'finish' then
        if g.snapshot->'checkpoint'->'state'->>'phase' <> 'GAME_OVER' then raise exception 'GAME_CONFLICT'; end if;
        s := p_payload->'review';
        if g.game_session_id is not null then
          update public.game_sessions set status = 'ended', ended_at = now(),
            review_version = (s->>'schemaVersion')::integer, review_snapshot = s,
            player_count = (s->'summary'->>'playerCount')::integer, human_seat = (s->'summary'->>'humanSeat')::integer,
            winner = s->'summary'->>'winner', win_reason = s->'summary'->>'winReason',
            good_score = (s->'summary'->>'goodScore')::integer, evil_score = (s->'summary'->>'evilScore')::integer
            where id = g.game_session_id and user_id = p_user_id;
        end if;
        delete from public.active_games where user_id = p_user_id;
        update public.game_start_requests set outcome = 'finished' where user_id = p_user_id and request_id = g.game_id;
        return '{}'::jsonb;
      elsif p_operation <> 'verify' then
        raise exception 'BAD_REQUEST';
      end if;
    end if;
  end if;
  return jsonb_build_object('snapshot', g.snapshot, 'handle', jsonb_build_object(
    'gameId', g.game_id, 'writerId', g.writer_id, 'epoch', g.epoch, 'revision', g.revision),
    'occupied', coalesce(g.writer_id is not null and g.lease_expires_at > now(), false))
    || case when v_pending then '{"chargePending":true}'::jsonb else '{}'::jsonb end;
end;
$$;
revoke all on function public.active_game_command(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.active_game_command(uuid, text, jsonb) to service_role;
notify pgrst, 'reload schema';

commit;
