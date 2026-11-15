import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Role } from "@/lib/types";

export async function requireUser(roles?: Role[]) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();
  if (!profile?.is_active) {
    await supabase.auth.signOut();
    redirect("/login?error=inactive");
  }
  if (roles && !roles.includes(profile.role as Role)) redirect("/dashboard?error=forbidden");
  return { supabase, user, profile: profile as Profile };
}

export function canEdit(role: Role) {
  return role === "admin" || role === "registrar";
}
