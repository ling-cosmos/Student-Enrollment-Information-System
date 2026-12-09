import { AccountLog, EnrollmentPortal } from "./EnrollmentPortal";
import { routesFor } from "./navigation";
import { StudentEnrollmentReport } from "./StudentEnrollmentReport";
import { AcademicPage, ReportPage } from "./AcademicPages";
import { TopNavigation } from "./TopNavigation";
import { SecurityAlertsPage } from "./SecurityAlerts";
import { Badge, Loading, RecordTable, SectionHeading, Table, ToastProvider, ValidatedInput, useToast } from "./WorkspaceUI";
import { ChangePasswordModal, PasswordField } from "./Password";
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, ClipboardList, BookOpen, Users, ArrowUpRight, GraduationCap, KeyRound, LogOut, Moon, Plus, Search, Sun, X } from "lucide-react";
import { api, API_URL, Course, Profile, Student, supabase } from "./lib";


type DashboardData = { stats:{enrolledStudents:number;activeStudents:number;available:number;enrollments:number;capacity:number;occupied:number}; activeSemester?:{id:number;name:string;academic_years?:{year_label:string}}; recentEnrollments:{id:number;enrolled_at:string;students:{first_name:string;last_name:string};courses:{course_code:string}}[]; courseCounts:(Course&{enrolled_count:number})[] };
type Meta = { years:any[]; semesters:any[]; students:Student[]; courses:Course[] };
const fmt = (date:string) => new Intl.DateTimeFormat("en-US",{dateStyle:"medium"}).format(new Date(date));

type LoginErrors = { email?: string; password?: string };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_SECONDS = 30;

function validateLogin(email: string, password: string): LoginErrors {
  const errors: LoginErrors = {};
  if (!email) errors.email = "Enter your email address.";
  else if (email.length > 254) errors.email = "Email address is too long.";
  else if (!EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address, like name@umindanao.edu.ph.";
  if (!password) errors.password = "Enter your password.";
  else if (password.length < 6) errors.password = "Password must be at least 6 characters.";
  else if (password.length > 72) errors.password = "Password must be 72 characters or fewer.";
  return errors;
}

function signInMessage(error: { message: string; status?: number; code?: string }) {
  const text = error.message.toLowerCase();
  if (error.code === "invalid_credentials" || text.includes("invalid login credentials")) return "Incorrect email or password.";
  if (error.code === "email_not_confirmed" || text.includes("email not confirmed")) return "Your email address is not confirmed yet. Check your inbox for the confirmation link.";
  if (error.status === 429 || text.includes("rate limit")) return "Too many sign-in attempts. Wait a minute and try again.";
  if (!error.status || text.includes("fetch")) return "Can't reach the sign-in service. Check your internet connection and try again.";
  if (error.status >= 500) return "The sign-in service is having problems. Please try again later.";
  return error.message;
}

// Sends the typed email through the backend's ML layer first. Returns an error message, or "" when clean.
async function securityPrecheck(email: string) {
  try {
    const response = await fetch(`${API_URL}/api/security/check`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email }) });
    if (response.ok) return { blocked: false, message: "" };
    const payload = await response.json().catch(() => ({}));
    if (payload.code === "SQLI_BLOCKED") return { blocked: true, message: payload.error as string };
    return { blocked: false, message: payload.error || "SEIS could not verify this sign-in. Please try again." };
  } catch {
    return { blocked: false, message: "Can't reach the SEIS server. Check that it is running and try again." };
  }
}

