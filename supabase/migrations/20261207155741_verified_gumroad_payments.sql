create table public.billing_products (
  plan_id text primary key references public.plans(id),
  checkout_url text not null check (checkout_url ~ '^https://[a-z0-9-]+[.]gumroad[.]com/l/[a-zA-Z0-9_-]+$'),
  checkout_enabled boolean not null default false
);

alter table public.billing_products enable row level security;
revoke all on public.billing_products from public, anon, authenticated;
grant select on public.billing_products to service_role;

create unique index plans_gumroad_product_unique on public.plans(gumroad_product_id)
  where gumroad_product_id is not null;

create table public.billing_checkout_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  email text not null,
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  sale_id text unique
);

create index billing_checkout_tickets_user_expiry on public.billing_checkout_tickets(user_id, expires_at);
alter table public.billing_checkout_tickets enable row level security;
revoke all on public.billing_checkout_tickets from public, anon, authenticated;
grant select on public.billing_checkout_tickets to service_role;

create table public.gumroad_payments (
  sale_id text primary key,
  subscription_id text not null,
  plan_id text not null references public.plans(id),
  user_id uuid,
  buyer_email text,
  amount_cents integer not null check (amount_cents > 0),
  retained_cents integer not null check (retained_cents between 0 and amount_cents),
  paid_at timestamptz not null,
  observed_at timestamptz not null,
  cancelled_at timestamptz,
  provider_status text not null check (provider_status in ('active', 'cancelled', 'ended', 'past_due')),
  state text not null check (state in ('paid', 'partial_refund', 'refunded', 'disputed')),
  entitlement integer not null check (entitlement >= 0),
  applied integer not null default 0 check (applied >= 0),
  revision integer not null default 0
);

create index gumroad_payments_subscription on public.gumroad_payments(subscription_id, paid_at desc, sale_id desc);
create index gumroad_payments_pending on public.gumroad_payments(buyer_email, paid_at) where user_id is null;
alter table public.gumroad_payments enable row level security;
revoke all on public.gumroad_payments from public, anon, authenticated;
grant select on public.gumroad_payments to service_role;

alter table public.subscriptions drop constraint subscriptions_status_check;
alter table public.subscriptions add constraint subscriptions_status_check
  check (status in ('active', 'cancelled', 'refunded', 'disputed', 'ended', 'past_due'));

create index subscriptions_billing_user on public.subscriptions(user_id, current_period_end desc);

create function public.get_billing_catalog()
returns table(id text, name text, price_usd_cents integer, credits integer, "interval" text, checkout_available boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.price_usd_cents, p.credits, p.interval,
         coalesce(b.checkout_enabled and p.gumroad_product_id is not null, false)
    from public.plans p
    left join public.billing_products b on b.plan_id = p.id
   where p.active
   order by p.sort;
$$;

create function public.create_billing_checkout(p_plan text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_email text;
  v_ticket uuid;
begin
  if v_user is null then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.billing_products b
      join public.plans p on p.id = b.plan_id
     where b.plan_id = p_plan and b.checkout_enabled and p.active and p.gumroad_product_id is not null
  ) then
    raise exception 'checkout_unavailable' using errcode = 'P0001';
  end if;

  select lower(email) into v_email from auth.users
   where id = v_user and email_confirmed_at is not null and is_anonymous = false;
  if v_email is null then
    raise exception 'verified_email_required' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('billing-checkout:' || v_user::text, 0));
  delete from public.billing_checkout_tickets where user_id = v_user and expires_at < now() - interval '7 days';

  select id into v_ticket from public.billing_checkout_tickets
   where user_id = v_user and plan_id = p_plan and email = v_email
     and expires_at > now() + interval '5 minutes' and sale_id is null
   order by expires_at desc limit 1;

  if v_ticket is null then
    insert into public.billing_checkout_tickets(user_id, plan_id, email)
    values (v_user, p_plan, v_email) returning id into v_ticket;
  end if;
  return v_ticket;
end;
$$;

