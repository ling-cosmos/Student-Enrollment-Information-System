import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  try {
    const { admin } = await apiUser(request);
    const [{ data: students }, { data: courses }, { data: semesters }, { data: enrollments }] = await Promise.all([
      admin.from("students").select("id,student_no,first_name,last_name,status,created_at").order("created_at", { ascending: false }),
      admin.from("courses").select("*").eq("is_active", true),
      admin.from("semesters").select("*,academic_years(year_label)").order("start_date", { ascending: false }),
      admin.from("enrollments").select("*,students(id,first_name,last_name),courses(course_code,course_name,capacity)").order("enrolled_at", { ascending: false }),
    ]);
    const active = semesters?.find(s => s.is_active) || semesters?.[0];
    const current = (enrollments || []).filter(e => e.semester_id === active?.id && e.status === "Enrolled");
    const capacity = (courses || []).reduce((sum, course) => sum + course.capacity, 0);
    const occupied = current.length;
    const courseCounts = (courses || []).map(course => ({ ...course, enrolled_count: current.filter(e => e.course_id === course.id).length })).sort((a,b) => b.enrolled_count-a.enrolled_count);
    return Response.json({ stats: { students: students?.length || 0, activeStudents: students?.filter(s => s.status === "Active").length || 0, courses: courses?.length || 0, enrollments: current.length, capacity, occupied }, activeSemester: active, semesters, recentStudents: students?.slice(0,8), recentEnrollments: current.slice(0,6), courseCounts: courseCounts.slice(0,6) });
  } catch (error) { return apiError(error); }
}
