create table if not exists public.user_chats (
  user_id    uuid not null references auth.users(id) on delete cascade,
  chat_id    text not null,
  title      text not null default '',
  updated_at timestamptz not null default now(),
  data       jsonb not null,
  primary key (user_id, chat_id)
);

create index if not exists user_chats_user_updated_idx
  on public.user_chats (user_id, updated_at desc);

alter table public.user_chats enable row level security;

drop policy if exists user_chats_read_own on public.user_chats;
create policy user_chats_read_own on public.user_chats
  for select using (auth.uid() = user_id);

drop policy if exists user_chats_insert_own on public.user_chats;
create policy user_chats_insert_own on public.user_chats
  for insert with check (auth.uid() = user_id);

drop policy if exists user_chats_update_own on public.user_chats;
create policy user_chats_update_own on public.user_chats
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists user_chats_delete_own on public.user_chats;
create policy user_chats_delete_own on public.user_chats
  for delete using (auth.uid() = user_id);

revoke all on public.user_chats from public, anon;
grant select, insert, update, delete on public.user_chats to authenticated;
grant all on public.user_chats to service_role;
