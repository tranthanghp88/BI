begin;

alter table public.bi_scan_reports
  alter column expires_at set default (now() + interval '60 days');

update public.bi_scan_reports
  set expires_at = greatest(expires_at, created_at + interval '60 days')
  where expires_at > now();

commit;
