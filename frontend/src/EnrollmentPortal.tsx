import { useCallback, useEffect, useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import { BookOpen, ClipboardList, ClipboardPlus, GraduationCap, History, UserRound } from "lucide-react";
import { Badge, Loading, SectionHeading, Table, useToast } from "./WorkspaceUI";
import { api } from "./lib";

type Course = {course_code:string; course_name:string};
type Term = {name:string; academic_years:{year_label:string}};
type Enrollment = {id:number; status:string; courses:Course; semesters:Term};
type Request = Enrollment & {reason:string|null; created_at:string; reviewed_at:string|null; reviewed_by:string|null; students:{student_no:string;first_name:string;last_name:string}};
type Data = {requests:Request[]; courses?: (Course & {id:number})[]; term?: (Term & {id:number;requests_open:string|null;requests_close:string|null})|null; history?:Enrollment[]};

function termName(term:Term) { return term.name + " · " + term.academic_years.year_label; }

export function EnrollmentPortal({student,firstName,dedicated = false}:{student:boolean;firstName?:string;dedicated?:boolean}) {
  const [data,setData] = useState<Data>();
  const [error,setError] = useState("");
  const toast = useToast();
  const [busy,setBusy] = useState(false);
  const [showHistory,setShowHistory] = useState(false);
  const load = useCallback(async () => setData(await api<Data>("/api/requests")),[]);
  useEffect(() => {load().catch(e => setError(e.message));},[load]);

  async function save(event:FormEvent<HTMLFormElement>, id?:number) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true); setError("");
    try {
      const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
      const body = student ? {course_id:Number(form.get("course")),semester_id:data?.term?.id}
        : {id,decision:submitter.value,reason:String(form.get("reason") || "").trim()};
      await api("/api/requests",{method:student ? "POST" : "PATCH",body:JSON.stringify(body)});
      if (student) formElement.reset();
      toast(student ? "Request submitted for registrar review." : "Decision saved.");
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const rows = data?.requests.filter(r => student || (showHistory ? r.status !== "Pending" : r.status === "Pending")) || [];
  return <>
    {dedicated ? <SectionHeading title="Request enrollment" subtitle="Choose a course and submit it for registrar review."
      action={<NavLink className="button" to="/my/history"><History/>Enrollment history</NavLink>}/> : student ? <header className="student-overview-header">
      <p>{data?.term ? termName(data.term) : "Student dashboard"}</p>
      <h1>Welcome, {firstName || "student"}</h1>
      <p>Check your courses, grades, and enrollment requests.</p>
    </header> : <SectionHeading title="Enrollment requests" subtitle="Review course requests submitted by students."/>}
    {student && !dedicated && <nav className="quick-actions" aria-label="Quick actions">
      <NavLink className="button primary" to="/my/enroll"><ClipboardPlus/>Request enrollment</NavLink>
      <NavLink className="button" to="/my/courses"><BookOpen/>My Courses</NavLink>
      <NavLink className="button" to="/my/grades"><GraduationCap/>My Grades</NavLink>
      <NavLink className="button" to="/my/history"><History/>Enrollment History</NavLink>
      <NavLink className="button" to="/my/profile"><UserRound/>My Profile</NavLink>
    </nav>}
    {error && <p role="alert" className="alert error">{error}</p>}
    {!data && !error && <Loading label="Loading enrollment records…"/>}
    {data && <div className={student ? "student-dashboard" : undefined}>
      {student && !dedicated && <dl className="student-metrics">
        <div className="card"><dt><BookOpen/>Enrolled courses</dt><dd>{data.history?.filter(row => row.status === "Enrolled").length ?? 0}</dd></div>
        <div className="card"><dt><ClipboardList/>Pending requests</dt><dd>{rows.filter(row => row.status === "Pending").length}</dd></div>
        <div className="card"><dt><GraduationCap/>Completed courses</dt><dd>{data.history?.filter(row => row.status === "Completed").length ?? 0}</dd></div>
      </dl>}
      {student && <section className="card student-request-card"><header><h2>Request a course</h2></header>
        {data.term ? <form className="form-stack" onSubmit={save}>
          <div className="request-term">
            <strong>{termName(data.term)}</strong>
            {(data.term.requests_open || data.term.requests_close) && <small>Request window · {data.term.requests_open || "Open"} to {data.term.requests_close || "Ongoing"}</small>}
          </div>
          <label>Course<select name="course" aria-label="Course" required defaultValue=""><option value="" disabled>Select a course</option>
            {data.courses?.map(c => <option key={c.id} value={c.id}>{c.course_code} — {c.course_name}</option>)}</select></label>
          {!data.courses?.length && <p>No courses are available to request for this semester.</p>}
          <button className="button primary" disabled={busy || !data.courses?.length}>{busy ? "Submitting…" : "Submit request"}</button>
        </form> : <p className="capacity-note">No active semester is available.</p>}
      </section>}
      <section className="card"><header className="record-heading"><h2>{student ? "My requests" : showHistory ? "Decision history" : "Pending requests"}</h2>
        {!student && <button className="button" onClick={() => setShowHistory(!showHistory)}>{showHistory ? "View pending" : "View decision history"}</button>}
      </header>
      {rows.length ? rows.map(r => <article className="request-row" key={r.id}>
        <strong>{r.courses.course_code} — {r.courses.course_name}</strong>
        <p>{termName(r.semesters)} <Badge text={r.status}/></p>
        {!student && <p>{r.students.student_no} · {r.students.last_name}, {r.students.first_name}</p>}
        {r.reason && <p>Registrar feedback: {r.reason}</p>}
        {r.reviewed_at && <small>Reviewed {new Date(r.reviewed_at).toLocaleString()}{!student && " · " + r.reviewed_by}</small>}
        {!student && r.status === "Pending" && <form className="inline-form" onSubmit={event => save(event,r.id)}>
          <label>Reason for return<input name="reason" required maxLength={1000}/></label>
          <button className="button primary" value="Approved" formNoValidate disabled={busy}>Approve</button>
          <button className="button" value="Returned" disabled={busy}>Return</button>
        </form>}
      </article>) : <p className="capacity-note">{student ? "You have no course requests yet." : showHistory ? "No decisions recorded." : "No requests awaiting review."}</p>}
      </section>
      {student && !dedicated && <section className="card student-history"><header><h2>Recent enrollments</h2>
        <NavLink to="/my/history">View enrollment history</NavLink></header>
        {data.history?.length ? <Table heads={["Course","Semester","Status"]}>
          {data.history.slice(0,5).map(row => <tr key={row.id}>
            <td>{row.courses.course_code} — {row.courses.course_name}</td><td>{termName(row.semesters)}</td><td><Badge text={row.status}/></td>
          </tr>)}
        </Table> : <p className="capacity-note">Your confirmed enrollments will appear here.</p>}
      </section>}
    </div>}
  </>;
}

export function ViewerOverview() {
  const [report,setReport] = useState<{stats:{enrolledStudents:number;enrollments:number;available:number};courseCounts:{id:number;course_code:string;capacity:number;enrolled_count:number}[]}>();
  const [error,setError] = useState("");
  useEffect(() => {api<NonNullable<typeof report>>("/api/dashboard").then(setReport).catch(e => setError(e.message));},[]);
  return <><header className="page-head"><h1>Enrollment reports</h1></header>
    {error && <p role="alert">{error}</p>}
    {report ? <><div className="stats-grid">{[["Students enrolled",report.stats.enrolledStudents],["Course enrollments",report.stats.enrollments],["Available seats",report.stats.available]].map(([label,value]) => <div className="stat-card" key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>
      <section className="card"><header><h2>Course capacity</h2></header>
        {report.courseCounts.map(c => <div className="list-row" key={c.id}><strong>{c.course_code}</strong><span>{c.enrolled_count} / {c.capacity} seats</span></div>)}
      </section></> : !error && <p>Loading report…</p>}</>;
}

export function AccountLog() {
  const [rows,setRows] = useState<{id:number;account_name:string;changed_at:string;old_role:string|null;new_role:string;active:boolean}[]>([]);
  const [error,setError] = useState("");
  useEffect(() => { api<typeof rows>("/api/account-changes").then(setRows).catch(e=>setError(e.message)); },[]);
  return <section className="card"><header><h2>Recent account changes</h2></header>
    {error && <p role="alert">{error}</p>}
    {rows.map(row => <div key={row.id} className="list-row"><strong>{row.account_name}</strong><span>{row.old_role || "Created"} → {row.new_role} · {row.active ? "Active" : "Inactive"} · {new Date(row.changed_at).toLocaleString()}</span></div>)}
    {!rows.length && !error && <p className="capacity-note">No changes recorded.</p>}
  </section>;
}
