begin;

create extension if not exists pg_cron with schema pg_catalog;

create table public.bi_scan_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '720 hours'),
  shop text not null check (char_length(shop) between 1 and 200),
  period text not null check (char_length(period) <= 100),
  report_date date not null,
  snapshot jsonb not null check (
    jsonb_typeof(snapshot) = 'object' and
    snapshot->>'version' = '1' and
    octet_length(snapshot::text) <= 1048576
  )
);

create index bi_scan_reports_owner_latest on public.bi_scan_reports(owner_id, created_at desc, id desc);
create index bi_scan_reports_expiry on public.bi_scan_reports(expires_at);

alter table public.bi_scan_reports enable row level security;
revoke all on public.bi_scan_reports from public, anon, authenticated;
grant select on public.bi_scan_reports to authenticated;
grant insert (shop, period, report_date, snapshot) on public.bi_scan_reports to authenticated;

create policy "Users read their active reports" on public.bi_scan_reports for select to authenticated
  using (owner_id = (select auth.uid()) and expires_at > now());

create policy "Users save their own reports" on public.bi_scan_reports for insert to authenticated
  with check (owner_id = (select auth.uid()));

select cron.schedule(
  'bi-purge-expired-scan-reports',
  '*/15 * * * *',
  $job$ delete from public.bi_scan_reports where expires_at <= now(); $job$
);

commit;