function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [security, setSecurity] = useState("");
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
      setFailures(0); setLockedUntil(Date.now() + LOCK_SECONDS * 1000); setNow(Date.now());
      setError(`${message} Too many failed attempts, so sign-in is paused for ${LOCK_SECONDS} seconds.`.trim());
    } else setFailures(count);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || locked) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    setError(""); setSecurity("");
    const formElement = event.currentTarget;
    const problems = validateLogin(email, password);
    const showProblems = () => {
      setFields(problems);
      (formElement.querySelector(problems.email ? "#email" : "#password") as HTMLInputElement | null)?.focus();
    };
    // Nothing typed in the email box: nothing for the model to check yet.
    if (!email) { showProblems(); return; }
    setFields({});
    setBusy(true);
    try {
      // The ML security check runs before the format checks, so an injection
      // like "admin' OR 1=1 --" is flagged and reported even though it is not a valid email.
      const check = await securityPrecheck(email);
      if (check.blocked) { setSecurity(check.message); failed(); return; }
      if (problems.email || problems.password) { showProblems(); return; }
      if (check.message) { setError(check.message); return; }

      const result = await supabase.auth.signInWithPassword({ email, password });
      if (result.error) { failed(signInMessage(result.error)); return; }

      try {
        await api<Profile>("/api/me");
      } catch (cause) {
        await supabase.auth.signOut();
        const message = (cause as Error).message;
        setError(message === "Inactive account" ? "Your account is deactivated. Please contact the SEIS administrator."
          : `You signed in, but SEIS could not load your account (${message}). Please try again.`);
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
  return <main className="signin theme-light">
    <aside className="signin-brand">
      <div className="signin-identity"><strong>SEIS</strong></div>
      <div className="signin-story">
        <GraduationCap className="cap-tile"/><p className="signin-kicker">Academic administration</p>
        <h2>Student &amp; Enrollment<br/><em>Information System</em></h2>
      </div>
    </aside>
    <section className="signin-panel">

      <h1>Welcome to SEIS</h1>
      <p>Sign in with your account.</p>
      {security && <div role="alert" className="alert error security"><strong>Security check:</strong> {security}</div>}
      {error && <div role="alert" className="alert error">{error}</div>}
      <form onSubmit={submit} className="form-stack" noValidate>
        <div className="validated-field">
          <label htmlFor="email">Email</label>
          <input id="email" type="email" name="email" autoComplete="username" placeholder="name@umindanao.edu.ph" maxLength={254}
            aria-invalid={fields.email ? true : undefined} aria-describedby={fields.email ? "email-error" : undefined}
            onInput={() => fields.email && setFields({ ...fields, email: undefined })}/>
          {fields.email && <small className="field-error" id="email-error">{fields.email}</small>}
        </div>
        <PasswordField label="Password" name="password" current error={fields.password}
          onInput={() => fields.password && setFields({ ...fields, password: undefined })}/>
        <button className="button primary" disabled={busy || locked}>{busy ? "Signing in…" : locked ? `Try again in ${wait}s` : "Sign in"}</button>
      </form>

    </section>
  </main>;
}

function Shell({profile}:{profile:Profile}) {
  const staff = profile.role === "admin" || profile.role === "registrar";
  const [changingPassword,setChangingPassword]=useState(false);
  const nav=useNavigate();
  const location = useLocation();
  function page(path:string) {
    if (path === "/dashboard") return profile.role === "student" ? <EnrollmentPortal student firstName={profile.full_name.split(" ")[0]}/> : <Dashboard profile={profile}/>;
    if (path === "/my/enroll") return <EnrollmentPortal student dedicated/>;
    if (path === "/my/password") return <ChangePasswordModal onClose={()=>nav("/dashboard")}/>;
    if (path.startsWith("/my/")) return <AcademicPage path={path}/>;
    if (path === "/reports/student-enrollment") return <StudentEnrollmentReport/>;
    if (path.startsWith("/reports/")) return <ReportPage path={path}/>;
    if (path.startsWith("/students")) return <StudentsPage profile={profile}/>;
    if (path.startsWith("/enrollments")) return <EnrollmentsPage profile={profile}/>;
    if (path.startsWith("/courses")) return <CoursesPage profile={profile}/>;
    if (path.startsWith("/users")) return <UsersPage/>;
    if (path === "/security") return <SecurityAlertsPage/>;
    return <SettingsPage/>;
  }
  return <div className="app-shell theme-light"><ToastProvider><div className="workspace"><TopNavigation profile={profile} onPassword={() => setChangingPassword(true)}/><main className={`content${location.pathname !== "/dashboard" ? " section-content" : ""}`}><Routes>
    {routesFor(profile.role).map(({path}) => <Route key={path} path={path} element={<section key={path}>{page(path)}</section>}/>)}
    {profile.role !== "student" && <><Route path="/enrollments" element={<EnrollmentsPage profile={profile}/>}/><Route path="/reports" element={<Reports/>}/></>}
    {staff && <Route path="/requests" element={<EnrollmentPortal student={false}/>}/>}
    {profile.role==="admin" && <Route path="/settings" element={<SettingsPage/>}/>}
    <Route path="*" element={<Navigate replace to="/dashboard"/>}/></Routes></main></div>{changingPassword&&<ChangePasswordModal onClose={()=>setChangingPassword(false)}/>}</ToastProvider></div>
}

function ErrorBox({error}:{error:string}){return error?<div className="alert error" role="alert">{error}</div>:null}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog ref={dialog} className="modal" aria-labelledby={titleId} onCancel={onClose}>
    <header><h2 id={titleId}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X/></button></header>
    {children}
  </dialog>;
}

