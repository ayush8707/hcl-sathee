-- ============================================================================
-- Late check-out: a SATHEE MITRA who forgot to check out uploads that day's
-- check-out photo the next day (before checking in). It is marked late so the
-- admin sees it before approving.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

alter table mitra_attendances add column if not exists departure_late boolean not null default false;
