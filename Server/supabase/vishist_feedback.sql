-- ============================================================================
-- SATHEE VISHIST session feedback: after a session the SATHEE MITRA rates
-- "Did the students understand?" from 1 (not at all) to 5 (very well), with
-- an optional comment. Shown in the teaching diary and the register.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

alter table vishist_attendances add column if not exists rating smallint;
alter table vishist_attendances add column if not exists feedback text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vishist_attendances_rating_range') then
    alter table vishist_attendances add constraint vishist_attendances_rating_range check (rating is null or rating between 1 and 5);
  end if;
end $$;
