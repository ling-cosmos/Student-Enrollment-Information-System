import { AccountLog, EnrollmentPortal } from "./EnrollmentPortal";
import { routesFor } from "./navigation";
import { AcademicPage, ReportPage } from "./AcademicPages";
import { TopNavigation } from "./TopNavigation";
import { ChangePasswordModal, PasswordField } from "./Password";
import { FormEvent, useEffect, useMemo, useState } from "react";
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
    if (path === "/dashboard") return profile.role === "student" ? <EnrollmentPortal student/> : <Dashboard profile={profile}/>;
    if (path === "/my/password") return <ChangePasswordModal onClose={()=>nav("/dashboard")}/>;
    if (path.startsWith("/my/")) return <AcademicPage path={path}/>;
    if (path.startsWith("/reports/")) return <ReportPage path={path}/>;
    if (path.startsWith("/students")) return <StudentsPage profile={profile}/>;
    if (path.startsWith("/enrollments")) return <EnrollmentsPage profile={profile}/>;
    if (path.startsWith("/courses")) return <CoursesPage profile={profile}/>;
    if (path.startsWith("/users")) return <UsersPage/>;
    return <SettingsPage/>;
  }
  return <div className="app-shell theme-light"><div className="workspace"><TopNavigation profile={profile} onPassword={()=>setChangingPassword(true)}/><main className="content"><Routes>
    {routesFor(profile.role).map(({path}) => <Route key={path} path={path} element={<section key={path}>{page(path)}</section>}/>)}
    {profile.role !== "student" && <><Route path="/enrollments" element={<EnrollmentsPage profile={profile}/>}/><Route path="/reports" element={<Reports/>}/></>}
    {staff && <Route path="/requests" element={<EnrollmentPortal student={false}/>}/>}
    {profile.role==="admin" && <Route path="/settings" element={<SettingsPage/>}/>}
    <Route path="*" element={<Navigate replace to="/dashboard"/>}/></Routes></main></div>{changingPassword&&<ChangePasswordModal onClose={()=>setChangingPassword(false)}/>}</div>
}

function PageHead({title,subtitle,action}:{title:string;subtitle:string;action?:React.ReactNode}){return <header className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>}
function Loading(){return <div className="loading">Loading records…</div>}
function ErrorBox({error}:{error:string}){return error?<div className="alert error">{error}</div>:null}
function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}){return <div className="modal-backdrop"><section className="modal"><header><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X/></button></header>{children}</section></div>}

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
    {term ? <>
      <dl className="semester-metrics">{metrics.map(({label,value}) =>
        <div key={label}><dt>{label}</dt><dd>{Math.round(filled * value).toLocaleString()}</dd></div>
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
        {profile.role !== "viewer" && <section className={"card recent-card"+(data.recentEnrollments.length?"":" empty")}><h2>Recent enrollments</h2>
          {data.recentEnrollments.length ? <ul>{data.recentEnrollments.map(e=><li key={e.id}><strong>{e.students.first_name} {e.students.last_name}</strong><span>{e.courses.course_code} · {fmt(e.enrolled_at)}</span></li>)}</ul> : <><p>No enrollments this semester.</p>{canEnroll && <NavLink className="button primary" to={roster+"&action=enroll"}>Enroll the first student</NavLink>}</>}
      </section>}
      </div>
    </> : <p>An administrator can activate a semester in Settings to show enrollment and seat availability.</p>}
  </div>;
}

function Stat({label,value}:{label:string;value:string|number}){return <article className="stat-card"><strong>{value}</strong><span>{label}</span></article>}
function Card({title,children}:{title:string;children:React.ReactNode}){return <section className="card"><header><h2>{title}</h2></header>{children}</section>}
function Table({heads,children}:{heads:string[];children:React.ReactNode}){return <div className="table-wrap"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
function Badge({text}:{text:string}){return <span className={`badge ${text.toLowerCase()}`}>{text}</span>}

function StudentsPage({profile}:{profile:Profile}){const[items,setItems]=useState<Student[]>([]);const[searchParams]=useSearchParams();const[query,setQuery]=useState(searchParams.get("search")||"");useEffect(()=>{setQuery(searchParams.get("search")||"")},[searchParams]);const add = useLocation().pathname === "/students/add";const[editing,setEditing]=useState<Student|Partial<Student>|null>(add?{status:"Active"}:null);const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (location.state?.addStudent && profile.role !== "viewer") {
      setEditing({status:"Active"});
      navigate(location.pathname, {replace:true, state:null});
    }
  }, [location, navigate, profile.role]);
  const[error,setError]=useState("");const[loading,setLoading]=useState(true);const load=()=>api<Student[]>("/api/students").then(setItems).catch(e=>setError(e.message)).finally(()=>setLoading(false));useEffect(()=>{void load()},[]);const filtered=items.filter(s=>`${s.student_no} ${s.first_name} ${s.last_name} ${s.email}`.toLowerCase().includes(query.toLowerCase()));async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));const body={...f,id:editing?.id||undefined};try{await api("/api/students",{method:editing?.id?"PATCH":"POST",body:JSON.stringify(body)});setEditing(null);load()}catch(e){setError((e as Error).message)}}return <><PageHead title="Students" subtitle="Search and maintain the student master record." action={profile.role!=="viewer"?<button className="button primary" onClick={()=>setEditing({status:"Active"})}><Plus/>Add student</button>:undefined}/><ErrorBox error={error}/><div className="toolbar"><Search/><input placeholder="Search students…" value={query} onChange={e=>setQuery(e.target.value)}/></div><Card title="Student records">{loading?<Loading/>:!error && !filtered.length && <p className="capacity-note">No matching students.</p>}<Table heads={profile.role==="viewer"?["Student no.","Student","Status"]:["Student no.","Student","Email","Status","Added"]}>{filtered.map(s=><tr key={s.id} onClick={()=>profile.role!=="viewer"&&setEditing(s)}><td><strong>{s.student_no}</strong></td><td>{s.last_name}, {s.first_name}</td>{profile.role!=="viewer"&&<td>{s.email}</td>}<td><Badge text={s.status}/></td>{profile.role!=="viewer"&&<td>{fmt(s.created_at)}</td>}</tr>)}</Table></Card>{editing&&<Modal title={editing.id?"Edit student":"Add student"} onClose={()=>setEditing(null)}><ErrorBox error={error}/><StudentForm student={editing} onSubmit={save}/></Modal>}</>}
