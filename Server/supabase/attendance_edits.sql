-- ============================================================================
-- Class attendance changes. A SATHEE MITRA can correct a saved class (today
-- or the last 2 days; the admin any day). Every change is kept here (who,
-- when, which students from what to what) and shown to the admin on Progress
-- and Analytics -> Daily Attendance.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

create table if not exists class_attendance_edits (
  id              bigint generated always as identity primary key,
  centre          text,
  date            date not null,
  subject         text,
  time            text,
  edited_by       bigint,
  edited_by_name  text,
  changes         jsonb not null default '[]'::jsonb,
  to_absent       integer not null default 0,
  to_present      integer not null default 0,
  created_at      timestamptz not null default now()
);
create index if not exists idx_class_attendance_edits_date on class_attendance_edits (date);
alter table class_attendance_edits enable row level security;
