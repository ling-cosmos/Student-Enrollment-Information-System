import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
export async function GET(request:NextRequest) {
  try {
    const {auth,profile} = await apiUser(request,["admin","registrar","viewer"]);
    const results = await Promise.all([
      auth.from("academic_years").select("*").order("year_label",{ascending:false}),
      auth.from("semesters").select("*,academic_years(year_label)").order("start_date",{ascending:false}),
      auth.from(profile.role === "viewer" ? "student_roster" : "students")
        .select("id,student_no,first_name,last_name,status").eq("status","Active").order("last_name"),
      auth.from("courses").select("id,course_code,course_name,capacity,is_active").eq("is_active",true).order("course_code")
    ]);
    for (const result of results) if (result.error) throw result.error;
    const [years,semesters,students,courses] = results.map(result=>result.data);
    return Response.json({years,semesters,students,courses});
  } catch(error) {return apiError(error);}
}
export async function POST(request:NextRequest){try{const{admin}=await apiUser(request,["admin"]);const body=await request.json();const table=body.type==="year"?"academic_years":"semesters";const values={...body};delete values.type;if(values.is_active)await admin.from(table).update({is_active:false}).neq("id",0);const{data,error}=await admin.from(table).insert(values).select().single();if(error)throw error;return Response.json(data,{status:201});}catch(error){return apiError(error)}}

export async function PATCH(request:NextRequest) {
  try {
    const {admin} = await apiUser(request,["admin"]);
    const {id,requests_open,requests_close} = await request.json();
    const {error} = await admin.from("semesters").update({
      requests_open:requests_open || null,requests_close:requests_close || null
    }).eq("id",id).select("id").single();
    if (error) throw error;
    return Response.json({ok:true});
  } catch(error) {return apiError(error);}
}
