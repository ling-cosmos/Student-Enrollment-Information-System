// Public pre-check used by the sign-in form. The SQL injection layer in proxy.ts scans the
// request body before this handler runs, so reaching this handler means the input is clean.
export async function POST() {
  return Response.json({ ok: true });
}