function useEntranceProgress(ready:boolean) {
  const [reduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)"));
  const [progress,setProgress] = useState(reduce.matches ? 1 : 0);
  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    const start = performance.now();
    function tick(now:number) {
      const t = reduce.matches ? 1 : Math.min(1,(now-start)/680);
      setProgress(1-(1-t)**3);
      if (t<1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [ready, reduce]);
  return progress;
}

function Dashboard({profile}:{profile:Profile}) {
  const [data,setData] = useState<DashboardData>();
  const [capacityFilter,setCapacityFilter] = useState("all");
  const [error,setError] = useState("");
  useEffect(() => { api<DashboardData>("/api/dashboard").then(setData).catch(e => setError(e.message)); }, []);
  const [viewerRecent,setViewerRecent] = useState<{id:number;enrolled_at:string;status:string;courses?:{course_code:string}}[]>();
  const [viewerRecentError,setViewerRecentError] = useState("");
  const termId = data?.activeSemester?.id;
  useEffect(() => {
    if (profile.role !== "viewer" || !termId) return;
    const controller = new AbortController();
    api<NonNullable<typeof viewerRecent>>(`/api/enrollments?semester=${termId}`, {signal:controller.signal})
      .then(rows => {if (!controller.signal.aborted) setViewerRecent(rows.slice(0,5));})
      .catch(error => {if (!controller.signal.aborted) setViewerRecentError(error.message);});
    return () => controller.abort();
  }, [profile.role, termId]);
  const filled = useEntranceProgress(Boolean(data));
  if (!data) return <><SectionHeading title="Enrollment overview" subtitle=""/>{error ? <ErrorBox error={error}/> : <Loading/>}</>;
  const {stats,activeSemester:term} = data;
  const canEnroll = Boolean(term) && profile.role !== "viewer";
  const roster = term ? `/enrollments?semester=${term.id}` : "/enrollments";
  const courses = data.courseCounts.filter(course => capacityFilter === "all" || course.enrolled_count >= course.capacity * 0.8);
  const metrics = [
    {label:"Students enrolled", value:stats.enrolledStudents, icon:Users},
    {label:"Course enrollments", value:stats.enrollments, icon:ClipboardList},
    {label:"Seats available", value:stats.available, icon:BookOpen}
  ];
  const utilization = stats.capacity > 0 ? Math.min(100, Math.max(0, Math.round(stats.occupied * 100 / stats.capacity))) : 0;
  return <div className="registrar-overview">
    <header className="overview-heading">
      <div className="overview-intro">
        <p className="semester-line"><CalendarDays aria-hidden="true"/>{term ? [term.name,term.academic_years?.year_label].filter(Boolean).join(" · ") : "No active semester"}</p>
        <h1>Enrollment overview</h1>
        <p>Track enrollment, course capacity, and recent activity.</p>
        <NavLink className="button primary" to={canEnroll ? `/enrollments/add?semester=${term!.id}` : roster}>
          {canEnroll ? <Plus aria-hidden="true"/> : <ArrowUpRight aria-hidden="true"/>}{canEnroll ? "Enroll student" : "View enrollments"}
        </NavLink>
      </div>
      {term && <div className="overview-capacity">
        <div className="overview-dial" style={{"--utilization": utilization + "%"} as React.CSSProperties}><strong>{utilization}%</strong></div>
        <div><strong>Seats filled</strong><span>{stats.occupied.toLocaleString()} of {stats.capacity.toLocaleString()} seats</span></div>
      </div>}
    </header>
    {profile.role !== "admin" && <nav className="quick-actions" aria-label="Quick actions">
      {profile.role === "registrar" && <NavLink className="button" to="/students/add"><Plus/>Add student</NavLink>}
      <NavLink className="button" to="/students"><Users/>All students</NavLink>
      <NavLink className="button" to="/enrollments/current"><ClipboardList/>Current enrolled</NavLink>
      <NavLink className="button" to="/reports/enrollment">Enrollment report<ArrowUpRight/></NavLink>
    </nav>}
    {term ? <>
      <dl className="semester-metrics">{metrics.map(({label,value,icon:Icon}) =>
        <div key={label}><dt><span className="metric-icon"><Icon aria-hidden="true"/></span>{label}</dt><dd>{Math.round(filled * value).toLocaleString()}</dd></div>
      )}</dl>
      <div className="semester-detail">
        <section className="card"><header className="record-heading"><div><h2>Course capacity</h2><p>Seats used by course this semester.</p></div>
          <select aria-label="Filter course capacity" value={capacityFilter} onChange={event => setCapacityFilter(event.target.value)}>
            <option value="all">All courses</option><option value="near">80% full or higher</option>
          </select></header>
          {courses.length ? <ul className="course-occupancy">{courses.map(course => {
            const near = course.enrolled_count >= course.capacity * 0.8;
            return <li key={course.id}><NavLink title={course.course_name} to={roster+"&course="+course.id+"&status=Enrolled"}>
              <span><strong>{course.course_code}</strong><small>{course.course_name}</small></span>
              <span className="seat-total">{course.enrolled_count} / {course.capacity} seats</span>
              <progress className={near?"near-full":undefined} max={course.capacity} value={filled * course.enrolled_count} aria-label={course.course_code+" seats filled"}/>
            </NavLink></li>;
          })}</ul> : <p className="capacity-note">{capacityFilter === "all" ? "No active courses this semester." : "No courses are at or above 80% capacity."}</p>}
        </section>
        <section className="card recent-card">
          <header className="record-heading"><h2>Recent enrollments</h2><NavLink to={roster}>View all <ArrowUpRight aria-hidden="true"/></NavLink></header>
          {profile.role === "viewer" ? viewerRecentError ? <ErrorBox error={viewerRecentError}/> : !viewerRecent ? <Loading/> :
            viewerRecent.length ? <Table heads={["Course","Date","Status"]}>
              {viewerRecent.map(row => <tr key={row.id}><td>{row.courses?.course_code}</td><td>{fmt(row.enrolled_at)}</td><td><Badge text={row.status}/></td></tr>)}
            </Table> : <div className="dashboard-empty"><ClipboardList aria-hidden="true"/><p>No enrollments this semester.</p></div> :
            data.recentEnrollments.length ? <Table heads={["Student","Course","Date"]}>
              {data.recentEnrollments.map(row => <tr key={row.id}><td>{row.students.first_name} {row.students.last_name}</td><td>{row.courses.course_code}</td><td>{fmt(row.enrolled_at)}</td></tr>)}
            </Table> : <div className="dashboard-empty"><ClipboardList aria-hidden="true"/><p>No enrollments this semester.</p>{canEnroll && <NavLink className="button primary" to={`/enrollments/add?semester=${term?.id}`}>Enroll the first student</NavLink>}</div>}
        </section>
      </div>
    </> : <p>An administrator can activate a semester in Settings to show enrollment and seat availability.</p>}
  </div>;
}

function Stat({label,value}:{label:string;value:string|number}){return <article className="stat-card"><strong>{value}</strong><span>{label}</span></article>}
function Card({title,children}:{title:string;children:React.ReactNode}){return <section className="card"><header><h2>{title}</h2></header>{children}</section>}

function StudentsPage({profile}:{profile:Profile}){const[items,setItems]=useState<Student[]>([]);const[searchParams]=useSearchParams();const query = searchParams.get("search") || "";const add = useLocation().pathname === "/students/add";const[editing,setEditing]=useState<Student|Partial<Student>|null>(add?{status:"Active"}:null);const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.state?.addStudent && profile.role !== "viewer") {
      setEditing({status:"Active"});
      navigate(location.pathname, {replace:true, state:null});
    }
  }, [location, navigate, profile.role]);
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const toast = useToast();
  const viewer = profile.role === "viewer";
  const load = () => api<Student[]>("/api/students").then(setItems).catch(error => setError(error.message)).finally(() => setLoading(false));
  useEffect(() => {void load();}, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = {...Object.fromEntries(new FormData(event.currentTarget)), id: editing?.id || undefined};
    try {
      await api("/api/students", {method: editing?.id ? "PATCH" : "POST", body: JSON.stringify(body)});
      toast(editing?.id ? "Student details saved." : "Student added.");
      setEditing(null);
      void load();
    } catch (error) {setError((error as Error).message);}
  }
  return <>
    <SectionHeading title="Students" subtitle={viewer ? "Browse student records." : "Search and maintain student records."} action={!viewer && <button className="button primary" onClick={() => {setError("");setEditing({status:"Active"});}}><Plus/>Add student</button>}/>
    {!editing && <ErrorBox error={error}/>}
    <Card title="Student records">{loading ? <Loading/> : !error && <RecordTable
      heads={viewer ? ["Student no.","Student","Status"] : ["Student no.","Student","Email","Status","Added","Action"]}
      key={query} label="Search students" initialQuery={query} empty="No students found." rows={items.map(student => ({
        key:student.id, status:student.status,
        search:[student.student_no, student.first_name, student.last_name, student.email, student.status].join(" "),
        cells:viewer ? [student.student_no, student.last_name+", "+student.first_name, <Badge text={student.status}/>] :
          [student.student_no, student.last_name+", "+student.first_name, student.email, <Badge text={student.status}/>, fmt(student.created_at),
            <div className="account-actions">
              {profile.role === "admin" && <NavLink className="text-button" to={`/reports/student-enrollment?student=${student.id}`}>View report<span className="sr-only"> for {student.first_name} {student.last_name}</span></NavLink>}
              <button className="text-button" onClick={() => {setError("");setEditing(student);}}>Edit<span className="sr-only"> {student.first_name} {student.last_name}</span></button>
            </div>],
      }))}/>}</Card>
    {editing && <Modal title={editing.id?"Edit student":"Add student"} onClose={() => {setEditing(null);setError("");}}>
      <ErrorBox error={error}/><StudentForm student={editing} onSubmit={save}/>
    </Modal>}
  </>;
}

