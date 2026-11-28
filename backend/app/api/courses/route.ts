import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
const courseFields = ["course_code", "course_name", "units", "capacity", "description", "is_active"] as const;
function courseValues(body: Record<string, unknown>) {
  return Object.fromEntries(courseFields.filter(field => Object.hasOwn(body, field)).map(field => [field, body[field]]));
}
export async function GET(request: NextRequest) { try { const { auth } = await apiUser(request, ["admin","registrar","viewer"]); const { data, error } = await auth.from("courses").select("*").order("course_code"); if (error) throw error; return Response.json(data); } catch (error) { return apiError(error); } }
export async function POST(request: NextRequest) { try { const { auth } = await apiUser(request,["admin"]); const body=await request.json(); const { data,error }=await auth.from("courses").insert(courseValues(body)).select().single(); if(error)throw error; return Response.json(data,{status:201}); } catch(error){return apiError(error);} }
export async function PATCH(request: NextRequest) { try { const { auth } = await apiUser(request,["admin","registrar"]); const body=await request.json(); const id=Number(body.id); if(!Number.isInteger(id)||id<1)throw new Error("A valid course is required"); const {data,error}=await auth.from("courses").update(courseValues(body)).eq("id",id).select().single(); if(error)throw error; return Response.json(data); } catch(error){return apiError(error);} }
