-- =============================================================================
-- NT Studio subscriptions & credits core
-- =============================================================================
-- Rules enforced here (never in the client):
--   * one signup bonus per account (100 credits, ledger-backed)
--   * balances only change through SECURITY DEFINER functions
--   * a request reserves credits first and settles afterwards
--   * stale reservations self-heal after 15 minutes
--   * every movement is written to an append-only ledger with idempotency refs
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Plan catalog (prices live in the database, not in the app binary)
-- ---------------------------------------------------------------------------
create table if not exists public.plans (
  id                text primary key,
  name              text not null,
  price_usd_cents   integer not null check (price_usd_cents >= 0),
  credits           integer not null check (credits >= 0),
  interval          text not null check (interval in ('free', 'month', 'year', 'one_time')),
  gumroad_product_id text,
  active            boolean not null default true,
  sort              integer not null default 0,
  created_at        timestamptz not null default now()
);

insert into public.plans (id, name, price_usd_cents, credits, interval, sort) values
  ('free',    'Free',    0,   100,  'free',  0),
  ('starter', 'Starter', 299, 1000, 'month', 1),
  ('plus',    'Plus',    599, 2500, 'month', 2),
  ('pro',     'Pro',     999, 5500, 'month', 3)
on conflict (id) do update set
  name = excluded.name,
  price_usd_cents = excluded.price_usd_cents,
  credits = excluded.credits,
  interval = excluded.interval,
  sort = excluded.sort;

-- ---------------------------------------------------------------------------
-- Wallet per user
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  email               text,
  -- may go negative only through a refund clawback; spending requires available > 0
  credits             integer not null default 0,
  reserved            integer not null default 0 check (reserved >= 0),
  plan_id             text references public.plans(id),
  subscription_status text not null default 'none'
                      check (subscription_status in ('none', 'active', 'past_due', 'cancelled', 'refunded', 'disputed')),
  current_period_end  timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists profiles_email_idx on public.profiles (lower(email));

