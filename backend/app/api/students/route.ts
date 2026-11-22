import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
const studentFields = ["student_no", "first_name", "middle_name", "last_name", "email", "phone", "birthdate", "gender", "address", "photo_url", "status"] as const;
function studentValues(body: Record<string, unknown>) {
  return Object.fromEntries(studentFields.filter(field => Object.hasOwn(body, field)).map(field => [field, body[field]]));
}
export async function GET(request: NextRequest) { try { const { admin, profile } = await apiUser(request); const fields = profile.role === "viewer" ? "id,student_no,first_name,last_name,status" : "*"; const { data, error } = await admin.from("students").select(fields).order("last_name"); if (error) throw error; return Response.json(data); } catch (error) { return apiError(error); } }
export async function POST(request: NextRequest) { try { const { admin } = await apiUser(request, ["admin","registrar"]); const body = await request.json(); const { data, error } = await admin.from("students").insert(studentValues(body)).select().single(); if (error) throw error; return Response.json(data, { status: 201 }); } catch (error) { return apiError(error); } }
export async function PATCH(request: NextRequest) { try { const { admin } = await apiUser(request, ["admin","registrar"]); const body = await request.json(); const id = Number(body.id); if (!Number.isInteger(id) || id < 1) throw new Error("A valid student is required"); const { data, error } = await admin.from("students").update(studentValues(body)).eq("id", id).select().single(); if (error) throw error; return Response.json(data); } catch (error) { return apiError(error); } }
