import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const supabase = createClient(url || "https://placeholder.supabase.co", key || "placeholder");
export const API_URL = (import.meta.env.VITE_API_URL as string || "http://localhost:3000").replace(/\/$/, "");

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(`${API_URL}${path}`, { ...options, headers: { "content-type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}`, ...options?.headers } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload as T;
}

export type Profile = { id:string; username:string; full_name:string; email:string; role:"admin"|"registrar"|"viewer"|"student"; is_active:boolean; created_at:string };
export type Student = { id:number; student_no:string; first_name:string; middle_name?:string; last_name:string; email:string; phone?:string; birthdate?:string; gender?:string; address?:string; status:string; created_at:string };
export type Course = { id:number; course_code:string; course_name:string; units:number; capacity:number; description?:string; is_active:boolean };
