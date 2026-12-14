-- Read-only: WHERE are the marks of SATHEE BARMER students stored?
-- One row per test that has a mark for any Barmer student, showing the
-- test's own course, centre and date (the Kendra Report needs these to
-- match), and how many Barmer students have marks in it.
-- Run in Supabase -> SQL Editor. Changes nothing.
select t.id                         as "Test id",
       t.name                       as "Test",
       t.course                     as "Test course",
       t.centre_key                 as "Test centre key",
       t.test_date                  as "Test date",
       min(m.test_type)             as "Type",
       string_agg(distinct m.course, ', ')  as "Course on marks",
       string_agg(distinct m.centre, ', ')  as "Centre on marks",
       count(distinct m.student_id) as "Barmer students with marks",
       min(m.created_at)::date      as "First mark entered",
       max(m.created_at)::date      as "Last mark entered"
from test_subject_marks m
join students s on s.id = m.student_id
left join tests t on t.id = m.test_id
where s.centre ilike '%barmer%'
group by t.id, t.name, t.course, t.centre_key, t.test_date
order by max(m.created_at) desc;