function StudentForm({student,onSubmit}:{student:Partial<Student>;onSubmit:(event:FormEvent<HTMLFormElement>)=>void}) {
  return <form onSubmit={onSubmit} className="form-stack grouped-form">
    <fieldset><legend>Student details</legend>
      <ValidatedInput label="Student number" name="student_no" defaultValue={student.student_no} required/>
      <label>Status<select name="status" defaultValue={student.status || "Active"}><option>Active</option><option>Inactive</option><option>Graduated</option><option>Dropped</option></select></label>
      <ValidatedInput label="First name" name="first_name" defaultValue={student.first_name} required/>
      <ValidatedInput label="Last name" name="last_name" defaultValue={student.last_name} required/>
      <label>Middle name<input name="middle_name" defaultValue={student.middle_name}/></label>
      <label>Birthdate<input type="date" name="birthdate" defaultValue={student.birthdate}/></label>
      <label>Gender<select name="gender" defaultValue={student.gender || ""}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option></select></label>
    </fieldset>
    <fieldset><legend>Contact information</legend>
      <ValidatedInput label="Email" type="email" name="email" defaultValue={student.email} required/>
      <label>Phone<input name="phone" defaultValue={student.phone}/></label>
      <label className="span-2">Address<textarea name="address" defaultValue={student.address}/></label>
    </fieldset>
    <button className="button primary">Save student</button>
  </form>;
}

