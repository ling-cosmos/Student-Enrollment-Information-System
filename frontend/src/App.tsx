import { AccountLog, EnrollmentPortal } from "./EnrollmentPortal";
import { routesFor } from "./navigation";
import { StudentEnrollmentReport } from "./StudentEnrollmentReport";
import { AcademicPage, ReportPage } from "./AcademicPages";
import { TopNavigation } from "./TopNavigation";
import { SecurityAlertsPage } from "./SecurityAlerts";
import { BackToTop, ThemeProvider, ThemeToggle, useScrollReveal } from "./Theme";
import {
  ActionGrid,
  Badge,
  Loading,
  RecordTable,
  SectionHeading,
  StatStrip,
  Table,
  ToastProvider,
  ValidatedInput,
  useToast,
} from "./WorkspaceUI";
import { ChangePasswordModal, PasswordField } from "./Password";
import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChartColumn,
  CheckCircle2,
  ClipboardList,
  FolderOpen,
  GraduationCap,
  Layers,
  Mail,
  Plus,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { api, API_URL, Course, FRIENDLY_INPUT_ERROR, Profile, Student, supabase } from "./lib";

type DashboardData = {
  stats: {
    enrolledStudents: number;
    activeStudents: number;
    available: number;
    enrollments: number;
    capacity: number;
    occupied: number;
  };
  activeSemester?: { id: number; name: string; academic_years?: { year_label: string } };
  recentEnrollments: {
    id: number;
    enrolled_at: string;
    students: { first_name: string; last_name: string };
    courses: { course_code: string };
  }[];
  courseCounts: (Course & { enrolled_count: number })[];
};
type Meta = { years: any[]; semesters: any[]; students: Student[]; courses: Course[] };
const fmt = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }).format(new Date(date));

type LoginErrors = { email?: string; password?: string };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_SECONDS = 30;

function validateLogin(email: string, password: string): LoginErrors {
  const errors: LoginErrors = {};
  if (!email) errors.email = "Enter your email address.";
  else if (email.length > 254) errors.email = "Email address is too long.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address, like name@university.edu.ph.";
  if (!password) errors.password = "Enter your password.";
  else if (password.length < 6) errors.password = "Password must be at least 6 characters.";
  else if (password.length > 72) errors.password = "Password must be 72 characters or fewer.";
  return errors;
}

function signInMessage(error: { message: string; status?: number; code?: string }) {
  const text = error.message.toLowerCase();
  if (error.code === "invalid_credentials" || text.includes("invalid login credentials")) return "Incorrect email or password.";
  if (error.code === "email_not_confirmed" || text.includes("email not confirmed"))
    return "Your email address is not confirmed yet. Check your inbox for the confirmation link.";
  if (error.status === 429 || text.includes("rate limit")) return "Too many sign-in attempts. Wait a minute and try again.";
  if (!error.status || text.includes("fetch"))
    return "Can't reach the sign-in service. Check your internet connection and try again.";
  if (error.status >= 500) return "The sign-in service is having problems. Please try again later.";
  return error.message;
}

