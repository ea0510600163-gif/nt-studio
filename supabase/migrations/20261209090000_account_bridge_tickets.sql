create table public.account_bridge_tickets (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create index account_bridge_tickets_expires_idx on public.account_bridge_tickets(expires_at);

alter table public.account_bridge_tickets enable row level security;

revoke all on public.account_bridge_tickets from public, anon, authenticated;
grant select, insert, update, delete on public.account_bridge_tickets to service_role;

create function public.create_account_bridge_ticket()
returns text
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_user uuid := auth.uid();
  v_token text;
begin
  if v_user is null or not exists (
    select 1 from auth.users where id = v_user and email_confirmed_at is not null and is_anonymous = false
  ) then
    raise exception 'verified_email_required' using errcode = '42501';
  end if;
  delete from public.account_bridge_tickets where user_id = v_user and (consumed_at is not null or expires_at < now() - interval '1 day');
  v_token := encode(gen_random_bytes(32), 'hex');
  insert into public.account_bridge_tickets(token_hash, user_id, expires_at)
  values (encode(sha256(convert_to(v_token, 'utf8')), 'hex'), v_user, now() + interval '2 minutes');
  return v_token;
end;
$$;

revoke all on function public.create_account_bridge_ticket() from public, anon, authenticated;
grant execute on function public.create_account_bridge_ticket() to authenticated;
