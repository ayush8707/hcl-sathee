-- ============================================================================
-- One-time clean-up of tests created more than once (Dec 2026).
--
--  1. HCL Madhya Pradesh: tests named after a student (e.g. "RASHI MARKAM",
--     "TARUN BORKAR") are renamed "Weekly Test 1", so they become one test.
--  2. Everywhere: tests with the same name for the same course and centre
--     (ignoring capitals and spaces, e.g. "Mid assessment test" and
--     "Mid Assessment Test" in HCL Jharkhand) are merged into the oldest one.
--     Every student's marks are kept. If a student has marks for the same
--     subject in two copies, the most recently saved marks are kept.
--
-- Run once in Supabase -> SQL Editor -> Run. It is all-or-nothing: if any
-- step fails, nothing changes. Running it again does nothing more.
-- The result at the end lists the tests that remain at the three HCL Kendras.
-- ============================================================================

begin;

-- 1. MP tests named after a student of that course -> "Weekly Test 1".
update tests t
set name = 'Weekly Test 1', updated_at = now()
where (t.centre_key = 'HCLMADHYAPRADESH' or t.centre ilike '%madhya%')
  and exists (
    select 1 from students s
    where lower(regexp_replace(trim(s.name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(t.name), '\s+', ' ', 'g'))
      and upper(coalesce(s.course, '')) = upper(t.course)
  );

-- 2. Group tests that are the same test: same course, same centre, same name.
create temp table test_merge on commit drop as
with keyed as (
  select id,
         upper(course) as course_key,
         coalesce(nullif(centre_key, ''), upper(regexp_replace(coalesce(centre, ''), '[^A-Za-z]', '', 'g'))) as centre_k,
         lower(regexp_replace(trim(coalesce(name, '')), '\s+', ' ', 'g')) as name_k
  from tests
)
select id, min(id) over (partition by course_key, centre_k, name_k) as keep_id
from keyed
where name_k <> '';

delete from test_merge where id = keep_id;   -- only the copies are left

-- 2a. Same student + type + subject in more than one copy: keep the newest.
delete from test_subject_marks m
using (
  select m2.id,
         row_number() over (
           partition by coalesce(tm.keep_id, m2.test_id), m2.student_id, m2.test_type, m2.subject
           order by m2.updated_at desc, m2.id desc
         ) as rn
  from test_subject_marks m2
  left join test_merge tm on tm.id = m2.test_id
  where m2.test_id in (select id from test_merge union select keep_id from test_merge)
) ranked
where m.id = ranked.id and ranked.rn > 1;

-- 2b. Move the marks from the copies to the test that is kept.
update test_subject_marks m
set test_id = tm.keep_id, updated_at = now()
from test_merge tm
where m.test_id = tm.id;

-- 2c. Remove the now-empty copies.
delete from tests where id in (select id from test_merge);

commit;

-- What is left at the three HCL Kendras.
select t.centre as "Centre", t.course as "Course", t.name as "Test",
       count(distinct m.student_id) as "Students with marks"
from tests t
left join test_subject_marks m on m.test_id = t.id
where t.centre_key in ('HCLRAJASTHAN', 'HCLJHARKHAND', 'HCLMADHYAPRADESH')
   or t.centre ilike any (array['%rajas%', '%jharkhand%', '%madhya%'])
group by t.id, t.centre, t.course, t.name
order by t.centre, t.course, t.name;
