"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optional = (form: FormData, key: string) => str(form, key) || null;

export async function signIn(form: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: str(form, "email"), password: str(form, "password") });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function saveStudent(form: FormData) {
  const { supabase } = await requireUser(["admin", "registrar"]);
  const id = Number(form.get("id") || 0);
  const payload = {
    student_no: str(form, "student_no"), first_name: str(form, "first_name"), middle_name: optional(form, "middle_name"),
    last_name: str(form, "last_name"), email: str(form, "email"), phone: optional(form, "phone"),
    birthdate: optional(form, "birthdate"), gender: optional(form, "gender"), address: optional(form, "address"),
    status: str(form, "status") || "Active",
  };
  const result = id ? await supabase.from("students").update(payload).eq("id", id) : await supabase.from("students").insert(payload);
  if (result.error) redirect(`/students/${id || "new"}?error=${encodeURIComponent(result.error.message)}`);
  revalidatePath("/students");
  redirect("/students");
}

export async function saveCourse(form: FormData) {
  const { supabase } = await requireUser(["admin", "registrar"]);
  const id = Number(form.get("id") || 0);
  const payload = { course_code: str(form, "course_code").toUpperCase(), course_name: str(form, "course_name"), units: Number(form.get("units") || 3), capacity: Number(form.get("capacity") || 40), description: optional(form, "description"), is_active: form.get("is_active") === "on" };
  const result = id ? await supabase.from("courses").update(payload).eq("id", id) : await supabase.from("courses").insert(payload);
  if (result.error) redirect(`/courses?error=${encodeURIComponent(result.error.message)}`);
  revalidatePath("/courses"); redirect("/courses");
}

export async function createEnrollment(form: FormData) {
  const { supabase } = await requireUser(["admin", "registrar"]);
  const result = await supabase.from("enrollments").insert({ student_id: Number(form.get("student_id")), course_id: Number(form.get("course_id")), semester_id: Number(form.get("semester_id")), status: "Enrolled" });
  if (result.error) redirect(`/enrollments?error=${encodeURIComponent(result.error.message)}`);
  revalidatePath("/enrollments"); revalidatePath("/dashboard"); redirect("/enrollments");
}

export async function updateEnrollmentStatus(form: FormData) {
  const { supabase } = await requireUser(["admin", "registrar"]);
  const status = str(form, "status");
  const payload: Record<string, string | null> = { status };
  if (status === "Dropped") payload.dropped_at = new Date().toISOString();
  const { error } = await supabase.from("enrollments").update(payload).eq("id", Number(form.get("id")));
  if (error) redirect(`/enrollments?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/enrollments"); revalidatePath("/dashboard");
}

export async function saveAcademicYear(form: FormData) {
  const { supabase } = await requireUser(["admin"]);
  const active = form.get("is_active") === "on";
  if (active) await supabase.from("academic_years").update({ is_active: false }).neq("id", 0);
  const { error } = await supabase.from("academic_years").insert({ year_label: str(form, "year_label"), is_active: active });
  if (error) redirect(`/settings?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/settings");
}

export async function saveSemester(form: FormData) {
  const { supabase } = await requireUser(["admin"]);
  const active = form.get("is_active") === "on";
  if (active) await supabase.from("semesters").update({ is_active: false }).neq("id", 0);
  const { error } = await supabase.from("semesters").insert({ academic_year_id: Number(form.get("academic_year_id")), name: str(form, "name"), start_date: str(form, "start_date"), end_date: str(form, "end_date"), is_active: active });
  if (error) redirect(`/settings?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/settings");
}

export async function createUser(form: FormData) {
  await requireUser(["admin"]);
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email: str(form, "email"), password: str(form, "password"), email_confirm: true, user_metadata: { username: str(form, "username"), full_name: str(form, "full_name") } });
  if (error || !data.user) redirect(`/users?error=${encodeURIComponent(error?.message || "Unable to create user")}`);
  const { error: profileError } = await admin.from("profiles").update({ username: str(form, "username"), full_name: str(form, "full_name"), role: str(form, "role"), is_active: true }).eq("id", data.user.id);
  if (profileError) redirect(`/users?error=${encodeURIComponent(profileError.message)}`);
  revalidatePath("/users");
}

export async function toggleUser(form: FormData) {
  const { supabase, user } = await requireUser(["admin"]);
  const id = str(form, "id");
  if (id === user.id) return;
  await supabase.from("profiles").update({ is_active: str(form, "active") === "true" }).eq("id", id);
  revalidatePath("/users");
}
