# SEIS — Student & Enrollment Information System

SEIS is a TypeScript monorepo with a **React + Vite frontend**, a **Next.js 16 API backend**, and **Supabase** for PostgreSQL, authentication, and row-level security. Both applications are ready for independent Vercel projects.

## Production

- React application: <https://seis-react-app.vercel.app/login>
- Next.js API: <https://seis-next-api.vercel.app>
- Database and authentication: Supabase, Singapore region

The API requires a valid Supabase access token. A request to a protected endpoint without one intentionally returns `401 Unauthorized`.

## Architecture

```text
frontend/                 React 19 + Vite SPA
  src/App.tsx             Dashboard and management screens
  src/lib.ts              Supabase Auth + authenticated API client
backend/                  Next.js 16 App Router API
  app/api/                Token-verified route handlers
  proxy.ts                Session refresh and CORS/preflight
  lib/api-auth.ts         Role enforcement and Supabase service client
supabase/
  migrations/             PostgreSQL schema, indexes, RLS, triggers
  seed.sql                Academic year, semester, and course seed data
legacy PHP files          Original implementation retained for migration reference
```

Next.js and Vite are different application runtimes, so the explicit React + Vite and Next.js requirements are implemented as two projects. The Vite SPA authenticates directly with Supabase, then sends its access token to the Next.js API. The API verifies every token, applies `admin` / `registrar` / `viewer` authorization, and performs database operations through Supabase.

## Features

- Supabase email/password authentication and active-account checks
- Role-aware dashboard for students, courses, enrollment, capacity, and current term
- Student and course create/update workflows
- Semester enrollment with duplicate prevention and drop tracking
- Academic years and semester configuration
- User creation, roles, and account activation for administrators
- Student, enrollment, and course-utilization reports
- Responsive desktop and mobile React interface
- PostgreSQL row-level security and database constraints

## SQL injection detection layer

Every request to `/api/*` passes through `backend/proxy.ts` before any route handler or database query runs. The proxy sends each text value in the query string and JSON body (except password fields) to the machine learning model from the CST 9/L lab exams: character TF-IDF (1-6 characters) + Linear SVM (C = 10), exported from `tuned_linear_svm.joblib` to `backend/lib/sqli/model.json` and run in TypeScript.

- If the model's score is above 0, the request is blocked with `403 SQLI_BLOCKED`.
- The attempt is saved in `security_alerts` with the IP address, device, user (if signed in), the input, and a **confidence** score: the Platt-calibrated probability that the input is an SQL injection.
- Admins see a shield icon with the number of unreviewed alerts in the top bar, get a notification when a new one arrives, and can review them on **System > Security Alerts** (`/security`).
- The sign-in form sends the email through the same layer (`/api/security/check`) before contacting Supabase.

Run `supabase/migrations/202612090001_security_alerts.sql` to create the table. Run `npm run test:sqli` in `backend` to check that the TypeScript model gives the same scores as the Python model.

Supabase already uses parameterized queries, so the model is an extra layer that detects and reports attempts, not the only protection.

## Local setup

1. Create a Supabase project.
2. Run all SQL migrations in `supabase/migrations` in filename order in the SQL editor, then run `supabase/seed.sql`.
3. Create your first user in Supabase Authentication and promote it:

   ```sql
   update public.profiles set role = 'admin' where email = 'you@example.com';
   ```

4. Configure the backend:

   ```bash
   cp .env.example backend/.env.local
   cd backend
   npm install
   npm run dev
   ```

5. In another terminal, configure and start the frontend:

   ```bash
   cp frontend/.env.example frontend/.env.local
   cd frontend
   npm install
   npm run dev
   ```

6. Open `http://localhost:5173`.

Never expose `SUPABASE_SERVICE_ROLE_KEY` in the frontend. It belongs only in the backend environment.

## Environment variables

Backend (`backend/.env.local`):

```env
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
FRONTEND_URL=http://localhost:5173
```

Frontend (`frontend/.env.local`):

```env
VITE_SUPABASE_URL=https://PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_API_URL=http://localhost:3000
```

`FRONTEND_URL` accepts a comma-separated allowlist, which is useful during a Vercel preview rollout.

## Deploy to Vercel

Create two Vercel projects from this GitHub repository.

### Backend project

1. Set the project root directory to `backend`.
2. Keep the detected framework as Next.js.
3. Add the four backend environment variables above.
4. Deploy and copy its production URL.

### Frontend project

1. Set the project root directory to `frontend`.
2. Keep the detected framework as Vite.
3. Add the three frontend environment variables, using the backend production URL for `VITE_API_URL`.
4. Deploy.
5. Update backend `FRONTEND_URL` to the frontend production URL and redeploy the backend.

The frontend `vercel.json` handles SPA route fallback. The backend proxy handles CORS and browser preflight for the configured frontend origins.

## Verification

```bash
cd frontend && npm run build
cd ../backend && npm run typecheck && npm run build
```

## Security

- The browser never receives the Supabase service-role key.
- Every API route validates the current Supabase access token.
- Mutation routes enforce role authorization server-side.
- RLS remains enabled as defense in depth for direct authenticated access.

## Registrar release check

Apply every SQL file in `supabase/migrations` in filename order before deploying the matching API and frontend. Existing installations apply only the outstanding migrations. Active viewers can read student numbers, first and last names, status, and the internal record ID through the API or the read-only `student_roster` view. The full student table is available to staff. The seat rule also applies to direct database writes and restored enrollments.

The Linux release test uses a disposable PostgreSQL database, PostgREST 13, the actual Next.js API, and Chromium. It supplies fictional Auth sessions locally. Install the frontend and backend dependencies, put the PostgREST executable on PATH (or set `POSTGREST_BIN`), then run:

```bash
cd tests/release
npm ci
node run.mjs
```

The test uses local ports 16469–16473. It checks concurrent claims on a final seat, restoration, viewer access, dashboard totals, mobile overflow, and the no-active-semester state. It also searches for a fictional student, enrolls them, opens their course roster, drops them, and checks that the seat reopens. For a staff usability check, give a registrar that same task without directing their clicks and record any step where they need help.
