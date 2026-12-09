-- Atomic per-user request claim (rate limit + reservation under one advisory lock)
-- and a settle cap at the reserved amount.
-- IMPORTANT deploy order: apply this migration BEFORE deploying the updated
-- nt-chat Edge Function, which calls claim_reservation.

create or replace function public.claim_reservation(
  p_user uuid,
  p_request_id text,
  p_model text,
  p_amount integer,
  p_apply_daily boolean,
  p_minute_limit integer,
  p_daily_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_available integer;
  v_count integer;
begin
  if p_amount < 0 then
    return jsonb_build_object('ok', false, 'error', 'bad_amount');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user::text));
  perform public.release_stale_reservations(p_user);

  select count(*) into v_count
    from public.usage_events
   where user_id = p_user and created_at >= now() - interval '1 minute';
  if v_count >= p_minute_limit then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  if p_apply_daily then
    select count(*) into v_count
      from public.usage_events
     where user_id = p_user and created_at >= now() - interval '1 day';
    if v_count >= p_daily_limit then
      return jsonb_build_object('ok', false, 'error', 'daily_limit');
    end if;
  end if;

  select credits - reserved into v_available
    from public.profiles where user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_profile');
  end if;

  if v_available < p_amount then
    return jsonb_build_object('ok', false, 'error', 'insufficient_credits',
                              'available', v_available, 'required', p_amount);
  end if;

  update public.profiles
     set reserved = reserved + p_amount, updated_at = now()
   where user_id = p_user;

  insert into public.usage_events (user_id, request_id, model, credits_charged, status)
  values (p_user, p_request_id, p_model, p_amount, 'reserved');

  return jsonb_build_object('ok', true, 'reserved', p_amount, 'available', v_available - p_amount);
end;
$$;

revoke all on function public.claim_reservation(uuid, text, text, integer, boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_reservation(uuid, text, text, integer, boolean, integer, integer) to service_role;

-- Settle never charges more than the amount reserved (and shown to the user)
-- for this request. Any excess of the measured cost over the reservation is
-- recorded in unpaid_credits for visibility instead of being charged silently.
create or replace function public.settle_credits(
  p_request_id text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_credits integer,
  p_model text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.usage_events;
  v_balance integer;
  v_reserved integer;
  v_requested integer;
  v_charge integer;
  v_unpaid integer;
  v_available bigint;
  v_input_tokens integer;
  v_output_tokens integer;
begin
  select * into u
    from public.usage_events
   where request_id = p_request_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unknown_request');
  end if;
  if u.status <> 'reserved' then
    return jsonb_build_object(
      'ok', true,
      'already', u.status,
      'charged', u.credits_charged,
      'unpaid', u.unpaid_credits
    );
  end if;

  select credits, reserved
    into v_balance, v_reserved
    from public.profiles
   where user_id = u.user_id
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_profile');
  end if;

  v_requested := greatest(coalesce(p_credits, u.credits_charged), 0);
  v_available := greatest(v_balance::bigint - v_reserved::bigint + u.credits_charged::bigint, 0);
  v_charge := least(v_requested::bigint, u.credits_charged::bigint, v_available)::integer;
  v_unpaid := v_requested - v_charge;
  v_input_tokens := greatest(coalesce(p_input_tokens, 0), 0);
  v_output_tokens := greatest(coalesce(p_output_tokens, 0), 0);

  update public.profiles
     set reserved = greatest(reserved - u.credits_charged, 0),
         credits = credits - v_charge,
         updated_at = now()
   where user_id = u.user_id
   returning credits, reserved into v_balance, v_reserved;

  update public.usage_events
     set status = 'settled',
         input_tokens = v_input_tokens,
         output_tokens = v_output_tokens,
         credits_charged = v_charge,
         unpaid_credits = v_unpaid,
         model = p_model,
         settled_at = now()
   where id = u.id;

  if v_charge > 0 then
    insert into public.credit_ledger (user_id, delta, reason, ref, balance_after, meta)
    values (
      u.user_id,
      -v_charge,
      'usage',
      p_request_id,
      v_balance,
      jsonb_build_object(
        'input_tokens', v_input_tokens,
        'output_tokens', v_output_tokens,
        'model', p_model,
        'requested_credits', v_requested,
        'unpaid_credits', v_unpaid
      )
    )
    on conflict do nothing;
  end if;

  return jsonb_build_object(
    'ok', true,
    'requested', v_requested,
    'charged', v_charge,
    'unpaid', v_unpaid,
    'balance', v_balance,
    'available', greatest(v_balance::bigint - v_reserved::bigint, 0)
  );
end;
$$;

revoke all on function public.settle_credits(text, integer, integer, integer, text) from public, anon, authenticated;
grant execute on function public.settle_credits(text, integer, integer, integer, text) to service_role;
