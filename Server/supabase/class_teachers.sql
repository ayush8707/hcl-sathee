-- ============================================================================
-- Month timetables and teacher attendance per class.
--
-- 1. timetables.weeks: a month timetable keeps each week's dates and classes
--    (e.g. the Ghatshila December schedule with 5 different weeks).
-- 2. vishist_attendances: a visiting teacher named in the timetable ("SHYAM
--    SIR") is marked per class (date + time slot) from the class card. The
--    teacher may not be added as a SATHEE Vishist yet, so the user link is
--    optional and the timetable name is kept.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

alter table timetables add column if not exists weeks jsonb;

alter table vishist_attendances alter column vishist_user_id drop not null;
alter table vishist_attendances add column if not exists time_slot    text;
alter table vishist_attendances add column if not exists teacher_name text;
