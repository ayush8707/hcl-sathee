-- ============================================================================
-- Have the SATHEE MITRAs of HCL Rajasthan, Jharkhand and Madhya Pradesh
-- uploaded test marks? Read-only: changes nothing.
-- Run in Supabase -> SQL Editor. Two result tables: run each part on its own
-- (select it, then Run), or run all and look at both results.
-- ============================================================================

-- Part 1: one row per Kendra and test type.
with kendra_students as (
  select id, course,
         case
           when centre ilike '%jharkhand%' then 'HCL Jharkhand'
           when centre ilike '%madhya%'    then 'HCL Madhya Pradesh'
           when centre ilike '%rajas%' or centre ilike '%rajath%' then 'HCL Rajasthan'
         end as kendra
  from students
  where centre not ilike '%barmer%' and centre not ilike 'sathee%'
),
kendras as (
  select kendra, count(*) as students from kendra_students where kendra is not null group by kendra
),
marks as (
  select ks.kendra, m.test_type, m.student_id, m.test_id, m.created_at, m.updated_at
  from test_subject_marks m
  join kendra_students ks on ks.id = m.student_id
  where ks.kendra is not null
)
select k.kendra                                        as "Kendra",
       k.students                                      as "Students",
       coalesce(t.type, '— no marks at all —')         as "Test type",
       coalesce(t.students_with_marks, 0)              as "Students with marks",
       coalesce(t.tests, 0)                            as "Tests",
       to_char(t.last_upload at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') as "Last upload (IST)",
       case
         when t.last_upload is null then 'NOT UPLOADED'
         when t.last_upload < now() - interval '14 days' then 'Nothing in last 14 days'
         else 'OK'
       end                                             as "Status"
from kendras k
left join (
  select kendra,
         case test_type when 'performance' then 'Weekly (performance)'
                        when 'pre-mid' then 'Monthly (pre-mid)'
                        when 'mid' then 'Mid' else test_type end as type,
         count(distinct student_id) as students_with_marks,
         count(distinct test_id)    as tests,
         max(greatest(created_at, updated_at)) as last_upload
  from marks group by kendra, test_type
) t on t.kendra = k.kendra
order by k.kendra, t.type;

-- Part 2: every test at these Kendras, newest first, and how many students
-- of that course have marks in it.
with kendra_students as (
  select id, course,
         case
           when centre ilike '%jharkhand%' then 'HCL Jharkhand'
           when centre ilike '%madhya%'    then 'HCL Madhya Pradesh'
           when centre ilike '%rajas%' or centre ilike '%rajath%' then 'HCL Rajasthan'
         end as kendra
  from students
  where centre not ilike '%barmer%' and centre not ilike 'sathee%'
)
select ks.kendra                                              as "Kendra",
       t.course                                               as "Course",
       t.name                                                 as "Test",
       case m.test_type when 'performance' then 'Weekly' when 'pre-mid' then 'Monthly' when 'mid' then 'Mid' else m.test_type end as "Type",
       count(distinct m.student_id)                           as "Students marked",
       (select count(*) from kendra_students x where x.kendra = ks.kendra and upper(x.course) = upper(t.course)) as "Students in course",
       to_char(max(m.updated_at) at time zone 'Asia/Kolkata', 'DD Mon YYYY') as "Last entry"
from test_subject_marks m
join kendra_students ks on ks.id = m.student_id and ks.kendra is not null
join tests t on t.id = m.test_id
group by ks.kendra, t.course, t.name, m.test_type, t.id
order by max(m.updated_at) desc;
