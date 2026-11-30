-- ============================================================================
-- Give imported students a proper Student ID.
--
-- Students added from an Excel sheet with a plain number as their Student ID
-- ("5", "19", "75") show that number instead of an ID like RJ-JU-005. This
-- gives each of them the next ID of their Kendra, continuing the same counter
-- "Add Student" uses (so no ID is ever repeated), oldest student first, and
-- keeps their old number as their Roll / Enrollment No.
--
-- Run once in Supabase -> SQL Editor. Safe to re-run (nothing left to change).
-- Nothing is deleted. The last result lists students who may have been added
-- twice (same name and phone at the same centre) for you to check by hand.
-- ============================================================================

-- 1. Which Kendra ID each centre has (same rule as the server).
drop table if exists kendra_ids, centre_kendra, kendra_start, renumber;
create temporary table kendra_ids (kendra_id text primary key, prefix text not null);
insert into kendra_ids values
  ('RJ-JU-01', 'RJ-JU'),
  ('JH-EM-01', 'JH-EM'),
  ('MP-BT-01', 'MP-BT'),
  ('RJ-BA-01', 'RJ-BA'),
  ('AR-PE-01', 'AR-PE'),
  ('DL-SE-01', 'DL-SE'),
  ('JK-JU-01', 'JK-JU'),
  ('JK-SR-01', 'JK-SR'),
  ('MP-DR-01', 'MP-DR'),
  ('NL-DR-01', 'NL-DR'),
  ('NL-KA-01', 'NL-KA'),
  ('OR-SA-01', 'OR-SA'),
  ('TN-EE-01', 'TN-EE-01'),
  ('TN-EE-02', 'TN-EE-02'),
  ('TN-EE-03', 'TN-EE-03'),
  ('TN-EE-04', 'TN-EE-04'),
  ('TN-EE-05', 'TN-EE-05'),
  ('TL-RY-01', 'TL-RY'),
  ('UP-KP-01', 'UP-KP'),
  ('UK-DN-01', 'UK-DN'),
  ('UK-UR-01', 'UK-UR');

create temporary table centre_kendra as
select centre, kendra_id from (
  select distinct centre,
    case
      when key like '%BARMER%' then 'RJ-BA-01'
      when key = 'SATHEEITANAGAR' then 'AR-PE-01'
      when key = 'SATHEESOUTHEASTDELHI' then 'DL-SE-01'
      when key = 'SATHEEJAMMU' then 'JK-JU-01'
      when key = 'SATHEESRINAGAR' then 'JK-SR-01'
      when key = 'SATHEEDHAR' then 'MP-DR-01'
      when key = 'SATHEEDIMAPUR' then 'NL-DR-01'
      when key = 'SATHEEKOHIMA' then 'NL-KA-01'
      when key = 'SATHEESAMBALPUR' then 'OR-SA-01'
      when key = 'SATHEEERODEI' then 'TN-EE-01'
      when key = 'SATHEEERODEII' then 'TN-EE-02'
      when key = 'SATHEEERODEIII' then 'TN-EE-03'
      when key = 'SATHEEERODEIV' then 'TN-EE-04'
      when key = 'SATHEEERODEV' then 'TN-EE-05'
      when key = 'SATHEERANGAREDDY' then 'TL-RY-01'
      when key = 'SATHEEKANPURNAGAR' then 'UP-KP-01'
      when key = 'SATHEEDEHRADUN' then 'UK-DN-01'
      when key = 'SATHEEUDHAMSINGHNAGAR' then 'UK-UR-01'
      when key like 'SATHEE%' then null
      when key like '%RAJASTHAN%' or key like '%RAJATHAN%' then 'RJ-JU-01'
      when key like '%JHARKHAND%' then 'JH-EM-01'
      when key like '%MADHYAPRADESH%' then 'MP-BT-01'
    end as kendra_id
  from (
    select distinct centre, upper(regexp_replace(coalesce(centre, ''), '[^A-Za-z]', '', 'g')) as key
    from students
  ) c
) m
where kendra_id is not null;

-- 2. Where each Kendra's numbering continues from: its counter, or the
--    highest ID already in use if that is higher (never reuse an ID).
create temporary table kendra_start as
select k.kendra_id,
       greatest(
         coalesce((select value from student_id_counters c where c.kendra_id = k.kendra_id), 0),
         coalesce((
           select max(substring(s.student_id from length(k.prefix) + 2)::int)
           from students s
           where s.student_id ~ ('^' || k.prefix || '-[0-9]+$')
         ), 0)
       ) as start_value
from kendra_ids k;

-- 3. Students whose ID is just a number, numbered after that start.
create temporary table renumber as
select s.id,
       btrim(s.student_id) as old_number,
       k.prefix || '-' || lpad(
         (ks.start_value + row_number() over (partition by ck.kendra_id order by s.created_at, s.id))::text,
         3, '0') as new_id,
       ck.kendra_id
from students s
join centre_kendra ck on ck.centre is not distinct from s.centre
join kendra_ids k on k.kendra_id = ck.kendra_id
join kendra_start ks on ks.kendra_id = ck.kendra_id
where s.student_id ~ '^\s*[0-9]+\s*$';

-- 4. Change them: new ID, old number kept as Roll / Enrollment No.
update students s
set student_id = r.new_id,
    enrollment_no = case
      when coalesce(btrim(s.enrollment_no), '') = '' or s.enrollment_no like 'ENR%' then r.old_number
      else s.enrollment_no
    end
from renumber r
where s.id = r.id;

-- 5. Move each counter past the IDs just given out.
insert into student_id_counters (kendra_id, value)
select r.kendra_id, max(ks.start_value) + count(*)
from renumber r
join kendra_start ks on ks.kendra_id = r.kendra_id
group by r.kendra_id
on conflict (kendra_id) do update set value = excluded.value;

-- 6. What changed.
select s.name, s.centre, r.old_number as old_id, s.student_id as new_id, s.enrollment_no as roll_no
from renumber r join students s on s.id = r.id
order by s.centre, s.student_id;

-- 7. Possible duplicates to check by hand (nothing is deleted).
select lower(btrim(name)) as name, phone, centre, count(*) as copies,
       string_agg(coalesce(student_id, '-'), ', ' order by created_at) as student_ids
from students
group by lower(btrim(name)), phone, centre
having count(*) > 1
order by centre, name;
