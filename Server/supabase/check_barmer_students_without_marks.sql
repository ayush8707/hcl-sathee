-- Read-only: every SATHEE BARMER student, with how many tests they have
-- marks in and which ones. Students with 0 have no marks saved anywhere.
-- Run in Supabase -> SQL Editor. Changes nothing.
select s.name as "Student", s.course as "Student course",
       count(distinct m.test_id) as "Tests with marks",
       string_agg(distinct coalesce(t.name, '(test deleted)') || ' [' || coalesce(t.course, '?') || ']', ', ') filter (where m.test_id is not null) as "Tests"
from students s
left join test_subject_marks m on m.student_id = s.id
left join tests t on t.id = m.test_id
where s.centre ilike '%barmer%'
group by s.id, s.name, s.course
order by count(distinct m.test_id), s.name;