function CoursesPage({profile}:{profile:Profile}) {
  const [items,setItems] = useState<Course[]>([]);
  const add = useLocation().pathname === "/courses/add";
  const newCourse = {units:3,capacity:40,is_active:true};
  const [editing,setEditing] = useState<Partial<Course> | null>(add ? newCourse : null);
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const [query,setQuery] = useState("");
  const [availability,setAvailability] = useState("");
  const toast = useToast();
  const load = () => api<Course[]>("/api/courses").then(setItems).catch(error => setError(error.message)).finally(() => setLoading(false));
  useEffect(() => {void load();}, []);
  function edit(course: Partial<Course> | null) {
    setError("");
    setEditing(course);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      id:editing?.id || undefined, course_code:form.get("course_code"), course_name:form.get("course_name"),
      units:Number(form.get("units")), capacity:Number(form.get("capacity")),
      description:form.get("description"), is_active:form.get("is_active") === "on",
    };
    try {
      await api("/api/courses", {method:editing?.id ? "PATCH" : "POST", body:JSON.stringify(body)});
      toast(editing?.id ? "Course details saved." : "Course added.");
      edit(null);
      void load();
    } catch (error) {setError((error as Error).message);}
  }
  const visibleCourses = items.filter(course =>
    [course.course_code, course.course_name, course.description].join(" ").toLowerCase().includes(query.trim().toLowerCase()) &&
    (!availability || course.is_active === (availability === "active")));
  return <>
    <SectionHeading title="Courses" subtitle={profile.role === "viewer" ? "Browse course details and seat capacity." : "Manage catalog details and seat capacity."}
      action={profile.role === "admin" && <button className="button primary" onClick={() => edit(newCourse)}><Plus/>Add course</button>}/>
    {!editing && <ErrorBox error={error}/>}
    {loading ? <Loading/> : !error && !items.length && <p className="capacity-note">No courses available.</p>}
    {items.length > 0 && <div className="card records-controls course-toolbar">
      <label><Search aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search courses" aria-label="Search courses"/></label>
      <select aria-label="Course status" value={availability} onChange={event => setAvailability(event.target.value)}>
        <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
      </select>
    </div>}
    {items.length > 0 && !visibleCourses.length && <p className="capacity-note">No matching courses.</p>}
    <div className="course-grid">{visibleCourses.map(course => <article className="course-card" key={course.id}>
      <div><span className="course-code">{course.course_code}</span><Badge text={course.is_active ? "Active" : "Inactive"}/></div>
      <h2>{course.course_name}</h2>
      <p>{course.description || "No description provided."}</p>
      <footer><span>{course.units} units</span><span>{course.capacity} seats</span>
        {profile.role !== "viewer" && <button className="text-button" onClick={() => edit(course)}>Edit<span className="sr-only"> {course.course_code}</span></button>}
      </footer>
    </article>)}</div>
    {editing && <Modal title={editing.id ? "Edit course" : "Add course"} onClose={() => edit(null)}>
      <ErrorBox error={error}/>
      <form onSubmit={save} className="form-stack grouped-form">
        <fieldset><legend>Course details</legend>
          <ValidatedInput label="Course code" name="course_code" defaultValue={editing.course_code} required/>
          <ValidatedInput label="Course name" name="course_name" defaultValue={editing.course_name} required/>
          <ValidatedInput label="Units" type="number" name="units" min="1" defaultValue={editing.units} required/>
          <ValidatedInput label="Capacity" type="number" name="capacity" min="1" defaultValue={editing.capacity} required/>
          <label className="span-2">Description<textarea name="description" defaultValue={editing.description}/></label>
          <label className="check span-2"><input type="checkbox" name="is_active" defaultChecked={editing.is_active}/>Active course</label>
        </fieldset>
        <button className="button primary">Save course</button>
      </form>
    </Modal>}
  </>;
}

