import type { NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createDetector, scanValues, type Finding, type SqliModel } from "./detector";
import model from "./model.json";

export const detectSqlInjection = createDetector(model as unknown as SqliModel);

const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Reads the query string and JSON body of an API request and runs every text value through the model.
export async function scanRequest(request: NextRequest): Promise<Finding | null> {
  const entries: [string, unknown][] = [...request.nextUrl.searchParams.entries()];
  if (BODY_METHODS.has(request.method) && request.headers.get("content-type")?.includes("application/json")) {
    const body = await request.clone().json().catch(() => null);
    if (body && typeof body === "object") entries.push(...Object.entries(body as Record<string, unknown>));
    else if (typeof body === "string") entries.push(["body", body]);
  }
  return scanValues(detectSqlInjection, entries);
}

export function clientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export function describeDevice(userAgent: string) {
  const ua = userAgent.toLowerCase();
  const browser = /edg\//.test(ua) ? "Edge" : /opr\/|opera/.test(ua) ? "Opera" : /firefox\//.test(ua) ? "Firefox"
    : /chrome\/|crios\//.test(ua) ? "Chrome" : /safari\//.test(ua) ? "Safari" : /curl|wget|python|postman|insomnia|httpie/.test(ua) ? "Script / API tool" : "Unknown browser";
  const os = /windows/.test(ua) ? "Windows" : /android/.test(ua) ? "Android" : /iphone|ipad|ipod/.test(ua) ? "iOS"
    : /mac os x|macintosh/.test(ua) ? "macOS" : /linux/.test(ua) ? "Linux" : "Unknown OS";
  const type = /ipad|tablet/.test(ua) ? "Tablet" : /mobi|iphone|android/.test(ua) ? "Mobile" : "Desktop";
  return { browser, os, type, label: `${browser} on ${os} (${type})` };
}

// Saves the attempt so admins see it on the Security Alerts page. Never throws:
// the request is blocked even if the alert cannot be stored.
export async function recordAlert(request: NextRequest, finding: Finding) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !service) {
    console.warn("[sqli] blocked request but Supabase is not configured, alert not stored", request.nextUrl.pathname);
    return;
  }
  try {
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    const user = token ? (await admin.auth.getUser(token)).data.user : null;
    const userAgent = request.headers.get("user-agent") ?? "";
    const device = describeDevice(userAgent);
    const { error } = await admin.from("security_alerts").insert({
      ip_address: clientIp(request),
      user_agent: userAgent.slice(0, 500),
      device: device.label,
      method: request.method,
      path: request.nextUrl.pathname,
      field: finding.field.slice(0, 120),
      input: finding.value.slice(0, 1000),
      score: Number(finding.score.toFixed(4)),
      confidence: Number(finding.confidence.toFixed(4)),
      user_id: user?.id ?? null,
      user_email: user?.email ?? null,
    });
    if (error) throw error;
  } catch (error) {
    console.error("[sqli] could not store alert", error);
  }
}
