-- ============================================================================
-- Visit time for each SATHEE VISHIST (e.g. Mon–Wed, 4:45 – 5:45 PM).
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- Stored as "HH:MM-HH:MM" in 24-hour India time, e.g. '16:45-17:45'.
-- Empty means "any time that day", as before.
-- ============================================================================

alter table users add column if not exists visit_time text;

-- Check: every Vishist with their Kendra, days and time.
select name, centre, available_days, visit_time, subject
from users
where role = 'SATHEE VISHIST'
order by centre, name;
