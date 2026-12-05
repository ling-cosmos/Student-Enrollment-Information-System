import { AccountLog, EnrollmentPortal } from "./EnrollmentPortal";
import { routesFor } from "./navigation";
import { AcademicPage, ReportPage } from "./AcademicPages";
import { TopNavigation } from "./TopNavigation";
import { Badge, Loading, RecordTable, Table, ToastProvider, ValidatedInput, useToast } from "./WorkspaceUI";
import { ChangePasswordModal, PasswordField } from "./Password";
import { FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, ClipboardList, BookOpen, Users, ArrowUpRight, GraduationCap, KeyRound, LogOut, Moon, Plus, Search, Sun, X } from "lucide-react";
import { api, Course, Profile, Student, supabase } from "./lib";

type DashboardData = { stats:{enrolledStudents:number;activeStudents:number;available:number;enrollments:number;capacity:number;occupied:number}; activeSemester?:{id:number;name:string;academic_years?:{year_label:string}}; recentEnrollments:{id:number;enrolled_at:string;students:{first_name:string;last_name:string};courses:{course_code:string}}[]; courseCounts:(Course&{enrolled_count:number})[] };
type Meta = { years:any[]; semesters:any[]; students:Student[]; courses:Course[] };
const fmt = (date:string) => new Intl.DateTimeFormat("en-US",{dateStyle:"medium"}).format(new Date(date));

function Login() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await supabase.auth.signInWithPassword({
        email: String(form.get("email")),
        password: String(form.get("password")),
      });
      if (result.error) setError(result.error.message);
      else navigate("/dashboard");
    } catch {
      setError("Unable to reach SEIS. Please try again.");
    } finally {
      setBusy(false);
    }
  }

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
      {error && <div role="alert" className="alert error">{error}</div>}
      <form onSubmit={submit} className="form-stack">
        <label>Email<input type="email" name="email" autoComplete="username" placeholder="name@umindanao.edu.ph" required/></label>
        <PasswordField label="Password" name="password" current/>
        <button className="button primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>

    </section>
  </main>;
}

function Shell({profile}:{profile:Profile}) {
  const staff = profile.role === "admin" || profile.role === "registrar";
  const [changingPassword,setChangingPassword]=useState(false);
  const nav=useNavigate();
  function page(path:string) {
    if (path === "/dashboard") return profile.role === "student" ? <EnrollmentPortal student firstName={profile.full_name.split(" ")[0]}/> : <Dashboard profile={profile}/>;
    if (path === "/my/password") return <ChangePasswordModal onClose={()=>nav("/dashboard")}/>;
    if (path.startsWith("/my/")) return <AcademicPage path={path}/>;
    if (path.startsWith("/reports/")) return <ReportPage path={path}/>;
    if (path.startsWith("/students")) return <StudentsPage profile={profile}/>;
    if (path.startsWith("/enrollments")) return <EnrollmentsPage profile={profile}/>;
    if (path.startsWith("/courses")) return <CoursesPage profile={profile}/>;
    if (path.startsWith("/users")) return <UsersPage/>;
    return <SettingsPage/>;
  }
  return <div className="app-shell theme-light"><ToastProvider><div className="workspace"><TopNavigation profile={profile} onPassword={()=>setChangingPassword(true)}/><main className="content"><Routes>
    {routesFor(profile.role).map(({path}) => <Route key={path} path={path} element={<section key={path}>{page(path)}</section>}/>)}
    {profile.role !== "student" && <><Route path="/enrollments" element={<EnrollmentsPage profile={profile}/>}/><Route path="/reports" element={<Reports/>}/></>}
    {staff && <Route path="/requests" element={<EnrollmentPortal student={false}/>}/>}
    {profile.role==="admin" && <Route path="/settings" element={<SettingsPage/>}/>}
    <Route path="*" element={<Navigate replace to="/dashboard"/>}/></Routes></main></div>{changingPassword&&<ChangePasswordModal onClose={()=>setChangingPassword(false)}/>}</ToastProvider></div>
}