// Silently screens sign-in email input via the backend before calling Supabase Auth.
async function securityPrecheck(email: string) {
  try {
    const response = await fetch(`${API_URL}/api/security/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    if (response.ok) return { blocked: false, message: "" };
    const payload = await response.json().catch(() => ({}));
    if (payload.code === "SQLI_BLOCKED") return { blocked: true, message: FRIENDLY_INPUT_ERROR };
    return { blocked: false, message: "We couldn't verify your sign-in right now. Please try again." };
  } catch {
    return { blocked: false, message: "Can't reach the enrollment service. Check your connection and try again." };
  }
}

function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [fields, setFields] = useState<LoginErrors>({});
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const locked = lockedUntil > now;
  useEffect(() => {
    if (!lockedUntil) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [lockedUntil]);

  function failed(message = "") {
    setError(message);
    const count = failures + 1;
    if (count >= MAX_FAILED_ATTEMPTS) {
      setFailures(0);
      setLockedUntil(Date.now() + LOCK_SECONDS * 1000);
      setNow(Date.now());
      setError(`${message} Too many failed attempts, so sign-in is paused for ${LOCK_SECONDS} seconds.`.trim());
    } else setFailures(count);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locked) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError("");
    const formElement = event.currentTarget;
    const problems = validateLogin(email, password);
    const showProblems = () => {
      setFields(problems);
      (formElement.querySelector(problems.email ? "#email" : "#password") as HTMLInputElement | null)?.focus();
    };
    if (!email) {
      showProblems();
      return;
    }
    setFields({});
    setBusy(true);
    try {
      const check = await securityPrecheck(email);
      if (check.blocked) {
        failed(check.message);
        return;
      }
      if (problems.email || problems.password) {
        showProblems();
        return;
      }
      if (check.message) {
        setError(check.message);
        return;
      }

      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) {
        failed(signInMessage(result.error));
        return;
      }

      try {
        await api<Profile>("/api/me");
      } catch (cause) {
        await supabase.auth.signOut();
        const message = (cause as Error).message;
        setError(
          message === "Inactive account"
            ? "Your account is deactivated. Please contact the SEIS administrator."
            : `You signed in, but SEIS could not load your account (${message}). Please try again.`
        );
        return;
      }
      setFailures(0);
      navigate("/dashboard");
    } catch {
      setError("Something went wrong while signing in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const wait = Math.ceil((lockedUntil - now) / 1000);

  return (
    <main className="signin">
      <div className="signin-shell">
        <aside className="signin-brand">
          <div className="signin-top-row">
            <div className="signin-identity">
              <span className="seis-brand-mark" aria-hidden="true">
                <GraduationCap size={20} />
              </span>
              <span className="seis-brand-copy">
                <strong>SEIS</strong>
                <small>Student Enrollment Information System</small>
              </span>
            </div>
          </div>

          <div className="signin-story">
            <p className="micro-label">University</p>
            <h2>
              Student Enrollment
              <span className="headline-accent">Information System</span>
            </h2>
            <p className="signin-story-lead">
              Manage student records, course schedules, and semester enrollment in one place.
            </p>
          </div>

          <ul className="signin-benefits">
            <li>
              <span className="signin-benefit-icon" aria-hidden="true">
                <CheckCircle2 />
              </span>
              <div>
                <strong>Online enrollment</strong>
                <span>Submit, approve, and track semester course registrations without paper forms.</span>
              </div>
            </li>
            <li>
              <span className="signin-benefit-icon" aria-hidden="true">
                <CalendarDays />
              </span>
              <div>
                <strong>Real-time seat availability</strong>
                <span>Check open slots and course capacity as students enroll across departments.</span>
              </div>
            </li>
            <li>
              <span className="signin-benefit-icon" aria-hidden="true">
                <FolderOpen />
              </span>
              <div>
                <strong>Student records in one place</strong>
                <span>Keep student profiles, grades, and term history organized for registrars and students.</span>
              </div>
            </li>
          </ul>

          <div className="signin-announcement" role="note" aria-label="Enrollment announcement">
            <p className="micro-label" style={{ marginBottom: 2 }}>
              <CalendarDays aria-hidden="true" />
              Enrollment Period
            </p>
            <strong>1st Semester, AY 2026-2027</strong>
            <p>
              Enrollment period: August 1 to September 15, 2026. Sign in to view open courses, request classes, or review student rosters.
            </p>
          </div>
        </aside>

        <section className="signin-panel" aria-label="Account sign in">
          <div className="signin-panel-head">
            <div>
              <p className="micro-label">University Portal</p>
              <h1>Welcome to SEIS</h1>
              <p className="signin-panel-sub">Sign in with your university account.</p>
            </div>
            <ThemeToggle />
          </div>

          {error && (
            <div role="alert" className="alert error">
              {error}
            </div>
          )}

          <form onSubmit={submit} className="form-stack" noValidate>
            <div className="validated-field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="username"
                placeholder="name@university.edu.ph"
                maxLength={254}
                aria-invalid={fields.email ? true : undefined}
                aria-describedby={fields.email ? "email-error" : undefined}
                onInput={() => fields.email && setFields({ ...fields, email: undefined })}
              />
              {fields.email && (
                <small className="field-error" id="email-error">
                  {fields.email}
                </small>
              )}
            </div>
            <PasswordField
              label="Password"
              name="password"
              current
              error={fields.password}
              onInput={() => fields.password && setFields({ ...fields, password: undefined })}
            />
            <button type="submit" className="button primary" disabled={busy || locked}>
              {busy ? "Signing in..." : locked ? `Try again in ${wait}s` : "Sign in"}
            </button>
          </form>

          <p className="signin-security-note">
            <Mail aria-hidden="true" />
            <span>Use your university email.</span>
          </p>
        </section>
      </div>
    </main>
  );
}

function Shell({ profile }: { profile: Profile }) {
  const staff = profile.role === "admin" || profile.role === "registrar";
  const [changingPassword, setChangingPassword] = useState(false);
  const nav = useNavigate();
  const location = useLocation();
  useScrollReveal(location.pathname);

  function page(path: string) {
    if (path === "/dashboard")
      return profile.role === "student" ? (
        <EnrollmentPortal student firstName={profile.full_name.split(" ")[0]} />
      ) : (
        <Dashboard profile={profile} />
      );
    if (path === "/my/enroll") return <EnrollmentPortal student dedicated />;
    if (path === "/my/password") return <ChangePasswordModal onClose={() => nav("/dashboard")} />;
    if (path.startsWith("/my/")) return <AcademicPage path={path} />;
    if (path === "/reports/student-enrollment") return <StudentEnrollmentReport />;
    if (path.startsWith("/reports/")) return <ReportPage path={path} />;
    if (path.startsWith("/students")) return <StudentsPage profile={profile} />;
    if (path.startsWith("/enrollments")) return <EnrollmentsPage profile={profile} />;
    if (path.startsWith("/courses")) return <CoursesPage profile={profile} />;
    if (path.startsWith("/users")) return <UsersPage />;
    if (path === "/security") return <SecurityAlertsPage />;
    return <SettingsPage />;
  }

  const roleLabel = profile.role.charAt(0).toUpperCase() + profile.role.slice(1);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#seis-main-content">
        Skip to content
      </a>
      <ToastProvider>
        <div className="workspace">
          <TopNavigation profile={profile} onPassword={() => setChangingPassword(true)} />
          <main
            id="seis-main-content"
            className={`content${location.pathname !== "/dashboard" ? " section-content" : ""}`}
          >
            <Routes>
              {routesFor(profile.role).map(({ path }) => (
                <Route key={path} path={path} element={<section key={path}>{page(path)}</section>} />
              ))}
              {profile.role !== "student" && (
                <>
                  <Route
                    path="/enrollments"
                    element={
                      <section>
                        <EnrollmentsPage profile={profile} />
                      </section>
                    }
                  />
                  <Route
                    path="/reports"
                    element={
                      <section>
                        <Reports />
                      </section>
                    }
                  />
                </>
              )}
              {staff && (
                <Route
                  path="/requests"
                  element={
                    <section>
                      <EnrollmentPortal student={false} />
                    </section>
                  }
                />
              )}
              {profile.role === "admin" && (
                <Route
                  path="/settings"
                  element={
                    <section>
                      <SettingsPage />
                    </section>
                  }
                />
              )}
              <Route path="*" element={<Navigate replace to="/dashboard" />} />
            </Routes>
          </main>
          <footer className="seis-footer">
            <div className="seis-footer-inner">
              <div className="seis-footer-brand">
                <GraduationCap size={17} aria-hidden="true" />
                <span>© University · Role: {roleLabel}</span>
              </div>
              <div className="seis-footer-meta">
                <button
                  type="button"
                  className="footer-top-btn"
                  onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
                >
                  <ArrowUp size={13} aria-hidden="true" />
                  Back to top
                </button>
              </div>
            </div>
          </footer>
        </div>
        <BackToTop />
        {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
      </ToastProvider>
    </div>
  );
}

function ErrorBox({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return error ? (
    <div className="alert error retry-row" role="alert">
      <span>{error}</span>
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  ) : null;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog ref={dialog} className="modal" aria-labelledby={titleId} onCancel={onClose}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function useEntranceProgress(ready: boolean) {
  const [reduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"));
  const [progress, setProgress] = useState(reduce.matches ? 1 : 0);
  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    const start = performance.now();
    function tick(now: number) {
      const t = reduce.matches ? 1 : Math.min(1, (now - start) / 680);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ready, reduce]);
  return progress;
}

function Dashboard({ profile }: { profile: Profile }) {
  const [data, setData] = useState<DashboardData>();
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [capacityFilter, setCapacityFilter] = useState("all");
  const [error, setError] = useState("");
  const staff = profile.role === "admin" || profile.role === "registrar";

  const loadDashboard = useCallback(() => {
    setError("");
    api<DashboardData>("/api/dashboard")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!staff) return;
    const controller = new AbortController();
    api<{ requests?: { status: string }[] }>("/api/requests", { signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          const list = Array.isArray(res?.requests) ? res.requests : [];
          setPendingCount(list.filter((r) => r.status === "Pending").length);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [staff]);

  const [viewerRecent, setViewerRecent] = useState<
    { id: number; enrolled_at: string; status: string; courses?: { course_code: string } }[]
  >();
  const [viewerRecentError, setViewerRecentError] = useState("");
  const termId = data?.activeSemester?.id;
  useEffect(() => {
    if (profile.role !== "viewer" || !termId) return;
    const controller = new AbortController();
    api<NonNullable<typeof viewerRecent>>(`/api/enrollments?semester=${termId}`, { signal: controller.signal })
      .then((rows) => {
        if (!controller.signal.aborted) setViewerRecent((Array.isArray(rows) ? rows : []).slice(0, 5));
      })
      .catch((err) => {
        if (!controller.signal.aborted) setViewerRecentError(err.message);
      });
    return () => controller.abort();
  }, [profile.role, termId]);

  const filled = useEntranceProgress(Boolean(data));
  if (!data)
    return (
      <>
        <SectionHeading title="Enrollment overview" subtitle="" />
        {error ? (
          <ErrorBox error={error} onRetry={loadDashboard} />
        ) : (
          <section className="card">
            <Loading />
          </section>
        )}
      </>
    );

  const { stats, activeSemester: term } = data;
  const courseCounts = Array.isArray(data.courseCounts) ? data.courseCounts : [];
  const recentEnrollments = Array.isArray(data.recentEnrollments) ? data.recentEnrollments : [];
  const canEnroll = Boolean(term) && profile.role !== "viewer";
  const roster = term ? `/enrollments?semester=${term.id}` : "/enrollments";
  const courses = courseCounts.filter(
    (course) => capacityFilter === "all" || course.enrolled_count >= course.capacity * 0.8
  );
  const utilization =
    stats.capacity > 0 ? Math.min(100, Math.max(0, Math.round((stats.occupied * 100) / stats.capacity))) : 0;

  const quickItems =
    profile.role === "admin"
      ? [
          {
            title: "All students",
            description: "Search and update student profiles and enrollment status.",
            to: "/students",
            icon: Users,
          },
          {
            title: "Course catalog",
            description: "View offered courses, units, and available class seats.",
            to: "/courses",
            icon: BookOpen,
          },
          {
            title: "Enrollment requests",
            description: "Review and process pending student course requests.",
            to: "/requests",
            icon: ClipboardList,
          },
          {
            title: "Account security",
            description: "Review blocked sign-in activity and account alerts.",
            to: "/security",
            icon: ShieldCheck,
          },
        ]
      : [
          ...(profile.role === "registrar"
            ? [
                {
                  title: "Add student",
                  description: "Register a new student record for the university.",
                  to: "/students/add",
                  icon: UserPlus,
                },
              ]
            : []),
          {
            title: "All students",
            description: "Browse the student directory and enrollment status.",
            to: "/students",
            icon: Users,
          },
          {
            title: "Course catalog",
            description: "View active courses, unit loads, and seat limits.",
            to: "/courses",
            icon: BookOpen,
          },
          ...(profile.role === "registrar"
            ? [
                {
                  title: "Enrollment requests",
                  description: "Approve or return pending student course requests.",
                  to: "/requests",
                  icon: ClipboardList,
                },
              ]
            : [
                {
                  title: "Enrollment report",
                  description: "View term enrollment totals and course capacity.",
                  to: "/reports/enrollment",
                  icon: ChartColumn,
                },
              ]),
        ];

  return (
    <div className="registrar-overview">
      <header className="overview-heading">
        <div className="overview-intro">
          <p className="micro-label">
            {term ? (
              <>
                <span className="live-dot" aria-hidden="true" />
                {[term.name, term.academic_years?.year_label].filter(Boolean).join(" · ")}
              </>
            ) : (
              <>
                <CalendarDays aria-hidden="true" />
                <span>No active semester</span>
              </>
            )}
          </p>
          <h1>Enrollment overview</h1>
          <p>Track semester enrollment, course seat capacity, and recent registrar activity.</p>
          <div className="overview-cta-row">
            <NavLink className="button primary" to={canEnroll ? `/enrollments/add?semester=${term!.id}` : roster}>
              {canEnroll ? <Plus aria-hidden="true" /> : <ArrowUpRight aria-hidden="true" />}
              {canEnroll ? "Enroll student" : "View enrollments"}
            </NavLink>
            <NavLink className="button" to="/courses">
              <BookOpen aria-hidden="true" />
              Course catalog
            </NavLink>
          </div>
        </div>
        {term && (
          <div className="overview-capacity">
            <div className="overview-dial" style={{ "--utilization": utilization + "%" } as React.CSSProperties}>
              <strong>{utilization}%</strong>
            </div>
            <div>
              <strong>Seats filled</strong>
              <span>
                {stats.occupied.toLocaleString()} of {stats.capacity.toLocaleString()} seats
              </span>
            </div>
          </div>
        )}
      </header>

      {term ? (
        <>
          <StatStrip
            label="Semester metrics"
            items={[
              {
                label: "Total students",
                value: Math.round(filled * stats.activeStudents).toLocaleString(),
                detail: "Active university student records",
                icon: Users,
              },
              {
                label: "Open seats",
                value: Math.round(filled * stats.available).toLocaleString(),
                detail: `Out of ${stats.capacity.toLocaleString()} total seats`,
                icon: BookOpen,
              },
              {
                label: "Pending requests",
                value: staff ? Math.round(filled * pendingCount).toLocaleString() : "0",
                detail: staff ? "Waiting for registrar review" : "Staff review queue",
                icon: ClipboardList,
              },
              {
                label: "Enrolled this term",
                value: Math.round(filled * stats.enrolledStudents).toLocaleString(),
                detail: `${stats.enrollments.toLocaleString()} course enrollments`,
                icon: Layers,
              },
            ]}
          />

          <ActionGrid label="Quick actions" items={quickItems} />

          <div className="semester-detail">
            <section className="card">
              <header className="record-heading">
                <div>
                  <h2>Course capacity</h2>
                  <p>Seats used by course this semester.</p>
                </div>
                <select
                  aria-label="Filter course capacity"
                  value={capacityFilter}
                  onChange={(event) => setCapacityFilter(event.target.value)}
                >
                  <option value="all">All courses</option>
                  <option value="near">80% full or higher</option>
                </select>
              </header>
              {courses.length ? (
                <ul className="course-occupancy">
                  {courses.map((course) => {
                    const pct =
                      course.capacity > 0
                        ? Math.min(100, Math.round((course.enrolled_count * 100) / course.capacity))
                        : 0;
                    const near = pct >= 80;
                    const full = course.enrolled_count >= course.capacity;
                    return (
                      <li key={course.id}>
                        <NavLink title={course.course_name} to={roster + "&course=" + course.id + "&status=Enrolled"}>
                          <span>
                            <strong>{course.course_code}</strong>
                            <small>{course.course_name}</small>
                          </span>
                          <span className="seat-total">
                            <span className="seat-percent">{pct}% filled</span> · {course.enrolled_count} / {course.capacity} seats
                            {full ? " · Full" : ""}
                          </span>
                          <progress
                            className={near ? "near-full" : undefined}
                            max={course.capacity}
                            value={filled * course.enrolled_count}
                            aria-label={`${course.course_code} ${pct}% seats filled`}
                          />
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="capacity-note">
                  {capacityFilter === "all"
                    ? "No active courses this semester."
                    : "No active courses are at or above 80% capacity."}
                </p>
              )}
            </section>

            <section className="card recent-card">
              <header className="record-heading">
                <div>
                  <h2>Recent enrollments</h2>
                  <p>Latest confirmed registrations.</p>
                </div>
                <NavLink className="drill-link" to={roster}>
                  View all
                  <ArrowUpRight aria-hidden="true" />
                </NavLink>
              </header>
              {profile.role === "viewer" ? (
                viewerRecentError ? (
                  <ErrorBox error={viewerRecentError} />
                ) : !viewerRecent ? (
                  <Loading />
                ) : viewerRecent.length ? (
                  <Table heads={["Course", "Date", "Status"]}>
                    {viewerRecent.map((row) => (
                      <tr key={row.id}>
                        <td className="mono">{row.courses?.course_code}</td>
                        <td>{fmt(row.enrolled_at)}</td>
                        <td>
                          <Badge text={row.status} />
                        </td>
                      </tr>
                    ))}
                  </Table>
                ) : (
                  <div className="dashboard-empty">
                    <ClipboardList aria-hidden="true" />
                    <p>No enrollments yet</p>
                  </div>
                )
              ) : recentEnrollments.length ? (
                <Table heads={["Student", "Course", "Date"]}>
                  {recentEnrollments.map((row) => (
                    <tr key={row.id}>
                      <td>
                        {row.students.last_name}, {row.students.first_name}
                      </td>
                      <td className="mono">{row.courses.course_code}</td>
                      <td>{fmt(row.enrolled_at)}</td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <div className="dashboard-empty">
                  <ClipboardList aria-hidden="true" />
                  <p>No enrollments yet</p>
                  {canEnroll && (
                    <NavLink className="button primary" to={`/enrollments/add?semester=${term?.id}`}>
                      Enroll the first student
                    </NavLink>
                  )}
                </div>
              )}
            </section>
          </div>
        </>
      ) : (
        <section className="card">
          <p className="capacity-note">
            An administrator can activate a semester in Settings to show enrollment and seat availability.
          </p>
        </section>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <header>
        <h2>{title}</h2>
      </header>
      {children}
    </section>
  );
}

function StudentsPage({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<Student[]>([]);
  const [searchParams] = useSearchParams();
  const query = searchParams.get("search") || "";
  const add = useLocation().pathname === "/students/add";
  const [editing, setEditing] = useState<Student | Partial<Student> | null>(add ? { status: "Active" } : null);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.state?.addStudent && profile.role !== "viewer") {
      setEditing({ status: "Active" });
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location, navigate, profile.role]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const viewer = profile.role === "viewer";

  const load = useCallback(() => {
    setError("");
    setLoading(true);
    return api<Student[]>("/api/students")
      .then((list) => setItems(Array.isArray(list) ? list : []))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = { ...Object.fromEntries(new FormData(event.currentTarget)), id: editing?.id || undefined };
    try {
      await api("/api/students", { method: editing?.id ? "PATCH" : "POST", body: JSON.stringify(body) });
      toast(editing?.id ? "Student details saved." : "Student added.");
      setEditing(null);
      void load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <>
      <SectionHeading
        title="Students"
        subtitle={viewer ? "Browse student records." : "Search and maintain student records."}
        action={
          !viewer && (
            <button
              type="button"
              className="button primary"
              onClick={() => {
                setError("");
                setEditing({ status: "Active" });
              }}
            >
              <Plus aria-hidden="true" />
              Add student
            </button>
          )
        }
      />
      {!editing && <ErrorBox error={error} onRetry={load} />}
      <Card title="Student records">
        {loading ? (
          <Loading />
        ) : (
          !error && (
            <RecordTable
              heads={viewer ? ["Student no.", "Student", "Status"] : ["Student no.", "Student", "Email", "Status", "Added", "Action"]}
              key={query}
              label="Search students"
              initialQuery={query}
              empty="No students found."
              rows={items.map((student) => ({
                key: student.id,
                status: student.status,
                search: [student.student_no, student.first_name, student.last_name, student.email, student.status].join(" "),
                cells: viewer
                  ? [
                      <span className="mono">{student.student_no}</span>,
                      student.last_name + ", " + student.first_name,
                      <Badge text={student.status} />,
                    ]
                  : [
                      <span className="mono">{student.student_no}</span>,
                      student.last_name + ", " + student.first_name,
                      student.email,
                      <Badge text={student.status} />,
                      fmt(student.created_at),
                      <div className="account-actions">
                        {profile.role === "admin" && (
                          <NavLink className="text-button" to={`/reports/student-enrollment?student=${student.id}`}>
                            View report
                            <span className="sr-only">
                              {" "}
                              for {student.first_name} {student.last_name}
                            </span>
                          </NavLink>
                        )}
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => {
                            setError("");
                            setEditing(student);
                          }}
                        >
                          Edit
                          <span className="sr-only">
                            {" "}
                            {student.first_name} {student.last_name}
                          </span>
                        </button>
                      </div>,
                    ],
              }))}
            />
          )
        )}
      </Card>
      {editing && (
        <Modal
          title={editing.id ? "Edit student" : "Add student"}
          onClose={() => {
            setEditing(null);
            setError("");
          }}
        >
          <ErrorBox error={error} />
          <StudentForm student={editing} onSubmit={save} />
        </Modal>
      )}
    </>
  );
}

function StudentForm({
  student,
  onSubmit,
}: {
  student: Partial<Student>;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="form-stack grouped-form">
      <fieldset>
        <legend>Student details</legend>
        <ValidatedInput label="Student number" name="student_no" defaultValue={student.student_no} required />
        <label>
          Status
          <select name="status" defaultValue={student.status || "Active"}>
            <option>Active</option>
            <option>Inactive</option>
            <option>Graduated</option>
            <option>Dropped</option>
          </select>
        </label>
        <ValidatedInput label="First name" name="first_name" defaultValue={student.first_name} required />
        <ValidatedInput label="Last name" name="last_name" defaultValue={student.last_name} required />
        <label>
          Middle name
          <input name="middle_name" defaultValue={student.middle_name} />
        </label>
        <label>
          Birthdate
          <input type="date" name="birthdate" defaultValue={student.birthdate} />
        </label>
        <label>
          Gender
          <select name="gender" defaultValue={student.gender || ""}>
            <option value="">Not specified</option>
            <option>Male</option>
            <option>Female</option>
            <option>Other</option>
          </select>
        </label>
      </fieldset>
      <fieldset>
        <legend>Contact information</legend>
        <ValidatedInput label="Email" type="email" name="email" defaultValue={student.email} required />
        <label>
          Phone
          <input name="phone" defaultValue={student.phone} />
        </label>
        <label className="span-2">
          Address
          <textarea name="address" defaultValue={student.address} />
        </label>
      </fieldset>
      <button type="submit" className="button primary">
        Save student
      </button>
    </form>
  );
}

function courseInitials(code: string) {
  const clean = code.replace(/\s+/g, "").toUpperCase();
  return clean.slice(0, 5) || "CR";
}

const cardTints = ["warm", "sage", "stone"] as const;

function CoursesPage({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<Course[]>([]);
  const add = useLocation().pathname === "/courses/add";
  const newCourse = { units: 3, capacity: 40, is_active: true };
  const [editing, setEditing] = useState<Partial<Course> | null>(add ? newCourse : null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState("");
  const [attempt, setAttempt] = useState(0);
  const toast = useToast();

  const reload = useCallback(() => {
    setError("");
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api<Course[]>("/api/courses", { signal: controller.signal })
      .then((list) => {
        if (active) setItems(Array.isArray(list) ? list : []);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Unable to load courses right now.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  function edit(course: Partial<Course> | null) {
    setError("");
    setEditing(course);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      id: editing?.id || undefined,
      course_code: form.get("course_code"),
      course_name: form.get("course_name"),
      units: Number(form.get("units")),
      capacity: Number(form.get("capacity")),
      description: form.get("description"),
      is_active: form.get("is_active") === "on",
    };
    try {
      await api("/api/courses", { method: editing?.id ? "PATCH" : "POST", body: JSON.stringify(body) });
      toast(editing?.id ? "Course details saved." : "Course added.");
      edit(null);
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const visibleCourses = items.filter(
    (course) =>
      [course.course_code, course.course_name, course.description ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) && (!availability || course.is_active === (availability === "active"))
  );

  return (
    <>
      <SectionHeading
        title="Courses"
        subtitle={
          profile.role === "viewer"
            ? "Browse offered courses and seat capacity."
            : "Manage offered courses, unit loads, and seat capacity."
        }
        action={
          profile.role === "admin" && (
            <button type="button" className="button primary" onClick={() => edit(newCourse)}>
              <Plus aria-hidden="true" />
              Add course
            </button>
          )
        }
      />
      {!editing && <ErrorBox error={error} onRetry={reload} />}
      {loading ? (
        <section className="card">
          <Loading label="Loading courses..." />
        </section>
      ) : (
        !error && !items.length && (
          <section className="card">
            <p className="capacity-note">No courses available yet.</p>
          </section>
        )
      )}

      {!loading && items.length > 0 && (
        <div className="card course-toolbar">
          <label className="course-search-label">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search courses, codes, descriptions..."
              aria-label="Search courses"
            />
          </label>
          <div className="filter-pills" role="group" aria-label="Filter courses by status">
            {[
              { value: "", label: "All" },
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                className={`filter-pill${availability === option.value ? " is-active" : ""}`}
                aria-pressed={availability === option.value}
                onClick={() => setAvailability(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {!loading && items.length > 0 && (
        <p className="course-count-note">
          Showing {visibleCourses.length} of {items.length} courses
        </p>
      )}

      {!loading && items.length > 0 && !visibleCourses.length && (
        <section className="card">
          <p className="capacity-note">No matching courses.</p>
        </section>
      )}

      {!loading && visibleCourses.length > 0 && (
        <div className="course-grid">
          {visibleCourses.map((course, idx) => {
            const num = String(idx + 1).padStart(2, "0");
            const tint = cardTints[idx % cardTints.length];
            return (
              <article className="numbered-card" data-tint={tint} key={course.id}>
                <div className="numbered-card-banner">
                  <span className="numbered-card-icon" aria-hidden="true">
                    <BookOpen />
                  </span>
                  <span className="numbered-card-index">{num}</span>
                  <span className="numbered-card-initials" aria-hidden="true">
                    {courseInitials(course.course_code)}
                  </span>
                </div>
                <div className="numbered-card-body">
                  <div className="numbered-card-meta">
                    <span className="course-code-tag">{course.course_code}</span>
                    <Badge text={course.is_active ? "Active" : "Inactive"} />
                  </div>
                  <h2>{course.course_name}</h2>
                  <p>{course.description || "No description provided."}</p>
                  <div className="chip-row">
                    <span className="tag-chip">{course.units} units</span>
                    <span className="tag-chip">{course.capacity} seats</span>
                  </div>
                </div>
                <footer className="numbered-card-footer">
                  {profile.role !== "viewer" ? (
                    <button type="button" className="numbered-card-action" onClick={() => edit(course)}>
                      <span>
                        Edit course
                        <span className="sr-only"> {course.course_code}</span>
                      </span>
                      <ArrowUpRight aria-hidden="true" />
                    </button>
                  ) : (
                    <NavLink className="numbered-card-action" to={`/enrollments?course=${course.id}`}>
                      <span>View enrollments</span>
                      <ArrowUpRight aria-hidden="true" />
                    </NavLink>
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {editing && (
        <Modal title={editing.id ? "Edit course" : "Add course"} onClose={() => edit(null)}>
          <ErrorBox error={error} />
          <form onSubmit={save} className="form-stack grouped-form">
            <fieldset>
              <legend>Course details</legend>
              <ValidatedInput label="Course code" name="course_code" defaultValue={editing.course_code} required />
              <ValidatedInput label="Course name" name="course_name" defaultValue={editing.course_name} required />
              <ValidatedInput label="Units" type="number" name="units" min="1" defaultValue={editing.units} required />
              <ValidatedInput label="Capacity" type="number" name="capacity" min="1" defaultValue={editing.capacity} required />
              <label className="span-2">
                Description
                <textarea name="description" defaultValue={editing.description} />
              </label>
              <label className="check span-2">
                <input type="checkbox" name="is_active" defaultChecked={editing.is_active} />
                Active course
              </label>
            </fieldset>
            <button type="submit" className="button primary">
              Save course
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

function EnrollmentsPage({ profile }: { profile: Profile }) {
  const [items, setItems] = useState<any[]>([]);
  const [meta, setMeta] = useState<Meta>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const viewer = profile.role === "viewer";
  const dedicated = location.pathname === "/enrollments/add";
  const legacyForm = !viewer && !dedicated && params.get("action") === "enroll";
  const semester = params.get("semester");
  const course = params.get("course");
  const student = params.get("student");
  const fromReport = profile.role === "admin" && params.get("from") === "student-report";
  const current = location.pathname === "/enrollments/current";
  const currentTermOnly = current || params.get("term") === "current";
  const rosterStatus = current ? "Enrolled" : params.get("status");

  const load = useCallback(
    () =>
      Promise.all([
        dedicated ? Promise.resolve([]) : api<any[]>("/api/enrollments" + location.search),
        api<Meta>("/api/meta"),
      ])
        .then(([enrollments, options]) => {
          setItems(Array.isArray(enrollments) ? enrollments : []);
          setMeta(options);
          setError("");
        })
        .catch((cause) => setError((cause as Error).message)),
    [location.search, dedicated]
  );

  useEffect(() => {
    void load();
  }, [load]);

  function closeLegacyForm() {
    const query = new URLSearchParams(params);
    query.delete("action");
    setFormError("");
    navigate({ search: query.toString() }, { replace: true });
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const values = new FormData(event.currentTarget);
    const student_id = Number(values.get("student_id"));
    const course_id = Number(values.get("course_id"));
    const semester_id = Number(values.get("semester_id"));
    setSaving(true);
    setFormError("");
    try {
      await api("/api/enrollments", {
        method: "POST",
        body: JSON.stringify({ student_id, course_id, semester_id, status: "Enrolled" }),
      });
      toast("Enrollment saved.");
      if (dedicated) navigate(fromReport ? `/reports/student-enrollment?student=${student_id}` : `/enrollments?semester=${semester_id}`);
      else closeLegacyForm();
    } catch (cause) {
      setFormError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(id: number, status: string) {
    setError("");
    try {
      await api("/api/enrollments", { method: "PATCH", body: JSON.stringify({ id, status }) });
      toast(status === "Dropped" ? "Enrollment dropped." : "Enrollment restored.");
      void load();
    } catch (cause) {
      setError((cause as Error).message);
    }
  }

  const form = meta && (
    <EnrollmentForm
      key={location.key}
      meta={meta}
      student={student}
      course={course}
      semester={semester}
      busy={saving}
      error={formError}
      onSubmit={create}
    />
  );

  if (dedicated && !viewer)
    return (
      <>
        <SectionHeading
          title="Enroll a student"
          subtitle="Select the student, course, and semester to create an enrollment."
          action={
            <NavLink
              className="button"
              to={fromReport ? `/reports/student-enrollment?student=${encodeURIComponent(student || "")}` : "/enrollments/current"}
            >
              <ClipboardList aria-hidden="true" />
              {fromReport ? "Back to student report" : "Current enrolled"}
            </NavLink>
          }
        />
        <ErrorBox error={error} onRetry={load} />
        {form ? (
          <Card title="Enrollment details">{form}</Card>
        ) : (
          !error && (
            <Card title="Enrollment details">
              <Loading />
            </Card>
          )
        )}
      </>
    );

  const query = new URLSearchParams();
  if (semester) query.set("semester", semester);
  if (course) query.set("course", course);
  const addPath = "/enrollments/add" + (query.size ? "?" + query.toString() : "");
  const visibleItems = items.filter(
    (item) =>
      (!currentTermOnly || meta?.semesters.some((term) => term.is_active && term.id === item.semester_id)) &&
      (!semester || String(item.semester_id) === semester) &&
      (!course || String(item.course_id) === course) &&
      (!rosterStatus || item.status === rosterStatus)
  );

  return (
    <>
      <SectionHeading
        title={current ? "Current enrollments" : location.pathname.endsWith("/history") ? "Enrollment history" : "Enrollments"}
        subtitle={viewer ? "Browse student enrollments by semester and course." : "Review enrollments and update their status."}
        action={
          !viewer && (
            <NavLink className="button primary" to={addPath}>
              <Plus aria-hidden="true" />
              Enroll student
            </NavLink>
          )
        }
      />
      <ErrorBox error={error} onRetry={load} />
      <Card title="Enrollment records">
        {!meta && !error ? (
          <Loading />
        ) : (
          meta && (
            <RecordTable
              heads={viewer ? ["Student", "Course", "Term", "Status"] : ["Student", "Course", "Term", "Status", "Action"]}
              label="Search enrollments"
              empty="No enrollments yet."
              rows={visibleItems.map((row) => {
                const studentName = [row.students?.last_name, row.students?.first_name].filter(Boolean).join(", ");
                const term = [row.semesters?.academic_years?.year_label, row.semesters?.name].filter(Boolean).join(" · ");
                const cells: React.ReactNode[] = [
                  <>
                    <strong className="mono">{row.students?.student_no}</strong>
                    <small>{studentName}</small>
                  </>,
                  <span className="mono">{row.courses?.course_code}</span>,
                  term,
                  <Badge text={row.status} />,
                ];
                if (!viewer)
                  cells.push(
                    row.status === "Completed" ? (
                      "-"
                    ) : (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void updateStatus(row.id, row.status === "Enrolled" ? "Dropped" : "Enrolled")}
                      >
                        {row.status === "Enrolled" ? "Drop" : "Restore"}
                      </button>
                    )
                  );
                return {
                  key: row.id,
                  status: row.status,
                  cells,
                  search: [row.students?.student_no, studentName, row.courses?.course_code, term, row.status].join(" "),
                };
              })}
            />
          )
        )}
      </Card>
      {legacyForm && form && (
        <Modal title="Enroll student" onClose={closeLegacyForm}>
          {form}
        </Modal>
      )}
    </>
  );
}

function EnrollmentForm({
  meta,
  student: initialStudent,
  course,
  semester,
  busy,
  error,
  onSubmit,
}: {
  meta: Meta;
  student: string | null;
  course: string | null;
  semester: string | null;
  busy: boolean;
  error: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const [studentId, setStudentId] = useState(
    meta.students.some((item) => String(item.id) === initialStudent) ? initialStudent ?? "" : ""
  );
  const [courseId, setCourseId] = useState(
    String(meta.courses.some((item) => String(item.id) === course) ? course : "")
  );
  const [semesterId, setSemesterId] = useState(
    String(
      meta.semesters.some((term) => String(term.id) === semester)
        ? semester
        : meta.semesters.find((term) => term.is_active)?.id ?? ""
    )
  );
  const student = meta.students.find((item) => String(item.id) === studentId);
  const selectedCourse = meta.courses.find((item) => String(item.id) === courseId);
  const term = meta.semesters.find((item) => String(item.id) === semesterId);
  const missing = !meta.students.length || !meta.courses.length || !meta.semesters.length;
  return (
    <form className="enrollment-form" onSubmit={onSubmit}>
      <div className="enrollment-fields form-stack">
        <ErrorBox error={error} />
        {missing && (
          <p className="alert error" role="status">
            Add at least one student, course, and semester before enrolling a student.
          </p>
        )}
        <label>
          Student
          <select
            name="student_id"
            aria-label="Student"
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
            required
          >
            <option value="" disabled>
              Select a student
            </option>
            {meta.students.map((item) => (
              <option value={item.id} key={item.id}>
                {item.student_no} · {item.last_name}, {item.first_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Course
          <select
            name="course_id"
            aria-label="Course"
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            required
          >
            <option value="" disabled>
              Select a course
            </option>
            {meta.courses.map((item) => (
              <option value={item.id} key={item.id}>
                {item.course_code} · {item.course_name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Semester
          <select
            name="semester_id"
            aria-label="Semester"
            value={semesterId}
            onChange={(event) => setSemesterId(event.target.value)}
            required
          >
            <option value="" disabled>
              Select a semester
            </option>
            {meta.semesters.map((item) => (
              <option value={item.id} key={item.id}>
                {item.academic_years?.year_label} · {item.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <aside className="enrollment-summary" aria-label="Enrollment summary">
        <h3>Enrollment summary</h3>
        <dl>
          <div>
            <dt>Student</dt>
            <dd>{student ? student.first_name + " " + student.last_name : "Select a student"}</dd>
          </div>
          <div>
            <dt>Course</dt>
            <dd>{selectedCourse ? selectedCourse.course_code + " · " + selectedCourse.course_name : "Select a course"}</dd>
          </div>
          <div>
            <dt>Semester</dt>
            <dd>{term ? [term.name, term.academic_years?.year_label].filter(Boolean).join(" · ") : "Select a semester"}</dd>
          </div>
        </dl>
        <button className="button primary" type="submit" disabled={busy || missing}>
          {busy ? "Saving..." : "Save enrollment"}
        </button>
      </aside>
    </form>
  );
}

function Reports() {
  const [data, setData] = useState<DashboardData>();
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setError("");
    setData(undefined);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    Promise.all([
      api<DashboardData>("/api/dashboard", { signal: controller.signal }),
      api<any[]>("/api/enrollments", { signal: controller.signal }),
    ])
      .then(([a, b]) => {
        if (!active) return;
        setData(a);
        setEnrollments(Array.isArray(b) ? b : []);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Unable to load reports right now.");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  const statuses = useMemo(
    () =>
      enrollments.reduce((a, e) => {
        a[e.status] = (a[e.status] || 0) + 1;
        return a;
      }, {} as Record<string, number>),
    [enrollments]
  );

  if (error) {
    return (
      <>
        <SectionHeading title="Reports" subtitle="Enrollment and course capacity summaries for the current term." />
        <ErrorBox error={error} onRetry={retry} />
      </>
    );
  }

  if (!data)
    return (
      <>
        <SectionHeading title="Reports" subtitle="Enrollment and course capacity summaries for the current term." />
        <section className="card">
          <Loading label="Loading reports..." />
        </section>
      </>
    );

  const courseCounts = Array.isArray(data.courseCounts) ? data.courseCounts : [];

  return (
    <>
      <SectionHeading title="Reports" subtitle="Enrollment and course capacity summaries for the current term." />
      <StatStrip
        label="Operational totals"
        items={[
          { label: "Total students", value: data.stats.activeStudents, icon: Users },
          { label: "Total enrollments", value: enrollments.length, icon: ClipboardList },
          { label: "Currently enrolled", value: statuses.Enrolled || 0, icon: BookOpen },
          { label: "Dropped", value: statuses.Dropped || 0, icon: Layers },
        ]}
      />
      <Card title="Course utilization">
        {courseCounts.length ? (
          <Table heads={["Course", "Enrolled", "Capacity", "Percent filled"]}>
            {courseCounts.map((c) => {
              const pct = c.capacity > 0 ? Math.min(100, Math.round((c.enrolled_count * 100) / c.capacity)) : 0;
              return (
                <tr key={c.id}>
                  <td>
                    <strong className="mono">{c.course_code}</strong> · {c.course_name}
                  </td>
                  <td>{c.enrolled_count}</td>
                  <td>{c.capacity}</td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div className="progress" style={{ flex: 1 }}>
                        <span style={{ width: `${pct}%` }} />
                      </div>
                      <span className="seat-percent">{pct}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        ) : (
          <p className="capacity-note">No active courses to report yet.</p>
        )}
      </Card>
    </>
  );
}

function SettingsPage() {
  const path = useLocation().pathname;
  const [meta, setMeta] = useState<Meta>();
  const [error, setError] = useState("");
  const toast = useToast();
  const load = useCallback(
    () =>
      api<Meta>("/api/meta")
        .then(setMeta)
        .catch((e) => setError(e.message)),
    []
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function add(e: FormEvent<HTMLFormElement>, type: string) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = Object.fromEntries(new FormData(form));
    if (!f.requests_open) delete f.requests_open;
    if (!f.requests_close) delete f.requests_close;
    await api("/api/meta", {
      method: "POST",
      body: JSON.stringify({
        ...f,
        type,
        academic_year_id: f.academic_year_id ? Number(f.academic_year_id) : undefined,
        is_active: f.is_active === "on",
      }),
    });
    form.reset();
    toast(type === "year" ? "Academic year added." : "Semester added.");
    void load();
  }

  if (!meta)
    return error ? (
      <ErrorBox error={error} onRetry={load} />
    ) : (
      <section className="card">
        <Loading />
      </section>
    );

  return (
    <>
      <SectionHeading
        title={path.endsWith("/years") ? "Academic years" : path.endsWith("/semesters") ? "Semesters" : "Academic settings"}
        subtitle="Manage academic periods and student course request windows."
      />
      <ErrorBox error={error} />
      <div className="settings-grid">
        {path !== "/settings/semesters" && (
          <Card title="Academic years">
            <form onSubmit={(e) => add(e, "year").catch((err) => setError(err.message))} className="inline-form">
              <label>
                Academic year
                <input name="year_label" placeholder="2026-2027" required />
              </label>
              <label className="check">
                <input name="is_active" type="checkbox" />
                Active
              </label>
              <button type="submit" className="button primary">
                Add
              </button>
            </form>
            {!meta.years.length && <p className="capacity-note">No academic years configured.</p>}
            {meta.years.map((y) => (
              <div className="list-row" key={y.id}>
                <strong>{y.year_label}</strong>
                <Badge text={y.is_active ? "Active" : "Inactive"} />
              </div>
            ))}
          </Card>
        )}

        {path !== "/settings/years" && (
          <Card title="Semesters">
            <form
              onSubmit={(e) => add(e, "semester").catch((err) => setError(err.message))}
              className="form-stack settings-form-pad"
            >
              <label>
                Academic year
                <select name="academic_year_id" required>
                  {meta.years.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.year_label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Semester name
                <input name="name" placeholder="1st Semester" required />
              </label>
              <div className="form-grid">
                <label>
                  Starts
                  <input type="date" name="start_date" required />
                </label>
                <label>
                  Ends
                  <input type="date" name="end_date" required />
                </label>
              </div>
              <div className="form-grid">
                <label>
                  Requests open
                  <input name="requests_open" type="date" />
                </label>
                <label>
                  Requests close
                  <input name="requests_close" type="date" />
                </label>
              </div>
              <label className="check">
                <input name="is_active" type="checkbox" />
                Set active
              </label>
              <button type="submit" className="button primary">
                Add semester
              </button>
            </form>
            {!meta.semesters.length && <p className="capacity-note">No semesters configured.</p>}
            {meta.semesters.map((s) => (
              <div className="semester-item" key={s.id}>
                <div className="semester-item-head">
                  <div>
                    <strong>{s.name}</strong>
                    <small>{s.academic_years?.year_label}</small>
                  </div>
                  <Badge text={s.is_active ? "Active" : "Inactive"} />
                </div>
                <form
                  className="inline-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    try {
                      await api("/api/meta", {
                        method: "PATCH",
                        body: JSON.stringify({ id: s.id, ...Object.fromEntries(new FormData(event.currentTarget)) }),
                      });
                      setError("");
                      toast("Request window saved.");
                      await load();
                    } catch (err) {
                      setError((err as Error).message);
                    }
                  }}
                >
                  <label>
                    Requests open
                    <input type="date" name="requests_open" defaultValue={s.requests_open || ""} />
                  </label>
                  <label>
                    Requests close
                    <input type="date" name="requests_close" defaultValue={s.requests_close || ""} />
                  </label>
                  <button type="submit" className="button">
                    Save window
                  </button>
                </form>
              </div>
            ))}
          </Card>
        )}
      </div>
    </>
  );
}

function UsersPage() {
  const [selected, setSelected] = useState<Profile | null>(null);
  const [role, setRole] = useState("registrar");
  const [users, setUsers] = useState<Profile[]>([]);
  const add = useLocation().pathname === "/users/add";
  const [open, setOpen] = useState(add);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const toast = useToast();
  const load = useCallback(() => {
    setError("");
    setLoading(true);
    return api<Profile[]>("/api/users")
      .then((list) => setUsers(Array.isArray(list) ? list : []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await api("/api/users", { method: "POST", body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget))) });
      setOpen(false);
      toast("System user created.");
      void load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function toggle(u: Profile) {
    await api("/api/users", { method: "PATCH", body: JSON.stringify({ id: u.id, is_active: !u.is_active }) });
    toast(u.is_active ? "Account deactivated." : "Account activated.");
    void load();
  }

  return (
    <>
      <SectionHeading
        title="System users"
        subtitle="Manage role assignments and account access."
        action={
          <button
            type="button"
            className="button primary"
            onClick={() => {
              setRole("registrar");
              setOpen(true);
            }}
          >
            <Plus aria-hidden="true" />
            Add user
          </button>
        }
      />
      <ErrorBox error={error} onRetry={load} />
      <Card title="Accounts">
        {loading ? (
          <Loading />
        ) : (
          <RecordTable
            heads={["Name", "Email", "Role", "Status", "Actions"]}
            label="Search accounts"
            empty="No accounts found."
            rows={users.map((user) => ({
              key: user.id,
              status: user.is_active ? "Active" : "Inactive",
              search: [user.full_name, user.username, user.email, user.role].join(" "),
              cells: [
                <>
                  <strong>{user.full_name}</strong>
                  <small>@{user.username}</small>
                </>,
                user.email,
                <span className="account-role">{user.role}</span>,
                <Badge text={user.is_active ? "Active" : "Inactive"} />,
                <div className="account-actions">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setSelected(user);
                      setRole(user.role);
                      setError("");
                    }}
                  >
                    Edit role
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setError("");
                      void toggle(user).catch((cause) => setError((cause as Error).message));
                    }}
                  >
                    {user.is_active ? "Deactivate" : "Activate"}
                  </button>
                </div>,
              ],
            }))}
          />
        )}
      </Card>
      <AccountLog key={JSON.stringify(users)} />
      {selected && (
        <Modal title="Edit account role" onClose={() => setSelected(null)}>
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const values = Object.fromEntries(new FormData(e.currentTarget));
              try {
                await api("/api/users", { method: "PATCH", body: JSON.stringify({ ...values, id: selected.id }) });
                setSelected(null);
                setError("");
                toast("Account role updated.");
                await load();
              } catch (err) {
                setError((err as Error).message);
              }
            }}
          >
            <strong>{selected.email}</strong>
            <ErrorBox error={error} />
            <label>
              Role
              <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
                {["student", "registrar", "viewer", "admin"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {role === "student" && (
              <label>
                Verified student number
                <input name="student_no" required />
              </label>
            )}
            <button type="submit" className="button primary">
              Save role
            </button>
          </form>
        </Modal>
      )}
      {open && (
        <Modal title="Create system user" onClose={() => setOpen(false)}>
          <form onSubmit={create} className="form-stack">
            <ErrorBox error={error} />
            <label>
              Full name
              <input name="full_name" required />
            </label>
            <label>
              Username
              <input name="username" required />
            </label>
            <label>
              Email
              <input type="email" name="email" required />
            </label>
            <label>
              Temporary password
              <input type="password" name="password" minLength={8} required />
            </label>
            <label>
              Role
              <select name="role" value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="student">Student</option>
                <option value="registrar">Registrar</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Administrator</option>
              </select>
            </label>
            {role === "student" && (
              <label>
                Verified student number
                <input name="student_no" required />
                <small>Use the email on this student record.</small>
              </label>
            )}
            <button type="submit" className="button primary">
              Create user
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

export default function App() {
  const [profile, setProfile] = useState<Profile | null>();
  useEffect(() => {
    let version = 0;
    const sync = async () => {
      const request = ++version;
      const { data } = await supabase.auth.getSession();
      if (request !== version) return;
      if (!data.session) {
        setProfile(null);
        return;
      }
      try {
        const next = await api<Profile>("/api/me");
        if (request === version) setProfile(next);
      } catch {
        if (request === version) setProfile(null);
      }
    };
    sync();
    const { data } = supabase.auth.onAuthStateChange(() => {
      setTimeout(sync, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return (
    <ThemeProvider>
      {profile === undefined ? (
        <main className="content">
          <section className="card">
            <Loading label="Loading SEIS..." />
          </section>
        </main>
      ) : (
        <Routes>
          <Route path="/login" element={profile ? <Navigate to="/dashboard" /> : <Login />} />
          <Route path="*" element={profile ? <Shell key={profile.id + profile.role} profile={profile} /> : <Navigate to="/login" />} />
        </Routes>
      )}
    </ThemeProvider>
  );
}
