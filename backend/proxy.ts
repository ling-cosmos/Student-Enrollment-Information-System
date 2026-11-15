import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const methods = "GET,POST,PATCH,PUT,DELETE,OPTIONS";
function addCors(response: NextResponse, request: NextRequest) {
  const configured = process.env.FRONTEND_URL;
  const origin = request.headers.get("origin");
  const allowed = configured ? configured.split(",").map(v => v.trim()) : [];
  if (origin && (allowed.includes(origin) || allowed.includes("*"))) response.headers.set("Access-Control-Allow-Origin", origin);
  response.headers.set("Vary", "Origin");
  response.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  response.headers.set("Access-Control-Allow-Methods", methods);
  response.headers.set("Access-Control-Max-Age", "86400");
  return response;
}

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/") && request.method === "OPTIONS") {
    return addCors(new NextResponse(null, { status: 204 }), request);
  }
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(items) {
          items.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });
    await supabase.auth.getClaims();
  }
  return request.nextUrl.pathname.startsWith("/api/") ? addCors(response, request) : response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"] };