function StudentForm({student,onSubmit}:{student:Partial<Student>;onSubmit:(e:FormEvent<HTMLFormElement>)=>void}){return <form onSubmit={onSubmit} className="form-grid"><label>Student number<input name="student_no" defaultValue={student.student_no} required/></label><label>First name<input name="first_name" defaultValue={student.first_name} required/></label><label>Middle name<input name="middle_name" defaultValue={student.middle_name}/></label><label>Last name<input name="last_name" defaultValue={student.last_name} required/></label><label>Email<input type="email" name="email" defaultValue={student.email} required/></label><label>Phone<input name="phone" defaultValue={student.phone}/></label><label>Birthdate<input type="date" name="birthdate" defaultValue={student.birthdate}/></label><label>Gender<select name="gender" defaultValue={student.gender||""}><option value="">Not specified</option><option>Male</option><option>Female</option><option>Other</option></select></label><label>Status<select name="status" defaultValue={student.status||"Active"}><option>Active</option><option>Inactive</option><option>Graduated</option><option>Dropped</option></select></label><label className="span-2">Address<textarea name="address" defaultValue={student.address}/></label><button className="button primary span-2">Save student</button></form>}

function CoursesPage({profile}:{profile:Profile}){const[items,setItems]=useState<Course[]>([]);const add = useLocation().pathname === "/courses/add";const[editing,setEditing]=useState<Course|Partial<Course>|null>(add?{units:3,capacity:40,is_active:true}:null);const[error,setError]=useState("");const[loading,setLoading]=useState(true);const load=()=>api<Course[]>("/api/courses").then(setItems).catch(e=>setError(e.message)).finally(()=>setLoading(false));useEffect(()=>{void load()},[]);async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);const body={id:editing?.id||undefined,course_code:f.get("course_code"),course_name:f.get("course_name"),units:Number(f.get("units")),capacity:Number(f.get("capacity")),description:f.get("description"),is_active:f.get("is_active")==="on"};try{await api("/api/courses",{method:editing?.id?"PATCH":"POST",body:JSON.stringify(body)});setEditing(null);load()}catch(e){setError((e as Error).message)}}return <><PageHead title="Courses" subtitle="Manage catalog details and seat capacity." action={profile.role==="admin"?<button className="button primary" onClick={()=>setEditing({units:3,capacity:40,is_active:true})}><Plus/>Add course</button>:undefined}/><ErrorBox error={error}/>{loading?<Loading/>:!error && !items.length && <p>No courses available.</p>}<div className="course-grid">{items.map(c=><article className="course-card" key={c.id} onClick={()=>profile.role!=="viewer"&&setEditing(c)}><div><span className="course-code">{c.course_code}</span><Badge text={c.is_active?"Active":"Inactive"}/></div><h2>{c.course_name}</h2><p>{c.description||"No description provided."}</p><footer><span>{c.units} units</span><span>{c.capacity} seats</span></footer></article>)}</div>{editing&&<Modal title={editing.id?"Edit course":"Add course"} onClose={()=>setEditing(null)}><ErrorBox error={error}/><form onSubmit={save} className="form-grid"><label>Course code<input name="course_code" defaultValue={editing.course_code} required/></label><label>Course name<input name="course_name" defaultValue={editing.course_name} required/></label><label>Units<input type="number" name="units" min="1" defaultValue={editing.units} required/></label><label>Capacity<input type="number" name="capacity" min="1" defaultValue={editing.capacity} required/></label><label className="span-2">Description<textarea name="description" defaultValue={editing.description}/></label><label className="check span-2"><input type="checkbox" name="is_active" defaultChecked={editing.is_active}/>Active course</label><button className="button primary span-2">Save course</button></form></Modal>}</>}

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
  const[error,setError]=useState("");const load=()=>Promise.all([api<any[]>("/api/enrollments"+location.search),api<Meta>("/api/meta")]).then(([a,b])=>{setItems(a);setMeta(b)}).catch(e=>setError(e.message));useEffect(()=>{void load()},[location.search]);async function create(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));try{await api("/api/enrollments",{method:"POST",body:JSON.stringify({...f,student_id:Number(f.student_id),course_id:Number(f.course_id),semester_id:Number(f.semester_id),status:"Enrolled"})});setOpen(false);load()}catch(e){setError((e as Error).message)}}async function status(id:number,status:string){try{setError("");await api("/api/enrollments",{method:"PATCH",body:JSON.stringify({id,status})});load()}catch(e){setError((e as Error).message)}}return <><PageHead title={pagePath.endsWith("/current")?"Current Enrolled":pagePath.endsWith("/history")?"Enrollment History":"Enrollment"} subtitle="Create and track semester enrollment." action={profile.role!=="viewer"?<button className="button primary" onClick={()=>setOpen(true)}><Plus/>Enroll student</button>:undefined}/><ErrorBox error={error}/><Card title="Enrollment records">{!meta && !error?<Loading/>:!error && !visibleItems.length && <p className="capacity-note">No matching enrollments.</p>}<Table heads={["Student","Course","Term","Status","Action"]}>{visibleItems.map(e=><tr key={e.id}><td><strong>{e.students?.student_no}</strong><small>{e.students?.last_name}, {e.students?.first_name}</small></td><td>{e.courses?.course_code}</td><td>{e.semesters?.academic_years?.year_label} · {e.semesters?.name}</td><td><Badge text={e.status}/></td><td>{profile.role!=="viewer"&&e.status!=="Completed"?<button className="text-button" onClick={()=>status(e.id,e.status==="Enrolled"?"Dropped":"Enrolled")}>{e.status==="Enrolled"?"Drop":"Restore"}</button>:"—"}</td></tr>)}</Table></Card>{open&&meta&&<Modal title="Enroll student" onClose={()=>setOpen(false)}><form onSubmit={create} className="form-stack"><ErrorBox error={error}/><label>Student<select aria-label="Student" name="student_id" required>{meta.students.map(s=><option value={s.id} key={s.id}>{s.student_no} — {s.last_name}, {s.first_name}</option>)}</select></label><label>Course<select aria-label="Course" name="course_id" defaultValue={course||undefined} required>{meta.courses.map(c=><option value={c.id} key={c.id}>{c.course_code} — {c.course_name}</option>)}</select></label><label>Semester<select aria-label="Semester" name="semester_id" defaultValue={semester||meta.semesters.find(s=>s.is_active)?.id} required>{meta.semesters.map(s=><option value={s.id} key={s.id}>{s.academic_years?.year_label} — {s.name}</option>)}</select></label><button className="button primary">Create enrollment</button></form></Modal>}</>}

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
