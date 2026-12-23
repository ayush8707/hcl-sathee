-- ============================================================================
-- Absent-student follow-up and "Left" status.
--
-- student_followups: each call a SATHEE MITRA (or admin) makes to an absent
-- student's family, with what they said. Shown on Progress and Analytics ->
-- Student Register.
-- students.status: "active" or "left". A student who has left is hidden from
-- the class attendance sheet and the register, so the centre's real
-- strength and attendance % show.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

create table if not exists student_followups (
  id               bigint generated always as identity primary key,
  student_id       bigint not null,
  centre           text,
  date             date not null,
  outcome          text not null,
  note             text,
  return_date      date,
  created_by       bigint,
  created_by_name  text,
  created_at       timestamptz not null default now()
);
create index if not exists idx_student_followups_student on student_followups (student_id);
create index if not exists idx_student_followups_date on student_followups (date);
alter table student_followups enable row level security;

alter table students add column if not exists status text not null default 'active';
alter table students add column if not exists left_reason text;
alter table students add column if not exists left_on date;
