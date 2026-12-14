-- ============================================================================
-- One-time clean-up for SATHEE BARMER (Dec 2026): tests created one per
-- student with automatic names ("Test 12", "Test 13", ...) on the same day for
-- the same course are joined into one test (the oldest of them), so the
-- Kendra Report shows one test with every student's marks.
-- Every mark is kept; if a student has marks for the same subject in two of
-- them, the most recently saved marks are kept. Empty auto-named tests on
-- that day are removed. Tests with names you typed are not touched.
--
-- Run once in Supabase -> SQL Editor -> Run. All-or-nothing; re-running does
-- nothing more. The result lists Barmer's tests afterwards.
-- ============================================================================

begin;

create temp table barmer_merge on commit drop as
select id,
       min(id) over (partition by upper(course), test_date) as keep_id
from tests
where (centre_key = 'SATHEEBARMER' or centre ilike '%barmer%')
  and trim(name) ~* '^test\s*[0-9]+$';

delete from barmer_merge where id = keep_id;

-- Same student + type + subject in two of them: keep the newest.
delete from test_subject_marks m
using (
  select m2.id,
         row_number() over (
           partition by coalesce(bm.keep_id, m2.test_id), m2.student_id, m2.test_type, m2.subject
           order by m2.updated_at desc, m2.id desc
         ) as rn
  from test_subject_marks m2
  left join barmer_merge bm on bm.id = m2.test_id
  where m2.test_id in (select id from barmer_merge union select keep_id from barmer_merge)
) ranked
where m.id = ranked.id and ranked.rn > 1;

update test_subject_marks m
set test_id = bm.keep_id, updated_at = now()
from barmer_merge bm
where m.test_id = bm.id;

delete from tests where id in (select id from barmer_merge);

commit;

select t.name as "Test", t.course as "Course", t.test_date as "Date",
       count(distinct m.student_id) as "Students with marks"
from tests t
left join test_subject_marks m on m.test_id = t.id
where t.centre_key = 'SATHEEBARMER' or t.centre ilike '%barmer%'
group by t.id, t.name, t.course, t.test_date
order by t.test_date desc, t.course, t.name;