function EnrollmentsPage({profile}:{profile:Profile}) {
  const [items,setItems] = useState<any[]>([]);
  const [meta,setMeta] = useState<Meta>();
  const [error,setError] = useState("");
  const [formError,setFormError] = useState("");
  const [saving,setSaving] = useState(false);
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

  const load = () => Promise.all([
    dedicated ? Promise.resolve([]) : api<any[]>("/api/enrollments"+location.search),
    api<Meta>("/api/meta")
  ]).then(([enrollments,options]) => {
    setItems(enrollments);setMeta(options);
  }).catch(cause => setError((cause as Error).message));
  useEffect(() => {void load();},[location.search,dedicated]);

  function closeLegacyForm() {
    const query = new URLSearchParams(params);
    query.delete("action");
    setFormError("");
    navigate({search:query.toString()}, {replace:true});
  }
  async function create(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const values = new FormData(event.currentTarget);
    const student_id = Number(values.get("student_id"));
    const course_id = Number(values.get("course_id"));
    const semester_id = Number(values.get("semester_id"));
    setSaving(true);setFormError("");
    try {
      await api("/api/enrollments",{method:"POST",body:JSON.stringify({student_id,course_id,semester_id,status:"Enrolled"})});
      toast("Enrollment saved.");
      if (dedicated) navigate(fromReport ? `/reports/student-enrollment?student=${student_id}` : `/enrollments?semester=${semester_id}`);
      else closeLegacyForm();
    } catch (cause) {setFormError((cause as Error).message);}
    finally {setSaving(false);}
  }
  async function updateStatus(id:number,status:string) {
    setError("");
    try {
      await api("/api/enrollments",{method:"PATCH",body:JSON.stringify({id,status})});
      toast(status === "Dropped" ? "Enrollment dropped." : "Enrollment restored.");
      void load();
    } catch (cause) {setError((cause as Error).message);}
  }

  const form = meta && <EnrollmentForm key={location.key} meta={meta} student={student} course={course} semester={semester}
    busy={saving} error={formError} onSubmit={create}/>;
  if (dedicated && !viewer) return <>
    <SectionHeading title="Enroll a student" subtitle="Select the student, course, and semester to create an enrollment."
      action={<NavLink className="button" to={fromReport ? `/reports/student-enrollment?student=${encodeURIComponent(student || "")}` : "/enrollments/current"}>
        <ClipboardList/>{fromReport ? "Back to student report" : "Current enrolled"}
      </NavLink>}/>
    <ErrorBox error={error}/>
    {form ? <Card title="Enrollment details">{form}</Card> : !error && <Loading/>}
  </>;

  const query = new URLSearchParams();
  if (semester) query.set("semester",semester);
  if (course) query.set("course",course);
  const addPath = "/enrollments/add"+(query.size ? "?"+query.toString() : "");
  const visibleItems = items.filter(item =>
    (!currentTermOnly || meta?.semesters.some(term => term.is_active && term.id === item.semester_id)) &&
    (!semester || String(item.semester_id) === semester) && (!course || String(item.course_id) === course) &&
    (!rosterStatus || item.status === rosterStatus));
  return <>
    <SectionHeading title={current ? "Current enrollments" : location.pathname.endsWith("/history") ? "Enrollment history" : "Enrollments"}
      subtitle={viewer ? "Browse student enrollments by semester and course." : "Review enrollments and update their status."}
      action={!viewer && <NavLink className="button primary" to={addPath}><Plus/>Enroll student</NavLink>}/>
    <ErrorBox error={error}/>
    <Card title="Enrollment records">{!meta && !error ? <Loading/> : meta && <RecordTable
      heads={viewer ? ["Student","Course","Term","Status"] : ["Student","Course","Term","Status","Action"]}
      label="Search enrollments" empty="No matching enrollments." rows={visibleItems.map(row => {
        const student = [row.students?.last_name,row.students?.first_name].filter(Boolean).join(", ");
        const term = [row.semesters?.academic_years?.year_label,row.semesters?.name].filter(Boolean).join(" · ");
        const cells:React.ReactNode[] = [<><strong>{row.students?.student_no}</strong><small>{student}</small></>,row.courses?.course_code,term,<Badge text={row.status}/>];
        if (!viewer) cells.push(row.status === "Completed" ? "—" : <button className="text-button" onClick={() =>
          void updateStatus(row.id,row.status === "Enrolled" ? "Dropped" : "Enrolled")}>{row.status === "Enrolled" ? "Drop" : "Restore"}</button>);
        return {key:row.id,status:row.status,cells,search:[row.students?.student_no,student,row.courses?.course_code,term,row.status].join(" ")};
      })}/>}</Card>
    {legacyForm && form && <Modal title="Enroll student" onClose={closeLegacyForm}>{form}</Modal>}
  </>;
}

function EnrollmentForm({meta,student:initialStudent,course,semester,busy,error,onSubmit}:{
  meta:Meta;student:string|null;course:string|null;semester:string|null;busy:boolean;error:string;onSubmit:(event:FormEvent<HTMLFormElement>)=>void;
}) {
  const [studentId,setStudentId] = useState(meta.students.some(item => String(item.id) === initialStudent) ? initialStudent ?? "" : "");
  const [courseId,setCourseId] = useState(String(meta.courses.some(item => String(item.id) === course) ? course : ""));
  const [semesterId,setSemesterId] = useState(String(meta.semesters.some(term => String(term.id) === semester)
    ? semester : meta.semesters.find(term => term.is_active)?.id ?? ""));
  const student = meta.students.find(item => String(item.id) === studentId);
  const selectedCourse = meta.courses.find(item => String(item.id) === courseId);
  const term = meta.semesters.find(item => String(item.id) === semesterId);
  const missing = !meta.students.length || !meta.courses.length || !meta.semesters.length;
  return <form className="enrollment-form" onSubmit={onSubmit}>
    <div className="enrollment-fields form-stack">
      <ErrorBox error={error}/>
      {missing && <p className="alert error" role="status">Add at least one student, course, and semester before enrolling a student.</p>}
      <label>Student<select name="student_id" aria-label="Student" value={studentId} onChange={event => setStudentId(event.target.value)} required>
        <option value="" disabled>Select a student</option>
        {meta.students.map(item => <option value={item.id} key={item.id}>{item.student_no} · {item.last_name}, {item.first_name}</option>)}
      </select></label>
      <label>Course<select name="course_id" aria-label="Course" value={courseId} onChange={event => setCourseId(event.target.value)} required>
        <option value="" disabled>Select a course</option>
        {meta.courses.map(item => <option value={item.id} key={item.id}>{item.course_code} · {item.course_name}</option>)}
      </select></label>
      <label>Semester<select name="semester_id" aria-label="Semester" value={semesterId} onChange={event => setSemesterId(event.target.value)} required>
        <option value="" disabled>Select a semester</option>
        {meta.semesters.map(item => <option value={item.id} key={item.id}>{item.academic_years?.year_label} · {item.name}</option>)}
      </select></label>
    </div>
    <aside className="enrollment-summary" aria-label="Enrollment summary">
      <h3>Enrollment summary</h3>
      <dl>
        <div><dt>Student</dt><dd>{student ? student.first_name+" "+student.last_name : "Select a student"}</dd></div>
        <div><dt>Course</dt><dd>{selectedCourse ? selectedCourse.course_code+" · "+selectedCourse.course_name : "Select a course"}</dd></div>
        <div><dt>Semester</dt><dd>{term ? [term.name,term.academic_years?.year_label].filter(Boolean).join(" · ") : "Select a semester"}</dd></div>
      </dl>
      <button className="button primary" type="submit" disabled={busy || missing}>{busy ? "Saving…" : "Save enrollment"}</button>
    </aside>
  </form>;
}