function PageHead({title,subtitle,action}:{title:string;subtitle:string;action?:React.ReactNode}){return <header className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>}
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
  if (!data) return <><PageHead title="Enrollment overview" subtitle=""/>{error ? <ErrorBox error={error}/> : <Loading/>}</>;
  const {stats,activeSemester:term} = data;
  const canEnroll = Boolean(term) && profile.role !== "viewer";
  const roster = term ? `/enrollments?semester=${term.id}` : "/enrollments";
  const courses = data.courseCounts.filter(course => capacityFilter === "all" || course.enrolled_count >= course.capacity * 0.8);
  const metrics = [
    {label:"Students enrolled", value:stats.enrolledStudents, icon:Users},
    {label:"Course enrollments", value:stats.enrollments, icon:ClipboardList},
    {label:"Seats available", value:stats.available, icon:BookOpen}
  ];
  return <div className="registrar-overview">
    <header className="overview-heading">
      <div><p className="semester-line">{term ? [term.name,term.academic_years?.year_label].filter(Boolean).join(" · ") : "No active semester"}</p>
        <h1>Enrollment <em>overview.</em></h1></div>
      <NavLink className="button primary" to={canEnroll ? roster+"&action=enroll" : roster}>
        {canEnroll && <Plus aria-hidden="true"/>}{canEnroll ? "Enroll student" : "View enrollments"}
      </NavLink>
    </header>
    {profile.role !== "admin" && <nav className="quick-actions" aria-label="Quick actions">
      {profile.role === "registrar" && <NavLink className="button" to="/students/add"><Plus/>Add student</NavLink>}
      <NavLink className="button" to="/students"><Users/>All students</NavLink>
      <NavLink className="button" to="/enrollments/current"><ClipboardList/>Current enrolled</NavLink>
      <NavLink className="button" to="/reports/enrollment">Enrollment report<ArrowUpRight/></NavLink>
    </nav>}
    {term ? <>
      <dl className="semester-metrics">{metrics.map(({label,value,icon:Icon}) =>
        <div key={label}><dt><Icon aria-hidden="true"/>{label}</dt><dd>{Math.round(filled * value).toLocaleString()}</dd></div>
      )}</dl>
      <div className="semester-detail">
        <section className="card"><header className="record-heading"><h2>Course capacity</h2>
          <select aria-label="Filter course capacity" value={capacityFilter} onChange={event => setCapacityFilter(event.target.value)}>
            <option value="all">All courses</option><option value="near">80% full or higher</option>
          </select></header>
          {courses.length ? <ul className="course-occupancy">{courses.map(course => {
            const near = course.enrolled_count >= course.capacity * 0.8;
            return <li key={course.id}><NavLink title={course.course_name} to={roster+"&course="+course.id+"&status=Enrolled"}>
              <span><strong>{course.course_code}</strong></span>
              <span className="seat-total">{course.enrolled_count} / {course.capacity} seats</span>
              <progress className={near?"near-full":undefined} max={course.capacity} value={filled * course.enrolled_count} aria-label={course.course_code+" seats filled"}/>
            </NavLink></li>;
          })}</ul> : <p className="capacity-note">{capacityFilter === "all" ? "No active courses this semester." : "No courses are at or above 80% capacity."}</p>}
        </section>
        <section className="card recent-card">
          <h2>Recent enrollments</h2>
          {profile.role === "viewer" ? viewerRecentError ? <ErrorBox error={viewerRecentError}/> : !viewerRecent ? <Loading/> :
            viewerRecent.length ? <Table heads={["Course","Date","Status"]}>
              {viewerRecent.map(row => <tr key={row.id}><td>{row.courses?.course_code}</td><td>{fmt(row.enrolled_at)}</td><td><Badge text={row.status}/></td></tr>)}
            </Table> : <p>No enrollments this semester.</p> :
            data.recentEnrollments.length ? <Table heads={["Student","Course","Date"]}>
              {data.recentEnrollments.map(row => <tr key={row.id}><td>{row.students.first_name} {row.students.last_name}</td><td>{row.courses.course_code}</td><td>{fmt(row.enrolled_at)}</td></tr>)}
            </Table> : <><p>No enrollments this semester.</p>{canEnroll && <NavLink className="button primary" to={roster+"&action=enroll"}>Enroll the first student</NavLink>}</>}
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
    <PageHead title="Students" subtitle={viewer ? "Browse student records." : "Search and maintain student records."} action={!viewer && <button className="button primary" onClick={() => {setError("");setEditing({status:"Active"});}}><Plus/>Add student</button>}/>
    {!editing && <ErrorBox error={error}/>}
    <Card title="Student records">{loading ? <Loading/> : !error && <RecordTable
      heads={viewer ? ["Student no.","Student","Status"] : ["Student no.","Student","Email","Status","Added","Action"]}
      key={query} label="Search students" initialQuery={query} empty="No students found." rows={items.map(student => ({
        key:student.id, status:student.status,
        search:[student.student_no, student.first_name, student.last_name, student.email, student.status].join(" "),
        cells:viewer ? [student.student_no, student.last_name+", "+student.first_name, <Badge text={student.status}/>] :
          [student.student_no, student.last_name+", "+student.first_name, student.email, <Badge text={student.status}/>, fmt(student.created_at),
            <button className="text-button" onClick={() => {setError("");setEditing(student);}}>Edit<span className="sr-only"> {student.first_name} {student.last_name}</span></button>],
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
  return <>
    <PageHead title="Courses" subtitle={profile.role === "viewer" ? "Browse course details and seat capacity." : "Manage catalog details and seat capacity."}
      action={profile.role === "admin" && <button className="button primary" onClick={() => edit(newCourse)}><Plus/>Add course</button>}/>
    {!editing && <ErrorBox error={error}/>}
    {loading ? <Loading/> : !error && !items.length && <p className="capacity-note">No courses available.</p>}
    <div className="course-grid">{items.map(course => <article className="course-card" key={course.id}>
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

function EnrollmentsPage({profile}:{profile:Profile}){const[items,setItems]=useState<any[]>([]);const[meta,setMeta]=useState<Meta>();const [params] = useSearchParams();
  const pagePath = useLocation().pathname;
  const currentTermOnly = pagePath === "/enrollments/current" || params.get("term") === "current";
  const semester = params.get("semester"), course = params.get("course"), rosterStatus = pagePath === "/enrollments/current" ? "Enrolled" : params.get("status");
  const visibleItems = items.filter(item =>
    (!currentTermOnly || meta?.semesters.some(term => term.is_active && term.id === item.semester_id)) &&
    (!semester || String(item.semester_id) === semester) && (!course || String(item.course_id) === course) &&
    (!rosterStatus || item.status === rosterStatus));
  const location = useLocation();
  const navigate = useNavigate();
  const [manualOpen,setManualOpen] = useState(pagePath === "/enrollments/add");
  const open = profile.role !== "viewer" && (manualOpen || params.get("action") === "enroll");
  function setOpen(next:boolean) {
    setManualOpen(next);
    if (!next && params.has("action")) {
      const query = new URLSearchParams(params);
      query.delete("action");
      navigate({search:query.toString()}, {replace:true});
    }
  }
  const toast = useToast();
  const[error,setError]=useState("");const load=()=>Promise.all([api<any[]>("/api/enrollments"+location.search),api<Meta>("/api/meta")]).then(([a,b])=>{setItems(a);setMeta(b)}).catch(e=>setError(e.message));useEffect(()=>{void load()},[location.search]);async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));try{await api("/api/enrollments",{method:"POST",body:JSON.stringify({...f,student_id:Number(f.student_id),course_id:Number(f.course_id),semester_id:Number(f.semester_id),status:"Enrolled"})});setOpen(false);toast("Enrollment saved.");load()}catch(e){setError((e as Error).message)}}async function status(id:number,status:string){try{setError("");await api("/api/enrollments",{method:"PATCH",body:JSON.stringify({id,status})});toast(status==="Dropped"?"Enrollment dropped.":"Enrollment restored.");load()}catch(e){setError((e as Error).message)}}return <><PageHead title={pagePath.endsWith("/current")?"Current Enrolled":pagePath.endsWith("/history")?"Enrollment History":"Enrollment"} subtitle={profile.role === "viewer" ? "Browse semester enrollments." : "Create and track semester enrollment."} action={profile.role!=="viewer"?<button className="button primary" onClick={()=>setOpen(true)}><Plus/>Enroll student</button>:undefined}/><ErrorBox error={error}/><Card title="Enrollment records">{!meta && !error ? <Loading/> : meta && <RecordTable
    heads={profile.role === "viewer" ? ["Student","Course","Term","Status"] : ["Student","Course","Term","Status","Action"]}
    label="Search enrollments" empty="No matching enrollments." rows={visibleItems.map(row => {
      const student = [row.students?.last_name, row.students?.first_name].filter(Boolean).join(", ");
      const term = [row.semesters?.academic_years?.year_label, row.semesters?.name].filter(Boolean).join(" · ");
      const cells: React.ReactNode[] = [<><strong>{row.students?.student_no}</strong><small>{student}</small></>, row.courses?.course_code, term, <Badge text={row.status}/>];
      if (profile.role !== "viewer") cells.push(row.status === "Completed" ? "—" :
        <button className="text-button" onClick={() => status(row.id, row.status === "Enrolled" ? "Dropped" : "Enrolled")}>{row.status === "Enrolled" ? "Drop" : "Restore"}</button>);
      return {key:row.id, status:row.status, cells, search:[row.students?.student_no, student, row.courses?.course_code, term, row.status].join(" ")};
    })}/>}</Card>{open&&meta&&<Modal title="Enroll student" onClose={()=>setOpen(false)}><form onSubmit={create} className="form-stack grouped-form"><ErrorBox error={error}/><fieldset><legend>Enrollment details</legend><label>Student<select aria-label="Student" name="student_id" required>{meta.students.map(s=><option value={s.id} key={s.id}>{s.student_no} — {s.last_name}, {s.first_name}</option>)}</select></label><label>Course<select aria-label="Course" name="course_id" defaultValue={course||undefined} required>{meta.courses.map(c=><option value={c.id} key={c.id}>{c.course_code} — {c.course_name}</option>)}</select></label><label>Semester<select aria-label="Semester" name="semester_id" defaultValue={semester||meta.semesters.find(s=>s.is_active)?.id} required>{meta.semesters.map(s=><option value={s.id} key={s.id}>{s.academic_years?.year_label} — {s.name}</option>)}</select></label></fieldset><button className="button primary">Save enrollment</button></form></Modal>}</>}

function Reports(){const[data,setData]=useState<DashboardData>();const[enrollments,setEnrollments]=useState<any[]>([]);useEffect(()=>{Promise.all([api<DashboardData>("/api/dashboard"),api<any[]>("/api/enrollments")]).then(([a,b])=>{setData(a);setEnrollments(b)})},[]);const statuses=useMemo(()=>enrollments.reduce((a,e)=>(a[e.status]=(a[e.status]||0)+1,a),{} as Record<string,number>),[enrollments]);if(!data)return <Loading/>;return <><PageHead title="Reports" subtitle="Operational summaries ready for review."/><div className="stats-grid"><Stat label="Active students" value={data.stats.activeStudents}/><Stat label="Total enrollments" value={enrollments.length}/><Stat label="Currently enrolled" value={statuses.Enrolled||0}/><Stat label="Dropped" value={statuses.Dropped||0}/></div><Card title="Course utilization"><Table heads={["Course","Enrolled","Capacity","Utilization"]}>{data.courseCounts.map(c=><tr key={c.id}><td>{c.course_code} — {c.course_name}</td><td>{c.enrolled_count}</td><td>{c.capacity}</td><td><div className="progress"><span style={{width:`${Math.min(100,c.enrolled_count/c.capacity*100)}%`}}/></div></td></tr>)}</Table></Card></>}

function SettingsPage(){const path=useLocation().pathname;const[meta,setMeta]=useState<Meta>();const[error,setError]=useState("");const load=()=>api<Meta>("/api/meta").then(setMeta).catch(e=>setError(e.message));useEffect(()=>{void load()},[]);async function add(e:FormEvent<HTMLFormElement>,type:string){e.preventDefault();const form=e.currentTarget; const f=Object.fromEntries(new FormData(form));if(!f.requests_open) delete f.requests_open;if(!f.requests_close) delete f.requests_close;await api("/api/meta",{method:"POST",body:JSON.stringify({...f,type,academic_year_id:f.academic_year_id?Number(f.academic_year_id):undefined,is_active:f.is_active==="on"})});form.reset();load()}if(!meta)return error?<ErrorBox error={error}/>:<Loading/>;return <><PageHead title="Academic settings" subtitle="Configure academic years and semesters."/><ErrorBox error={error}/><div className="dashboard-grid">{path!=="/settings/semesters" && <Card title="Academic years"><form onSubmit={e=>add(e,"year").catch(e=>setError(e.message))} className="inline-form"><input name="year_label" placeholder="2026-2027" required/><label className="check"><input name="is_active" type="checkbox"/>Active</label><button className="button">Add</button></form>{!meta.years.length && <p className="capacity-note">No academic years configured.</p>}{meta.years.map(y=><div className="list-row" key={y.id}><strong>{y.year_label}</strong><Badge text={y.is_active?"Active":"Inactive"}/></div>)}</Card>}{path!=="/settings/years" && <Card title="Semesters"><form onSubmit={e=>add(e,"semester").catch(e=>setError(e.message))} className="form-stack"><select name="academic_year_id">{meta.years.map(y=><option value={y.id}>{y.year_label}</option>)}</select><input name="name" placeholder="1st Semester" required/><div className="form-grid"><label>Starts<input type="date" name="start_date" required/></label><label>Ends<input type="date" name="end_date" required/></label></div><label>Requests open<input name="requests_open" type="date"/></label><label>Requests close<input name="requests_close" type="date"/></label><label className="check"><input name="is_active" type="checkbox"/>Set active</label><button className="button">Add semester</button></form>{!meta.semesters.length && <p className="capacity-note">No semesters configured.</p>}{meta.semesters.map(s=><div key={s.id}><form className="inline-form" onSubmit={async event=>{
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

function UsersPage(){const [selected,setSelected]=useState<Profile|null>(null);const [role,setRole]=useState("registrar");const[users,setUsers]=useState<Profile[]>([]);const add = useLocation().pathname === "/users/add";const[open,setOpen]=useState(add);const[error,setError]=useState("");const[loading,setLoading]=useState(true);const load=()=>api<Profile[]>("/api/users").then(setUsers).catch(e=>setError(e.message)).finally(()=>setLoading(false));useEffect(()=>{void load()},[]);async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();try{await api("/api/users",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))});setOpen(false);load()}catch(e){setError((e as Error).message)}}async function toggle(u:Profile){await api("/api/users",{method:"PATCH",body:JSON.stringify({id:u.id,is_active:!u.is_active})});load()}return <><PageHead title="System users" subtitle="Manage roles and account access." action={<button className="button primary" onClick={()=>{setRole("registrar");setOpen(true);}}><Plus/>Add user</button>}/><ErrorBox error={error}/><Card title="Accounts">{loading?<Loading/>:!error && !users.length && <p>No accounts found.</p>}<Table heads={["Name","Email","Role","Status","Action"]}>{users.map(u=><tr key={u.id}><td><strong>{u.full_name}</strong><small>@{u.username}</small></td><td>{u.email}</td><td>{u.role}</td><td><Badge text={u.is_active?"Active":"Inactive"}/></td><td><button className="text-button" onClick={()=>{setSelected(u);setRole(u.role);setError("");}}>Edit role</button> <button className="text-button" onClick={()=>toggle(u)}>{u.is_active?"Deactivate":"Activate"}</button></td></tr>)}</Table></Card><AccountLog key={JSON.stringify(users)}/> {selected && <Modal title="Edit account role" onClose={()=>setSelected(null)}>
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
