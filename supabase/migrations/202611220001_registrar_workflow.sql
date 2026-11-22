-- Serialize seat claims on their course row, including reactivation and transfers.
create function public.check_enrollment_seat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  seat_limit integer;
  used integer;
begin
  if new.status <> 'Enrolled' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.status = 'Enrolled' and
      (old.student_id, old.course_id, old.semester_id) =
      (new.student_id, new.course_id, new.semester_id) then return new; end if;
  end if;
  perform 1 from public.students where id = new.student_id and status = 'Active' for share;
  if not found then raise exception 'Only active students can be enrolled'; end if;
  -- A row version also prevents stale snapshots from claiming a seat under repeatable read.
  update public.courses set capacity = capacity where id = new.course_id and is_active
    returning capacity into seat_limit;
  if not found then raise exception 'Only active courses can accept enrollment'; end if;
  select count(*) into used from public.enrollments
    where course_id = new.course_id and semester_id = new.semester_id
      and status = 'Enrolled' and id is distinct from new.id;
  if used >= seat_limit then raise exception 'Course full for the selected semester'; end if;
  return new;
end $$;

create trigger enforce_enrollment_seat before insert or update on public.enrollments
for each row execute function public.check_enrollment_seat();

create function public.check_capacity_reduction() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.enrollments where course_id = new.id and status = 'Enrolled'
             group by semester_id having count(*) > new.capacity) then
    raise exception 'Capacity cannot be lower than existing semester enrollment';
  end if;
  return new;
end $$;
create trigger enforce_capacity_reduction before update of capacity on public.courses
for each row when (new.capacity < old.capacity) execute function public.check_capacity_reduction();

drop policy "authenticated reads students" on public.students;
-- The existing staff policy retains full admin/registrar access. The view owner
-- can read base rows, so explicitly restrict both the audience and the columns.
create view public.student_roster with (security_barrier = true) as
select id, student_no, first_name, last_name, status from public.students
where public.current_role() in ('viewer','registrar','admin');
revoke all on public.student_roster from public, anon, authenticated;
grant select on public.student_roster to authenticated;

-- One snapshot across the whole term, independent of the REST row limit.
create function public.enrollment_overview() returns jsonb
language sql stable security invoker set search_path = public as $$
with term as (
  select s.id, s.name, jsonb_build_object('year_label', y.year_label) academic_years
  from semesters s join academic_years y on y.id = s.academic_year_id
  where s.is_active order by s.start_date desc, s.id desc limit 1
), current_records as (
  select e.* from enrollments e join term t on t.id = e.semester_id where e.status = 'Enrolled'
), course_counts as (
  select c.id, c.course_code, c.course_name, c.capacity, count(e.id) enrolled_count
  from courses c left join current_records e on e.course_id = c.id
  where c.is_active and exists(select 1 from term) group by c.id
), recent as (
  select e.id, e.enrolled_at, jsonb_build_object('last_name',s.last_name,'first_name',s.first_name) students,
    jsonb_build_object('course_code',c.course_code) courses
  from current_records e join students s on s.id=e.student_id join courses c on c.id=e.course_id
  order by e.enrolled_at desc,e.id desc limit 6
)
select jsonb_build_object('activeSemester',(select to_jsonb(t) from term t),
  'stats', jsonb_build_object('activeStudents',(select count(*) from students where status='Active'),
    'enrolledStudents',(select count(distinct student_id) from current_records),
    'enrollments',(select count(*) from current_records),
    'occupied',(select coalesce(sum(enrolled_count),0) from course_counts),
    'capacity',(select coalesce(sum(capacity),0) from course_counts),
    'available',(select coalesce(sum(greatest(0,capacity-enrolled_count)),0) from course_counts)),
  'courseCounts',coalesce((select jsonb_agg(to_jsonb(c) order by enrolled_count::numeric/capacity desc,course_code) from course_counts c),'[]'),
  'recentEnrollments',coalesce((select jsonb_agg(to_jsonb(r) order by enrolled_at desc,id desc) from recent r),'[]'));
$$;
revoke all on function public.enrollment_overview() from public, anon, authenticated;
grant execute on function public.enrollment_overview() to service_role;