-- ---------------------------------------------------------------------------
-- Append-only ledger: the audit trail and the idempotency guard
-- ---------------------------------------------------------------------------
create table if not exists public.credit_ledger (
  id            bigserial primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  delta         integer not null,
  reason        text not null,
  ref           text,
  balance_after integer not null,
  meta          jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

-- the same payment/usage event can never be applied twice
create unique index if not exists credit_ledger_idempotency
  on public.credit_ledger (user_id, reason, ref)
  where ref is not null;

create index if not exists credit_ledger_user_idx on public.credit_ledger (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Subscription state (mirrors Gumroad)
-- ---------------------------------------------------------------------------
create table if not exists public.subscriptions (
  id                     uuid primary key default gen_random_uuid(),
  user_id                uuid not null references auth.users(id) on delete cascade,
  plan_id                text not null references public.plans(id),
  gumroad_subscription_id text,
  gumroad_sale_id        text,
  status                 text not null default 'active'
                         check (status in ('active', 'cancelled', 'refunded', 'disputed', 'ended')),
  current_period_end     timestamptz,
  cancelled_at           timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create unique index if not exists subscriptions_gumroad_idx
  on public.subscriptions (gumroad_subscription_id)
  where gumroad_subscription_id is not null;

-- ---------------------------------------------------------------------------
-- Usage events: one row per model request (reservation + settlement)
-- ---------------------------------------------------------------------------
create table if not exists public.usage_events (
  id            bigserial primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  request_id    text not null unique,
  model         text,
  input_tokens  integer not null default 0,
  output_tokens integer not null default 0,
  credits_charged integer not null default 0,
  status        text not null default 'reserved'
                check (status in ('reserved', 'settled', 'released')),
  created_at    timestamptz not null default now(),
  settled_at    timestamptz
);

create index if not exists usage_events_user_idx on public.usage_events (user_id, created_at desc);
create index if not exists usage_events_reserved_idx on public.usage_events (status, created_at)
  where status = 'reserved';

-- ---------------------------------------------------------------------------
-- Raw Gumroad webhook events (idempotency at the edge)
-- ---------------------------------------------------------------------------
create table if not exists public.gumroad_events (
  id         text primary key,
  event      jsonb not null,
  status     text not null default 'processed'
             check (status in ('processed', 'orphan', 'ignored', 'failed')),
  note       text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Signup bonus: 100 credits, once per account
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, email, credits, plan_id)
  values (new.id, new.email, 100, 'free')
  on conflict (user_id) do nothing;

  insert into public.credit_ledger (user_id, delta, reason, ref, balance_after)
  values (new.id, 100, 'signup_bonus', new.id::text, 100)
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- grant_credits: the only way to add (or claw back) credits
-- ---------------------------------------------------------------------------
create or replace function public.grant_credits(
  p_user   uuid,
  p_amount integer,
  p_reason text,
  p_ref    text default null,
  p_meta   jsonb default '{}'::jsonb,
  p_cap    integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance integer;
  v_delta   integer;
begin
  if p_amount = 0 then
    return jsonb_build_object('ok', true, 'granted', 0);
  end if;

  if p_ref is not null and exists (
    select 1 from public.credit_ledger
    where user_id = p_user and reason = p_reason and ref = p_ref
  ) then
    return jsonb_build_object('ok', true, 'granted', 0, 'duplicate', true);
  end if;

  select credits into v_balance from public.profiles where user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'no_profile');
  end if;

  v_delta := p_amount;
  -- rollover ceiling: never let a renewal stack more than p_cap
  if p_cap is not null and p_amount > 0 and v_balance + p_amount > p_cap then
    v_delta := greatest(p_cap - v_balance, 0);
  end if;

  if v_delta = 0 then
    return jsonb_build_object('ok', true, 'granted', 0, 'balance', v_balance);
  end if;

  update public.profiles
     set credits = credits + v_delta, updated_at = now()
   where user_id = p_user
   returning credits into v_balance;

  insert into public.credit_ledger (user_id, delta, reason, ref, balance_after, meta)
  values (p_user, v_delta, p_reason, p_ref, v_balance, p_meta);

  return jsonb_build_object('ok', true, 'granted', v_delta, 'balance', v_balance);
end;
$$;

-- ---------------------------------------------------------------------------
-- reserve / settle / release
-- ---------------------------------------------------------------------------
create or replace function public.release_stale_reservations(p_user uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select id, user_id, credits_charged
      from public.usage_events
     where status = 'reserved'
       and created_at < now() - interval '15 minutes'
       and (p_user is null or user_id = p_user)
     for update skip locked
  loop
    update public.profiles
       set reserved = greatest(reserved - r.credits_charged, 0), updated_at = now()
     where user_id = r.user_id;
    update public.usage_events set status = 'released', settled_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;

create or replace function public.reserve_credits(p_user uuid, p_amount integer, p_request_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_available integer;
begin
  if p_amount < 0 then
    return jsonb_build_object('ok', false, 'error', 'bad_amount');
  end if;

  -- self-healing: abandoned requests never lock credits forever
  perform public.release_stale_reservations(p_user);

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

  insert into public.usage_events (user_id, request_id, credits_charged, status)
  values (p_user, p_request_id, p_amount, 'reserved');

  return jsonb_build_object('ok', true, 'reserved', p_amount, 'available', v_available - p_amount);
end;
$$;

create or replace function public.settle_credits(
  p_request_id   text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_credits      integer,
  p_model        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.usage_events;
  v_charge integer;
  v_balance integer;
begin
  select * into u from public.usage_events where request_id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unknown_request');
  end if;
  if u.status <> 'reserved' then
    return jsonb_build_object('ok', true, 'already', u.status);
  end if;

  -- never charge more than what was reserved for this request
  v_charge := greatest(least(coalesce(p_credits, u.credits_charged), u.credits_charged), 0);

  update public.profiles
     set reserved = greatest(reserved - u.credits_charged, 0),
         credits = credits - v_charge,
         updated_at = now()
   where user_id = u.user_id
   returning credits into v_balance;

  update public.usage_events
     set status = 'settled',
         input_tokens = coalesce(p_input_tokens, 0),
         output_tokens = coalesce(p_output_tokens, 0),
         credits_charged = v_charge,
         model = p_model,
         settled_at = now()
   where id = u.id;

  insert into public.credit_ledger (user_id, delta, reason, ref, balance_after, meta)
  values (u.user_id, -v_charge, 'usage', p_request_id, v_balance,
          jsonb_build_object('input_tokens', p_input_tokens, 'output_tokens', p_output_tokens, 'model', p_model))
  on conflict do nothing;

  return jsonb_build_object('ok', true, 'charged', v_charge, 'balance', v_balance);
end;
$$;

create or replace function public.release_credits(p_request_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u public.usage_events;
begin
  select * into u from public.usage_events where request_id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'unknown_request');
  end if;
  if u.status <> 'reserved' then
    return jsonb_build_object('ok', true, 'already', u.status);
  end if;

  update public.profiles
     set reserved = greatest(reserved - u.credits_charged, 0), updated_at = now()
   where user_id = u.user_id;

  update public.usage_events set status = 'released', settled_at = now() where id = u.id;

  return jsonb_build_object('ok', true, 'released', u.credits_charged);
end;
$$;

-- ---------------------------------------------------------------------------
-- Row level security: users can only READ their own rows. Writes are server-only.
-- ---------------------------------------------------------------------------
alter table public.plans        enable row level security;
alter table public.profiles     enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_events enable row level security;
alter table public.gumroad_events enable row level security;

drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select using (true);

drop policy if exists profiles_read_own on public.profiles;
create policy profiles_read_own on public.profiles for select using (auth.uid() = user_id);

drop policy if exists ledger_read_own on public.credit_ledger;
create policy ledger_read_own on public.credit_ledger for select using (auth.uid() = user_id);

drop policy if exists subscriptions_read_own on public.subscriptions;
create policy subscriptions_read_own on public.subscriptions for select using (auth.uid() = user_id);

drop policy if exists usage_read_own on public.usage_events;
create policy usage_read_own on public.usage_events for select using (auth.uid() = user_id);

-- explicit table grants (RLS still applies on top)
revoke all on public.plans, public.profiles, public.credit_ledger, public.subscriptions,
              public.usage_events, public.gumroad_events from anon, authenticated;

grant select on public.plans to anon, authenticated;
grant select on public.profiles, public.credit_ledger, public.subscriptions, public.usage_events to authenticated;

-- ---------------------------------------------------------------------------
-- Function grants: only the service role (edge functions) may move money
-- ---------------------------------------------------------------------------
revoke all on function public.grant_credits(uuid, integer, text, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.reserve_credits(uuid, integer, text) from public, anon, authenticated;
revoke all on function public.settle_credits(text, integer, integer, integer, text) from public, anon, authenticated;
revoke all on function public.release_credits(text) from public, anon, authenticated;
revoke all on function public.release_stale_reservations(uuid) from public, anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

grant execute on function public.grant_credits(uuid, integer, text, text, jsonb, integer) to service_role;
grant execute on function public.reserve_credits(uuid, integer, text) to service_role;
grant execute on function public.settle_credits(text, integer, integer, integer, text) to service_role;
grant execute on function public.release_credits(text) to service_role;
grant execute on function public.release_stale_reservations(uuid) to service_role;