function Reports(){const[data,setData]=useState<DashboardData>();const[enrollments,setEnrollments]=useState<any[]>([]);useEffect(()=>{Promise.all([api<DashboardData>("/api/dashboard"),api<any[]>("/api/enrollments")]).then(([a,b])=>{setData(a);setEnrollments(b)})},[]);const statuses=useMemo(()=>enrollments.reduce((a,e)=>(a[e.status]=(a[e.status]||0)+1,a),{} as Record<string,number>),[enrollments]);if(!data)return <Loading/>;return <><SectionHeading title="Reports" subtitle="Operational summaries ready for review."/><div className="stats-grid"><Stat label="Active students" value={data.stats.activeStudents}/><Stat label="Total enrollments" value={enrollments.length}/><Stat label="Currently enrolled" value={statuses.Enrolled||0}/><Stat label="Dropped" value={statuses.Dropped||0}/></div><Card title="Course utilization"><Table heads={["Course","Enrolled","Capacity","Utilization"]}>{data.courseCounts.map(c=><tr key={c.id}><td>{c.course_code} — {c.course_name}</td><td>{c.enrolled_count}</td><td>{c.capacity}</td><td><div className="progress"><span style={{width:`${Math.min(100,c.enrolled_count/c.capacity*100)}%`}}/></div></td></tr>)}</Table></Card></>}

function SettingsPage(){const path=useLocation().pathname;const[meta,setMeta]=useState<Meta>();const[error,setError]=useState("");const load=()=>api<Meta>("/api/meta").then(setMeta).catch(e=>setError(e.message));useEffect(()=>{void load()},[]);async function add(e:FormEvent<HTMLFormElement>,type:string){e.preventDefault();const form=e.currentTarget; const f=Object.fromEntries(new FormData(form));if(!f.requests_open) delete f.requests_open;if(!f.requests_close) delete f.requests_close;await api("/api/meta",{method:"POST",body:JSON.stringify({...f,type,academic_year_id:f.academic_year_id?Number(f.academic_year_id):undefined,is_active:f.is_active==="on"})});form.reset();load()}if(!meta)return error?<ErrorBox error={error}/>:<Loading/>;return <><SectionHeading title={path.endsWith("/years") ? "Academic years" : path.endsWith("/semesters") ? "Semesters" : "Academic settings"} subtitle="Manage academic periods and course request dates."/><ErrorBox error={error}/><div className="settings-grid">{path!=="/settings/semesters" && <Card title="Academic years"><form onSubmit={e=>add(e,"year").catch(e=>setError(e.message))} className="inline-form"><label>Academic year<input name="year_label" placeholder="2026–2027" required/></label><label className="check"><input name="is_active" type="checkbox"/>Active</label><button className="button">Add</button></form>{!meta.years.length && <p className="capacity-note">No academic years configured.</p>}{meta.years.map(y=><div className="list-row" key={y.id}><strong>{y.year_label}</strong><Badge text={y.is_active?"Active":"Inactive"}/></div>)}</Card>}{path!=="/settings/years" && <Card title="Semesters"><form onSubmit={e=>add(e,"semester").catch(e=>setError(e.message))} className="form-stack"><label>Academic year<select name="academic_year_id" required>{meta.years.map(y=><option key={y.id} value={y.id}>{y.year_label}</option>)}</select></label><label>Semester name<input name="name" placeholder="1st Semester" required/></label><div className="form-grid"><label>Starts<input type="date" name="start_date" required/></label><label>Ends<input type="date" name="end_date" required/></label></div><label>Requests open<input name="requests_open" type="date"/></label><label>Requests close<input name="requests_close" type="date"/></label><label className="check"><input name="is_active" type="checkbox"/>Set active</label><button className="button">Add semester</button></form>{!meta.semesters.length && <p className="capacity-note">No semesters configured.</p>}{meta.semesters.map(s=><div key={s.id}><form className="inline-form" onSubmit={async event=>{
  event.preventDefault();
  try {
    await api("/api/meta",{method:"PATCH",body:JSON.stringify({id:s.id,...Object.fromEntries(new FormData(event.currentTarget))})});
    setError("");await load();
  } catch(err) { setError((err as Error).message); }
}}>
  <strong>{s.name} · {s.academic_years?.year_label}</strong>
  <label>Requests open<input type="date" name="requests_open" defaultValue={s.requests_open || ""}/></label>
  <label>Requests close<input type="date" name="requests_close" defaultValue={s.requests_close || ""}/></label>
  <button className="button">Save window</button>
</form><div className="list-row" key={s.id}><span><strong>{s.name}</strong><small>{s.academic_years?.year_label}</small></span><Badge text={s.is_active?"Active":"Inactive"}/></div></div>)}</Card>}</div></>}

