import type { NextRequest } from "next/server";
import { apiError, apiUser } from "@/lib/api-auth";

// Admin only: list SQL injection attempts caught by the ML layer.
export async function GET(request: NextRequest) {
  try {
    const { auth } = await apiUser(request, ["admin"]);
    const { data, error } = await auth.from("security_alerts").select("*").order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    return Response.json(data);
  } catch (error) { return apiError(error); }
}

// Admin only: mark an alert as reviewed.
export async function PATCH(request: NextRequest) {
  try {
    const { auth, user } = await apiUser(request, ["admin"]);
    const body = await request.json();
    const id = Number(body.id);
    if (!Number.isInteger(id) || id < 1) throw new Error("A valid alert is required");
    const { data, error } = await auth.from("security_alerts")
      .update({ reviewed: true, reviewed_by: user.id, reviewed_at: new Date().toISOString() })
      .eq("id", id).select().single();
    if (error) throw error;
    return Response.json(data);
  } catch (error) { return apiError(error); }
}
