import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

function enrollmentError(error: {message:string; code:string}) {
  if (error.message === "Course full for the selected semester")
    return Response.json({error:error.message},{status:409});
  if (error.code === "23505")
    return Response.json({error:"This student already has an enrollment record for this course and semester"},{status:409});
  return apiError(new Error(error.message));
}

export async function GET(request: NextRequest) {
  try {
    const {auth,profile} = await apiUser(request, ["admin","registrar","viewer"]);
    const params = request.nextUrl.searchParams;
    let query = auth.from("enrollments").select("*,students(id,student_no,first_name,last_name),courses(id,course_code,course_name,capacity,units),semesters(id,name,academic_years(year_label))");
    for (const [param,column] of [["semester","semester_id"],["course","course_id"],["student","student_id"]]) {
      if (params.has(param)) {
        const id = Number(params.get(param));
        if (!Number.isInteger(id) || id < 1) throw new Error("Invalid roster filter");
        query = query.eq(column,id);
      }
    }
    if (params.has("status")) query = query.eq("status",params.get("status"));
    const {data,error} = await query.order("enrolled_at",{ascending:false});
    if (error) return enrollmentError(error);
    if (profile.role === "viewer" && data?.length) {
      const roster = await auth.from("student_roster").select("id,student_no,first_name,last_name").in("id", [...new Set(data.map(row => row.student_id))]);
      if (roster.error) throw roster.error;
      const names = new Map(roster.data.map(row => [row.id,row]));
      return Response.json(data.map(row => ({...row,students:names.get(row.student_id)})));
    }
    return Response.json(data);
  } catch (error) { return apiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const {auth} = await apiUser(request,["admin","registrar"]);
    const body = await request.json();
    const studentId = Number(body.student_id), courseId = Number(body.course_id), semesterId = Number(body.semester_id);
    if (![studentId,courseId,semesterId].every(value => Number.isInteger(value) && value > 0))
      throw new Error("Select a valid student, course, and semester");
    const {data,error} = await auth.from("enrollments").insert({
      student_id:studentId,course_id:courseId,semester_id:semesterId,status:"Enrolled"
    }).select().single();
    if (error) return enrollmentError(error);
    return Response.json(data,{status:201});
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const {auth} = await apiUser(request,["admin","registrar"]);
    const body = await request.json();
    const id = Number(body.id), status = String(body.status);
    if (!Number.isInteger(id) || id < 1 || !["Enrolled","Dropped","Completed"].includes(status))
      throw new Error("A valid enrollment status is required");
    const values = {status,dropped_at:status==="Dropped" ? new Date().toISOString() : null};
    const {data,error} = await auth.from("enrollments").update(values).eq("id",id).select().single();
    if (error) return enrollmentError(error);
    return Response.json(data);
  } catch (error) { return apiError(error); }
}
