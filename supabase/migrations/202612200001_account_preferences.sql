begin;

create table if not exists public.bi_account_preferences (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  updated_at timestamptz not null default now(),
  roster jsonb check (
    roster is null or (
      jsonb_typeof(roster) = 'object' and
      octet_length(roster::text) <= 262144
    )
  ),
  shops jsonb check (
    shops is null or (
      jsonb_typeof(shops) = 'array' and
      octet_length(shops::text) <= 262144
    )
  )
);

alter table public.bi_account_preferences enable row level security;
revoke all on public.bi_account_preferences from public, anon, authenticated;
grant select, insert, update on public.bi_account_preferences to authenticated;

drop policy if exists "Users read their own preferences" on public.bi_account_preferences;
create policy "Users read their own preferences" on public.bi_account_preferences
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Users insert their own preferences" on public.bi_account_preferences;
create policy "Users insert their own preferences" on public.bi_account_preferences
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "Users update their own preferences" on public.bi_account_preferences;
create policy "Users update their own preferences" on public.bi_account_preferences
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

commit;
