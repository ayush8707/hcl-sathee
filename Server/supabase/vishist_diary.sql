-- ============================================================================
-- SATHEE VISHIST teaching diary: what was taught in each session.
--
-- Each visit already has the subject and "topic taught"; these add the
-- chapter and any homework / test given. Shown on Progress and Analytics ->
-- SATHEE VISHIST -> Teaching diary.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

alter table vishist_attendances add column if not exists chapter  text;
alter table vishist_attendances add column if not exists homework text;
