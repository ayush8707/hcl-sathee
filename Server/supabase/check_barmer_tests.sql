-- Read-only: every SATHEE BARMER test with the students who have marks in it.
-- Run in Supabase -> SQL Editor. Changes nothing.
select t.name as "Test", t.course as "Course", t.test_date as "Date",
       coalesce(min(m.test_type), '-') as "Type",
       count(distinct m.student_id) as "Students with marks",
       string_agg(distinct s.name, ', ') as "Students"
from tests t
left join test_subject_marks m on m.test_id = t.id
left join students s on s.id = m.student_id
where t.centre_key = 'SATHEEBARMER' or t.centre ilike '%barmer%'
group by t.id, t.name, t.course, t.test_date
order by t.test_date desc, t.course, t.name;
