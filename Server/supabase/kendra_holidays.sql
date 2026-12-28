-- ============================================================================
-- Kendra holidays. Attendance % counts every working day (every day except
-- Sundays and these holidays), so a day the Kendra was open but nobody took
-- attendance shows up instead of disappearing. centre_key 'ALL' = a holiday
-- for every centre (e.g. Diwali); otherwise the centre's key (e.g.
-- SATHEEBARMER). Added by the admin on Progress and Analytics.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

create table if not exists kendra_holidays (
  id          bigint generated always as identity primary key,
  centre_key  text not null,
  centre      text,
  date        date not null,
  name        text not null,
  created_by  bigint,
  created_at  timestamptz not null default now(),
  unique (centre_key, date)
);
create index if not exists idx_kendra_holidays_date on kendra_holidays (date);
alter table kendra_holidays enable row level security;
