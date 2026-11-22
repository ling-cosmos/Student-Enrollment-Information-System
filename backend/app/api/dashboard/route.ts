import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

export async function GET(request: NextRequest) {
  try {
    const { admin } = await apiUser(request);
    const { data, error } = await admin.rpc("enrollment_overview");
    if (error) throw error;
    return Response.json(data);
  } catch (error) {
    return apiError(error);
  }
}
