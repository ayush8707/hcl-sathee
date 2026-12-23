-- ============================================================================
-- Kendra timings and early check-out reasons.
--
-- kendra_timings: each centre's opening and closing time ("HH:MM", India
-- time), set by the admin on Attendance Record -> SATHEE MITRA. A SATHEE
-- MITRA who checks in after opening is marked late; one who checks out before
-- closing must give a reason, which the admin sees before approving.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

create table if not exists kendra_timings (
  centre_key  text primary key,
  centre      text not null,
  open_time   text not null,
  close_time  text not null,
  updated_by  bigint,
  updated_at  timestamptz not null default now()
);
alter table kendra_timings enable row level security;

alter table mitra_attendances add column if not exists early_leave_reason text;
