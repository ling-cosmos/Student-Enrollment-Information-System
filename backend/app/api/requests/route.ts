import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  try {
    const { auth, profile } = await apiUser(request, ["student", "registrar", "admin"]);
    const requests = auth.from("enrollment_requests")
      .select("id,status,reason,created_at,reviewed_at,reviewed_by,courses(course_code,course_name),semesters(name,academic_years(year_label)),students(student_no,first_name,last_name)")
      .order("created_at", { ascending: false });
    const result = await requests;
    if (result.error) throw result.error;
    if (profile.role !== "student") return Response.json({requests: result.data});
    const [courses, term, history] = await Promise.all([
      auth.from("courses").select("id,course_code,course_name").eq("is_active",true).order("course_code"),
      auth.from("semesters").select("id,name,requests_open,requests_close,academic_years(year_label)").eq("is_active",true)
        .order("start_date",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle(),
      auth.from("enrollments").select("id,status,courses(course_code,course_name),semesters(name,academic_years(year_label))").order("enrolled_at",{ascending:false})
    ]);
    for (const row of [courses, term, history]) if (row.error) throw row.error;
    return Response.json({requests: result.data, courses:courses.data, term:term.data, history:history.data});
  } catch (error) { return apiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const {auth} = await apiUser(request, ["student"]);
    const body = await request.json();
    const {error} = await auth.rpc("request_course",{selected_course:body.course_id,selected_term:body.semester_id});
    if (error) throw error;
    return Response.json({ok:true},{status:201});
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const {auth} = await apiUser(request, ["admin","registrar"]);
    const body = await request.json();
    const {error} = await auth.rpc("review_request",{request_id:body.id,decision:body.decision,return_reason:body.reason || null});
    if (error) throw error;
    return Response.json({ok:true});
  } catch (error) { return apiError(error); }
}
