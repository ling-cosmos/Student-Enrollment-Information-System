grant select on public.student_roster to authenticated;

create policy "viewer reads enrollment history" on public.enrollments
for select to authenticated using (public.current_role() = 'viewer');

drop policy "staff manages courses" on public.courses;
create policy "admin manages courses" on public.courses for all to authenticated
using (public.current_role() = 'admin') with check (public.current_role() = 'admin');
create policy "registrar updates courses" on public.courses for update to authenticated
using (public.current_role() = 'registrar') with check (public.current_role() = 'registrar');

create table public.grades (
  enrollment_id bigint primary key references public.enrollments(id) on delete cascade,
  grade text not null check (length(trim(grade)) between 1 and 32)
);
alter table public.grades enable row level security;
revoke all on public.grades from public, anon, authenticated;
grant select, insert, update, delete on public.grades to authenticated;
create policy "staff manages grades" on public.grades for all to authenticated
using (public.current_role() in ('admin','registrar'))
with check (public.current_role() in ('admin','registrar'));
create policy "students read own grades" on public.grades for select to authenticated
using (exists (select 1 from public.enrollments e where e.id = enrollment_id
  and e.student_id = public.my_student_id()));

-- Count in PostgreSQL so reports cover records beyond the REST page limit.
create view public.student_status_totals with (security_invoker = true) as
select status, count(*) as total from public.student_roster group by status;
create view public.enrollment_status_totals with (security_invoker = true) as
select status, count(*) as total from public.enrollments
where public.current_role() in ('admin','registrar','viewer') group by status;
grant select on public.student_status_totals, public.enrollment_status_totals to authenticated;

-- Table-wide operations do not evaluate row policies.
revoke truncate on public.students, public.enrollments, public.courses,
  public.profiles, public.academic_years, public.semesters, public.grades,
  public.account_changes, public.enrollment_requests from public, anon, authenticated;
