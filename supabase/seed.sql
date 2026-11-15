insert into public.academic_years(year_label,is_active) values ('2026-2027',true);
insert into public.semesters(academic_year_id,name,start_date,end_date,is_active) select id,'1st Semester','2026-08-01','2026-12-20',true from public.academic_years where year_label='2026-2027';
insert into public.courses(course_code,course_name,units,capacity,description) values
('CS101','Introduction to Computing',3,40,'Foundations of computing systems and digital literacy.'),
('CS102','Computer Programming 1',3,35,'Programming fundamentals and problem solving.'),
('MATH101','Mathematics in the Modern World',3,45,'Contemporary applications of mathematics.'),
('ENG101','Purposive Communication',3,40,'Academic and professional communication.'),
('PE101','Physical Education 1',2,50,'Fitness, wellness, and movement fundamentals.');
-- Create the first account in Supabase Authentication, then promote it once:
-- update public.profiles set role='admin' where email='your-admin@example.com';
