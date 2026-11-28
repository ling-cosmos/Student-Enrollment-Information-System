alter table public.profiles add column student_id bigint unique references public.students(id),
  add constraint verified_student_link check ((role = 'student') = (student_id is not null));

-- Only the Auth admin API can write app metadata. Never trust a self-selected role.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  assigned_role public.user_role := coalesce(new.raw_app_meta_data->>'seis_role','viewer')::public.user_role;
  linked_id bigint;
begin
  if assigned_role = 'student' then
    select id into strict linked_id from students
      where student_no = new.raw_app_meta_data->>'student_no' and lower(email)=lower(new.email);
  end if;
  insert into profiles(id,username,full_name,email,role,student_id)
  values(new.id,coalesce(new.raw_user_meta_data->>'username',split_part(new.email,'@',1)),
    coalesce(new.raw_user_meta_data->>'full_name',split_part(new.email,'@',1)),new.email,assigned_role,linked_id);
  return new;
end $$;

alter table public.semesters add column requests_open date, add column requests_close date,
  add check(requests_open <= requests_close);

create table public.enrollment_requests (
  id bigint generated always as identity primary key,
  student_id bigint not null references public.students,
  course_id bigint not null references public.courses,
  semester_id bigint not null references public.semesters,
  status text not null default 'Pending' check(status in ('Pending','Approved','Returned')),
  reason text, created_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles, reviewed_at timestamptz
);
create unique index one_pending_request on public.enrollment_requests(student_id,course_id,semester_id) where status='Pending';
alter table public.enrollment_requests enable row level security;
revoke all on public.enrollment_requests from public,anon,authenticated;
grant select on public.enrollment_requests to authenticated;

create function public.my_student_id() returns bigint language sql stable security definer set search_path = '' as $$
  select student_id from public.profiles where id=auth.uid() and is_active and role='student'
$$;
drop policy "authenticated reads enrollments" on public.enrollments;
create policy "student reads own enrollments" on public.enrollments for select to authenticated using(student_id=public.my_student_id());
create policy "student reads own record" on public.students for select to authenticated using(id=public.my_student_id());
create policy "requests by role" on public.enrollment_requests for select to authenticated
  using(public.current_role() in ('registrar','admin') or student_id=public.my_student_id());
revoke select on public.student_roster from authenticated;

create function public.request_course(selected_course bigint, selected_term bigint) returns void
language plpgsql security definer set search_path = public as $$
declare
  student bigint := public.my_student_id();
  term semesters%rowtype;
  today date := (now() at time zone 'Asia/Manila')::date;
begin
  if student is null then raise exception 'A linked student account is required'; end if;
  select * into term from semesters where is_active order by start_date desc,id desc limit 1 for share;
  if term.id is null or term.id is distinct from selected_term or today < term.requests_open or today > term.requests_close then
    raise exception 'Enrollment requests are closed for this semester';
  end if;
  perform 1 from students where id=student and status='Active' for share;
  if not found then raise exception 'Your student record must be active'; end if;
  perform 1 from courses where id=selected_course and is_active for share;
  if not found then raise exception 'Choose an active course'; end if;
  if exists(select from enrollments where student_id=student and course_id=selected_course and semester_id=term.id and status <> 'Dropped')
    then raise exception 'This course is already on your record'; end if;
  insert into enrollment_requests(student_id,course_id,semester_id) values(student,selected_course,term.id);
exception when unique_violation then raise exception 'A request for this course is already pending';
end $$;

create function public.review_request(request_id bigint, decision text, return_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r enrollment_requests%rowtype;
begin
  if public.current_role() is null or public.current_role() not in ('admin','registrar') then raise exception 'Staff access required'; end if;
  select * into strict r from enrollment_requests where id=request_id for update;
  if r.status <> 'Pending' then raise exception 'Request already reviewed'; end if;
  if decision='Approved' then
    perform 1 from semesters where id=r.semester_id and is_active for share;
    if not found then raise exception 'This semester is no longer active'; end if;
    -- Reactivation also goes through the existing, serialized capacity trigger.
    update enrollments set status='Enrolled',dropped_at=null,enrolled_at=now()
      where student_id=r.student_id and course_id=r.course_id and semester_id=r.semester_id and status='Dropped';
    if not found then
      insert into enrollments(student_id,course_id,semester_id) values(r.student_id,r.course_id,r.semester_id);
    end if;
  elsif decision='Returned' then
    if nullif(trim(return_reason),'') is null then raise exception 'Give a reason for returning the request'; end if;
  else raise exception 'Choose Approve or Return';
  end if;
  update enrollment_requests set status=decision,reviewed_at=now(),reviewed_by=auth.uid(),
    reason=case when decision='Returned' then trim(return_reason) end where id=r.id;
exception when unique_violation then raise exception 'The student already has this enrollment';
end $$;
revoke all on function public.request_course(bigint,bigint), public.review_request(bigint,text,text) from public,anon;
grant execute on function public.request_course(bigint,bigint), public.review_request(bigint,text,text) to authenticated;

create table public.account_changes (
  id bigint generated always as identity primary key,
  account_name text not null, changed_by uuid, changed_at timestamptz not null default now(),
  old_role public.user_role, new_role public.user_role not null, active boolean not null
);
alter table public.account_changes enable row level security;
revoke all on public.account_changes from public,anon,authenticated;
grant select on public.account_changes to authenticated;
create policy "admin reads account log" on public.account_changes for select to authenticated using(public.current_role()='admin');
create function public.record_account_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if (new.role,new.is_active,new.student_id) is not distinct from (old.role,old.is_active,old.student_id) then return new; end if;
  end if;
  insert into public.account_changes(account_name,changed_by,old_role,new_role,active)
    values(new.username,auth.uid(),old.role,new.role,new.is_active);
  return new;
end $$;
create trigger log_profile_changes after insert or update on public.profiles for each row execute function public.record_account_change();
