-- ============================================================================
-- SATHEE VISHIST session review: the admin approves a session (attendance and
-- what was taught) or sends it back to the SATHEE MITRA with a note to
-- correct. Once approved, only the admin can change it.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

alter table vishist_attendances add column if not exists review_note text;
alter table vishist_attendances add column if not exists reviewed_at timestamptz;
