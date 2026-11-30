-- ============================================================================
-- SATHEE MITRA check-in without internet.
--
-- A selfie taken with no network is saved on the phone and sent when the
-- internet returns. Its check-in time is when it was taken; these columns
-- record when it actually reached the server, so the admin can see it was
-- sent later. Run once in Supabase -> SQL Editor. Safe to re-run.
-- Until it runs, check-ins still save (without the "sent later" note).
-- ============================================================================

alter table mitra_attendances add column if not exists arrival_sent_at   timestamptz;
alter table mitra_attendances add column if not exists departure_sent_at timestamptz;