function UsersPage(){const [selected,setSelected]=useState<Profile|null>(null);const [role,setRole]=useState("registrar");const[users,setUsers]=useState<Profile[]>([]);const add = useLocation().pathname === "/users/add";const[open,setOpen]=useState(add);const[error,setError]=useState("");const[loading,setLoading]=useState(true);const load=()=>api<Profile[]>("/api/users").then(setUsers).catch(e=>setError(e.message)).finally(()=>setLoading(false));useEffect(()=>{void load()},[]);async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();try{await api("/api/users",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});setOpen(false);load()}catch(e){setError((e as Error).message)}}async function toggle(u:Profile){await api("/api/users",{method:"PATCH",body:JSON.stringify({id:u.id,is_active:!u.is_active})});load()}return <><SectionHeading title="System users" subtitle="Manage roles and account access." action={<button className="button primary" onClick={()=>{setRole("registrar");setOpen(true);}}><Plus/>Add user</button>}/><ErrorBox error={error}/><Card title="Accounts">{loading ? <Loading/> : <RecordTable
    heads={["Name","Email","Role","Status","Actions"]} label="Search accounts" empty="No accounts found."
    rows={users.map(user => ({
      key:user.id,status:user.is_active ? "Active" : "Inactive",search:[user.full_name,user.username,user.email,user.role].join(" "),
      cells:[<><strong>{user.full_name}</strong><small>@{user.username}</small></>,user.email,<span className="account-role">{user.role}</span>,
        <Badge text={user.is_active ? "Active" : "Inactive"}/>,<div className="account-actions">
          <button className="text-button" onClick={() => {setSelected(user);setRole(user.role);setError("");}}>Edit role</button>
          <button className="text-button" onClick={() => {setError("");void toggle(user).catch(cause => setError((cause as Error).message));}}>{user.is_active ? "Deactivate" : "Activate"}</button>
        </div>],
    }))}/>}</Card><AccountLog key={JSON.stringify(users)}/> {selected && <Modal title="Edit account role" onClose={()=>setSelected(null)}>
    <form className="form-stack" onSubmit={async e=>{
      e.preventDefault();
      const values=Object.fromEntries(new FormData(e.currentTarget));
      try {await api("/api/users",{method:"PATCH",body:JSON.stringify({...values,id:selected.id})});setSelected(null);setError("");await load();}
      catch(err){setError((err as Error).message);}
    }}><strong>{selected.email}</strong><ErrorBox error={error}/>
    <label>Role<select name="role" value={role} onChange={e=>setRole(e.target.value)}>
      {["student","registrar","viewer","admin"].map(value=><option key={value}>{value}</option>)}
    </select></label>{role==="student" && <label>Verified student number<input name="student_no" required/></label>}
    <button className="button primary">Save role</button></form></Modal>}{open&&<Modal title="Create system user" onClose={()=>setOpen(false)}><form onSubmit={create} className="form-stack"><ErrorBox error={error}/><label>Full name<input name="full_name" required/></label><label>Username<input name="username" required/></label><label>Email<input type="email" name="email" required/></label><label>Temporary password<input type="password" name="password" minLength={8} required/></label><label>Role<select name="role" value={role} onChange={e=>setRole(e.target.value)}><option value="student">Student</option><option value="registrar">Registrar</option><option value="viewer">Viewer</option><option value="admin">Administrator</option></select></label>{role === "student" && <label>Verified student number<input name="student_no" required/><small>Use the email on this student record.</small></label>}<button className="button primary">Create user</button></form></Modal>}</>}


export default function App(){const[profile,setProfile]=useState<Profile|null>();useEffect(()=>{let version=0;const sync=async()=>{const request=++version;const{data}=await supabase.auth.getSession();if(request!==version)return;if(!data.session){setProfile(null);return}try{const next=await api<Profile>("/api/me");if(request===version)setProfile(next)}catch{if(request===version)setProfile(null)}};sync();const{data}=supabase.auth.onAuthStateChange(()=>{setTimeout(sync,0)});return()=>data.subscription.unsubscribe()},[]);if(profile===undefined)return <Loading/>;return <Routes><Route path="/login" element={profile?<Navigate to="/dashboard"/>:<Login/>}/><Route path="*" element={profile?<Shell key={profile.id+profile.role} profile={profile}/>:<Navigate to="/login"/>}/></Routes>}
