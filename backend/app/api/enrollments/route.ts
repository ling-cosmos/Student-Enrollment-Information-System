import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
export async function GET(request: NextRequest) { try { const {admin}=await apiUser(request); const {data,error}=await admin.from("enrollments").select("*,students(id,student_no,first_name,last_name),courses(id,course_code,course_name,capacity),semesters(id,name,academic_years(year_label))").order("enrolled_at",{ascending:false}); if(error)throw error; return Response.json(data); } catch(error){return apiError(error);} }
export async function POST(request: NextRequest) {
  try {
    const {admin}=await apiUser(request,["admin","registrar"]);
    const body=await request.json();
    const studentId=Number(body.student_id), courseId=Number(body.course_id), semesterId=Number(body.semester_id);
    if (![studentId,courseId,semesterId].every(value => Number.isInteger(value) && value > 0)) throw new Error("Select a valid student, course, and semester");
    const [{data:student,error:studentError},{data:course,error:courseError},{count,error:countError}]=await Promise.all([
      admin.from("students").select("status").eq("id",studentId).single(),
      admin.from("courses").select("capacity,is_active").eq("id",courseId).single(),
      admin.from("enrollments").select("*",{count:"exact",head:true}).eq("course_id",courseId).eq("semester_id",semesterId).eq("status","Enrolled"),
    ]);
    if(studentError||!student||student.status!=="Active")throw new Error("Only active students can be enrolled");
    if(courseError||!course||!course.is_active)throw new Error("Only active courses can accept enrollment");
    if(countError)throw countError;
    if((count||0)>=course.capacity)throw new Error("This course is already at full capacity for the selected semester");
    const {data,error}=await admin.from("enrollments").insert({student_id:studentId,course_id:courseId,semester_id:semesterId,status:"Enrolled"}).select().single();
    if(error)throw error;
    return Response.json(data,{status:201});
  } catch(error){return apiError(error);}
}
export async function PATCH(request: NextRequest) { try { const {admin}=await apiUser(request,["admin","registrar"]); const body=await request.json(); const id=Number(body.id); const status=String(body.status); if(!Number.isInteger(id)||id<1||!["Enrolled","Dropped","Completed"].includes(status))throw new Error("A valid enrollment status is required"); const values={status,dropped_at:status==="Dropped"?new Date().toISOString():null}; const {data,error}=await admin.from("enrollments").update(values).eq("id",id).select().single(); if(error)throw error; return Response.json(data); } catch(error){return apiError(error);} }
