import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";
export async function GET(request: NextRequest) { try { const { profile } = await apiUser(request, ["admin", "registrar", "viewer", "student"]); return Response.json(profile); } catch (error) { return apiError(error); } }
