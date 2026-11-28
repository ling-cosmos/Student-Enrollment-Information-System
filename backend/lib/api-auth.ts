import { createClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import type { Profile, Role } from "@/lib/types";

export async function apiUser(request: NextRequest, roles: Role[] = ["admin", "registrar"]) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !url || !anon || !service) throw new Error("Unauthorized");
  const auth = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error || !user) throw new Error("Unauthorized");
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: profile } = await admin.from("profiles").select("*").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Inactive account");
  if (!roles.includes(profile.role as Role)) throw new Error("Forbidden");
  return { auth, admin, user, profile: profile as Profile };
}

export function apiError(error: unknown) {
  const message = error && typeof error === "object" && "message" in error ? String(error.message) : "Request failed";
  const status = message === "Unauthorized" ? 401 : message === "Forbidden" || message === "Inactive account" ? 403 : 400;
  return Response.json({ error: message }, { status });
}
