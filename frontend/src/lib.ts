import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
export const supabase = createClient(url || "https://placeholder.supabase.co", key || "placeholder");
export const API_URL = ((import.meta.env.VITE_API_URL as string) || "http://localhost:3000").replace(/\/$/, "");

export const FRIENDLY_INPUT_ERROR = "We couldn't process that input. Please check your entries and try again.";

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  const externalSignal = options?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${data.session?.access_token || ""}`,
        ...options?.headers,
      },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (payload.code === "SQLI_BLOCKED") throw new Error(FRIENDLY_INPUT_ERROR);
      throw new Error(payload.error || "Unable to load data right now. Please try again.");
    }
    return payload as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      if (externalSignal?.aborted) throw err;
      throw new Error("The request timed out. Please try again.");
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

export type Profile = {
  id: string;
  username: string;
  full_name: string;
  email: string;
  role: "admin" | "registrar" | "viewer" | "student";
  is_active: boolean;
  created_at: string;
};

export type Student = {
  id: number;
  student_no: string;
  first_name: string;
  last_name: string;
  middle_name?: string;
  birthdate?: string;
  gender?: string;
  email: string;
  phone?: string;
  address?: string;
  status: string;
  created_at: string;
};

export type Course = {
  id: number;
  course_code: string;
  course_name: string;
  units: number;
  capacity: number;
  description?: string;
  is_active: boolean;
};