create function public.apply_gumroad_payment(p_payment jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_sale text := p_payment->>'sale_id';
  v_subscription text := p_payment->>'subscription_id';
  v_paid timestamptz := (p_payment->>'paid_at')::timestamptz;
  v_seen timestamptz := (p_payment->>'observed_at')::timestamptz;
  v_cancelled timestamptz := (p_payment->>'cancelled_at')::timestamptz;
  v_state text := p_payment->>'state';
  v_cancelled_observation timestamptz;
  v_amount integer := (p_payment->>'amount_cents')::integer;
  v_retained integer := (p_payment->>'retained_cents')::integer;
  v_provider_status text := p_payment->>'provider_status';
  v_email text := lower(trim(p_payment->>'email'));
  v_ticket uuid := (p_payment->>'ticket')::uuid;
  v_plan public.plans;
  v_payment public.gumroad_payments;
  v_latest public.gumroad_payments;
  v_membership public.subscriptions;
  v_existing_owner uuid;
  v_owner uuid;
  v_credits integer;
  v_delta integer;
  v_result jsonb;
  v_status text;
  v_period_end timestamptz;
begin
  select * into v_plan from public.plans
   where gumroad_product_id = p_payment->>'product_id' and interval = 'month' and price_usd_cents > 0;
  if not found then
    return jsonb_build_object('status', 'unknown_product');
  end if;

  perform pg_advisory_xact_lock(hashtextextended('gumroad-subscription:' || v_subscription, 0));

  select * into v_payment from public.gumroad_payments where sale_id = v_sale for update;
  if found and (v_payment.subscription_id <> v_subscription or v_payment.plan_id <> v_plan.id) then
    raise exception 'conflicting_payment_identity';
  end if;

  if v_payment.observed_at > v_seen then
    return jsonb_build_object('status', 'stale');
  end if;

  if v_payment.state = 'refunded' then
    v_state := 'refunded';
    v_retained := 0;
  end if;

  select * into v_membership from public.subscriptions where gumroad_subscription_id = v_subscription;
  if found and v_membership.plan_id <> v_plan.id then
    raise exception 'conflicting_subscription_plan';
  end if;
  v_existing_owner := coalesce(v_membership.user_id, v_payment.user_id);
  if v_existing_owner is not null and not exists (select 1 from public.profiles where user_id = v_existing_owner) then
    return jsonb_build_object('status', 'owner_closed');
  end if;

  v_owner := v_existing_owner;
  if v_owner is null and v_ticket is not null then
    select t.user_id into v_owner
      from public.billing_checkout_tickets t
      join auth.users u on u.id = t.user_id
     where t.id = v_ticket and t.plan_id = v_plan.id and t.email = v_email
       and (t.sale_id is null or t.sale_id = v_sale)
       and v_paid between t.expires_at - interval '35 minutes' and t.expires_at
       and u.email_confirmed_at is not null and u.is_anonymous = false
     for update of t;

    if v_owner is not null then
      update public.billing_checkout_tickets set sale_id = v_sale where id = v_ticket;
    end if;
  end if;

  if v_owner is null and not coalesce((p_payment->>'renewal')::boolean, false) then
    select min(u.id::text)::uuid into v_owner
      from auth.users u
     where lower(u.email) = v_email and u.email_confirmed_at is not null and u.is_anonymous = false
    having count(*) = 1;
  end if;

  if v_owner is not null then
    insert into public.profiles(user_id, email, plan_id)
    select id, email, 'free' from auth.users where id = v_owner
    on conflict (user_id) do nothing;
    perform 1 from public.profiles where user_id = v_owner for update;
    if not found then
      raise exception 'wallet_missing';
    end if;
  end if;

  v_credits := coalesce(v_payment.entitlement, v_plan.credits);
  v_delta := case when v_owner is null or v_state in ('refunded', 'disputed') then 0 else floor(v_credits::numeric * v_retained / v_amount)::integer end
    - coalesce(v_payment.applied, 0);

  insert into public.gumroad_payments(
    sale_id, subscription_id, plan_id, user_id, buyer_email, amount_cents, retained_cents,
    paid_at, observed_at, cancelled_at, provider_status, state, entitlement, applied, revision
  ) values (
    v_sale, v_subscription, v_plan.id, v_owner, case when v_owner is null then v_email end,
    v_amount, v_retained,
    v_paid, v_seen, v_cancelled, v_provider_status, v_state, v_credits,
    coalesce(v_payment.applied, 0) + v_delta,
    coalesce(v_payment.revision, 0) + (v_delta <> 0)::integer
  )
  on conflict (sale_id) do update set
    user_id = excluded.user_id, buyer_email = excluded.buyer_email,
    observed_at = excluded.observed_at, cancelled_at = excluded.cancelled_at, provider_status = excluded.provider_status,
    state = excluded.state, retained_cents = excluded.retained_cents, applied = excluded.applied, revision = excluded.revision
  returning * into v_payment;

  if v_owner is null then
    return jsonb_build_object('status', 'pending_account');
  end if;

  if v_delta <> 0 then
    v_result := public.grant_credits(
      v_owner, v_delta, 'gumroad_payment', v_sale || ':' || v_payment.revision::text,
      jsonb_build_object('sale_id', v_sale, 'plan_id', v_plan.id, 'state', v_state));
    if v_result->>'ok' is distinct from 'true' or (v_result->>'granted')::integer is distinct from v_delta then
      raise exception 'credit_write_failed';
    end if;
  end if;

  select * into v_latest from public.gumroad_payments
   where subscription_id = v_subscription and user_id = v_owner
   order by paid_at desc, sale_id desc limit 1;

  select provider_status, cancelled_at into v_provider_status, v_cancelled_observation
    from public.gumroad_payments where subscription_id = v_subscription
   order by observed_at desc, sale_id desc limit 1;

  v_status := case when v_latest.state in ('refunded', 'disputed') then v_latest.state else v_provider_status end;
  v_period_end := coalesce(v_cancelled_observation, v_latest.paid_at + interval '1 month');
  insert into public.subscriptions(user_id, plan_id, gumroad_subscription_id, gumroad_sale_id, status, current_period_end, cancelled_at)
  values (v_owner, v_plan.id, v_subscription, v_latest.sale_id, v_status, v_period_end, v_cancelled_observation)
  on conflict (gumroad_subscription_id) where gumroad_subscription_id is not null do update
    set gumroad_sale_id = excluded.gumroad_sale_id, status = excluded.status,
        current_period_end = excluded.current_period_end, cancelled_at = excluded.cancelled_at, updated_at = now();

  select * into v_membership from public.subscriptions where user_id = v_owner
   order by (status in ('active', 'cancelled', 'past_due') and current_period_end > now()) desc,
            current_period_end desc nulls last, id limit 1;

  update public.profiles
     set plan_id = v_membership.plan_id,
         subscription_status = case when v_membership.status = 'ended' then 'cancelled' else v_membership.status end,
         current_period_end = v_membership.current_period_end, updated_at = now()
   where user_id = v_owner;

  return jsonb_build_object('status', 'applied', 'delta', v_delta);
end;
$$;

revoke all on function public.get_billing_catalog() from public, anon, authenticated;
grant execute on function public.get_billing_catalog() to anon, authenticated, service_role;
revoke all on function public.create_billing_checkout(text) from public, anon, authenticated;
grant execute on function public.create_billing_checkout(text) to authenticated;
revoke all on function public.apply_gumroad_payment(jsonb) from public, anon, authenticated;
grant execute on function public.apply_gumroad_payment(jsonb) to service_role;

update public.plans set gumroad_product_id = m.product_id
  from (values ('starter', 'JRwNtPP8qpc0xs9_qttjPw=='), ('plus', 'TiXkunqCz4bMcJ3qhzuLTQ=='), ('pro', 'JkuBMZMbtg5eZB5jvcqNUw=='))
       as m(plan_id, product_id)
 where plans.id = m.plan_id;

insert into public.billing_products(plan_id, checkout_url) values
  ('starter', 'https://eyamy.gumroad.com/l/rqqiax'),
  ('plus', 'https://eyamy.gumroad.com/l/sidfhn'),
  ('pro', 'https://eyamy.gumroad.com/l/dxpis');

create table public.welcome_credit_policy (
  singleton boolean primary key default true check (singleton),
  daily_credit_budget integer not null check (daily_credit_budget >= 0)
);

insert into public.welcome_credit_policy(daily_credit_budget) values (10000);
alter table public.welcome_credit_policy enable row level security;
revoke all on public.welcome_credit_policy from public, anon, authenticated;

create table public.welcome_credit_grants (
  user_id uuid primary key,
  device_key bytea not null unique check (octet_length(device_key) = 32),
  credits integer not null check (credits > 0),
  created_at timestamptz not null default now()
);

create index welcome_credit_grants_by_date on public.welcome_credit_grants(created_at);
alter table public.welcome_credit_grants enable row level security;
revoke all on public.welcome_credit_grants from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles(user_id, email, plan_id)
  values (new.id, new.email, 'free') on conflict (user_id) do nothing;
  return new;
end;
$$;

create function public.claim_welcome_credits(p_device_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_user uuid := auth.uid();
  v_device bytea;
  v_cost integer;
  v_budget integer;
  v_awarded bigint;
  v_grant jsonb;
begin
  if v_user is null or not exists (
    select 1 from auth.users where id = v_user and email_confirmed_at is not null and is_anonymous = false
  ) then
    raise exception 'verified_session_required' using errcode = '42501';
  end if;

  if p_device_key is null or p_device_key !~ '^[a-fA-F0-9]{64}$' then
    raise exception 'invalid_device_key' using errcode = '22023';
  end if;

  v_device := sha256(decode(p_device_key, 'hex'));
  perform pg_advisory_xact_lock(hashtextextended('nt-welcome-credit-budget', 0));

  if exists (select 1 from public.welcome_credit_grants where user_id = v_user or device_key = v_device)
    or exists (select 1 from public.credit_ledger where user_id = v_user and reason = 'signup_bonus') then
    return jsonb_build_object('status', 'already_claimed');
  end if;

  select credits into v_cost from public.plans where id = 'free' and active;
  select daily_credit_budget into v_budget from public.welcome_credit_policy where singleton;
  select coalesce(sum(credits), 0) into v_awarded from public.welcome_credit_grants where created_at >= date_trunc('day', now());
  if v_cost is null or v_cost < 1 or v_budget is null or v_awarded + v_cost > v_budget then
    return jsonb_build_object('status', 'temporarily_unavailable');
  end if;

  insert into public.welcome_credit_grants(user_id, device_key, credits) values (v_user, v_device, v_cost);
  v_grant := public.grant_credits(v_user, v_cost, 'signup_bonus', v_user::text);
  if v_grant->>'ok' is distinct from 'true' or (v_grant->>'granted')::integer is distinct from v_cost then
    raise exception 'welcome_credit_write_failed';
  end if;
  return jsonb_build_object('status', 'granted', 'credits', v_cost);
end;
$$;

revoke all on function public.claim_welcome_credits(text) from public, anon, authenticated;
grant execute on function public.claim_welcome_credits(text) to authenticated;
