-- ============================================================================
-- Students gone to their hometown (or away for another reason) for some days.
-- The SATHEE MITRA enters it; it counts once the admin approves. Those days
-- still count as absent in attendance %, but show as "gone home" (H) so the
-- reason is clear, and students not back by their return date are flagged.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- ============================================================================

create table if not exists student_leaves (
  id               bigint generated always as identity primary key,
  student_id       bigint not null,
  centre           text,
  from_date        date not null,
  to_date          date not null,
  reason           text not null,
  note             text,
  status           text not null default 'pending', -- pending | approved | rejected
  review_note      text,
  created_by       bigint,
  created_by_name  text,
  approved_by      bigint,
  approved_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists idx_student_leaves_student on student_leaves (student_id);
create index if not exists idx_student_leaves_dates on student_leaves (from_date, to_date);
alter table student_leaves enable row level security;
