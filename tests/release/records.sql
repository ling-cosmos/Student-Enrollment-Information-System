insert into auth.users(id,email) values
 ('00000000-1111-4000-8000-000000000001','registrar@example.test'),
 ('00000000-1111-4000-8000-000000000002','viewer@example.test');
update profiles set role='registrar' where username='registrar';
insert into academic_years(year_label,is_active) values ('Release fixture',true);
insert into semesters(academic_year_id,name,start_date,end_date,is_active)
 values(1,'Fixture semester','2026-01-01','2026-06-30',true);
insert into students(student_no,first_name,last_name,email,phone)
 select 'FIX-'||i,'Student','Fixture '||i,i||'@example.test','000' from generate_series(1,4) i;
insert into courses(course_code,course_name,capacity) values ('LAST','Final seat',1);
insert into courses(course_code,course_name,capacity)
 select 'BIG-'||i,'Larger course '||i,10 from generate_series(1,6) i;
insert into enrollments(student_id,course_id,semester_id)
 select s,c,1 from generate_series(1,2) s cross join generate_series(2,7) c;
