import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

export async function POST(request: NextRequest) {
  try {
    const { admin, profile } = await apiUser(request);
    const { message } = await request.json();
    if (typeof message !== "string" || !message.trim() || message.length > 300) throw new Error("Enter a question between 1 and 300 characters.");
    const text = message.toLowerCase().replace(/\s+/g, " ").trim();
    if (/\b(hello|hi|hey)\b/.test(text)) return Response.json({ intent:"greeting", reply:"Hello! I can summarize students, courses, enrollment, course capacity, and help you navigate SEIS." });
    if (/\b(delete|remove|drop|deactivate|change|update|edit|create|add)\b/.test(text)) return Response.json({ intent:"unsupported_action", reply:"I am read-only and cannot change records. Use the relevant Students, Courses, Enrollment, or Settings page if your role allows it." });
    if (/\b(privacy|secure|security|private|data)\b/.test(text)) return Response.json({ intent:"privacy", reply:"The assistant uses approved read-only database queries and never returns passwords, addresses, phone numbers, or birthdates." });
    if (/\b(how many|total|number of)\b.*\bstudents?\b/.test(text)) { const { count }=await admin.from("students").select("*",{count:"exact",head:true}); return Response.json({intent:"total_students",reply:`SEIS currently has ${count||0} student records.`}); }
    if (/\b(how many|total|active)\b.*\bcourses?\b/.test(text)) { const { count }=await admin.from("courses").select("*",{count:"exact",head:true}).eq("is_active",true); return Response.json({intent:"active_courses",reply:`There are ${count||0} active courses.`}); }
    if (/\b(enrollment summary|how many enrolled|current enrollments?)\b/.test(text)) { const {data:semester}=await admin.from("semesters").select("id,name,academic_years(year_label)").eq("is_active",true).maybeSingle(); if(!semester)return Response.json({intent:"enrollment_summary",reply:"No active semester is configured."}); const {count}=await admin.from("enrollments").select("*",{count:"exact",head:true}).eq("semester_id",semester.id).eq("status","Enrolled"); const relation=semester.academic_years as {year_label?:string}|Array<{year_label?:string}>|null; const year=Array.isArray(relation)?relation[0]?.year_label:relation?.year_label; return Response.json({intent:"enrollment_summary",reply:`${year||"Active term"} · ${semester.name} has ${count||0} active enrollment records.`}); }
    if (/\b(capacity|almost full|full courses?|available seats)\b/.test(text)) { const [{data:courses},{data:semester}]=await Promise.all([admin.from("courses").select("id,course_code,capacity").eq("is_active",true),admin.from("semesters").select("id").eq("is_active",true).maybeSingle()]); if(!semester)return Response.json({intent:"capacity",reply:"No active semester is configured."}); const {data:rows}=await admin.from("enrollments").select("course_id").eq("semester_id",semester.id).eq("status","Enrolled"); const counts=new Map<number,number>();rows?.forEach(r=>counts.set(r.course_id,(counts.get(r.course_id)||0)+1));const warnings=courses?.filter(c=>(counts.get(c.id)||0)/c.capacity>=.8).map(c=>`${c.course_code} ${counts.get(c.id)||0}/${c.capacity}`);return Response.json({intent:"capacity",reply:warnings?.length?`Courses at or above 80% capacity: ${warnings.join(", ")}.`:"No active course is at or above 80% capacity."}); }
    if (/\b(user|account|manage users)\b/.test(text)) return Response.json({intent:"navigation",reply:profile.role==="admin"?"Open Users from the sidebar to manage roles and account access.":"Only administrators can manage system accounts."});
    if (/\b(where|find|go|open|navigate|page)\b/.test(text)) return Response.json({intent:"navigation",reply:"Use the sidebar to open Students, Courses, Enrollment, Reports, and—if you are an administrator—Users or Settings."});
    return Response.json({ intent:"fallback", reply:"I did not understand that yet. Try asking for total students, active courses, enrollment summary, capacity warnings, or navigation help." });
  } catch (error) { return apiError(error); }
}
