import { useEffect, useState } from "react";
import { BookOpen, ClipboardCheck, Plus } from "lucide-react";
import { NavLink, useSearchParams } from "react-router-dom";
import { api, type Student } from "./lib";
import { Badge, Loading, RecordTable, SectionHeading } from "./WorkspaceUI";

type Enrollment = {
  id: number;
  status: string;
  enrolled_at: string;
  courses: {course_code: string; course_name: string; units: number} | null;
  semesters: {id: number; name: string; academic_years: {year_label: string} | null} | null;
};

function termLabel(term: Enrollment["semesters"]) {
  return term ? [term.name,term.academic_years?.year_label].filter(Boolean).join(" · ") : "—";
}

export function StudentEnrollmentReport() {
  const [params,setParams] = useSearchParams();
  const [students,setStudents] = useState<Student[]>();
  const [error,setError] = useState("");
  const [search,setSearch] = useState("");
  const chosen = params.get("student");
  const student = students?.find(item => String(item.id) === chosen);

  useEffect(() => {
    const controller = new AbortController();
    api<Student[]>("/api/students",{signal:controller.signal}).then(setStudents).catch(cause => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, []);

  const matches = students?.filter(item => item.id === student?.id ||
    [item.student_no,item.first_name,item.last_name].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <SectionHeading title="Student enrollment report" subtitle="See the courses a student has enrolled in, completed, or dropped."
      action={student && <NavLink className="button primary" to={`/enrollments/add?student=${student.id}&from=student-report`}><Plus/>Enroll student</NavLink>}/>
    {error ? <p className="alert error" role="alert">{error}</p> : !students ? <Loading/> : <section className="card">
      <header><h2>Find a student</h2></header>
      {students.length ? <div className="student-report-controls">
        <label>Search by name or student number
          <input type="search" value={search} onChange={event => setSearch(event.target.value)}/>
        </label>
        <label htmlFor="student-report-select">Student</label>
        <select id="student-report-select" value={student ? String(student.id) : ""}
          onChange={event => setParams(event.target.value ? {student:event.target.value} : {})}>
          <option value="">{matches?.length ? "Select a student" : "No students match"}</option>
          {matches?.map(item => <option key={item.id} value={item.id}>{item.student_no} · {item.last_name}, {item.first_name}</option>)}
        </select>
      </div> : <p className="capacity-note">No student records are available.</p>}
      {chosen && !student && <p role="status" className="capacity-note">The selected student was not found.</p>}
    </section>}
    {student && <StudentReport key={student.id} student={student}/>}
  </>;
}

function StudentReport({student}:{student:Student}) {
  const [rows,setRows] = useState<Enrollment[]>();
  const [error,setError] = useState("");
  const [semester,setSemester] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api<Enrollment[]>(`/api/enrollments?student=${student.id}`,{signal:controller.signal}).then(setRows).catch(cause => {
      if (!controller.signal.aborted) setError(cause.message);
    });
    return () => controller.abort();
  }, [student.id]);

  const terms = new Map(rows?.flatMap(({semesters:term}) => term ? [[term.id,termLabel(term)] as const] : []));
  const visible = rows?.filter(row => !semester || String(row.semesters?.id) === semester);
  return <section className="card student-report">
    <header className="record-heading">
      <div><h2>{student.first_name} {student.last_name}</h2><p>{student.student_no} <Badge text={student.status}/></p></div>
      {terms.size > 1 && <select aria-label="Filter by semester" value={semester} onChange={event => setSemester(event.target.value)}>
        <option value="">All semesters</option>{[...terms].map(([id,label]) => <option key={id} value={id}>{label}</option>)}
      </select>}
    </header>
    {error ? <p role="alert" className="alert error">{error}</p> : !visible ? <Loading/> : <>
      {visible.length > 0 && <dl className="student-report-totals">
        <div><dt><BookOpen aria-hidden="true"/>Enrolled</dt><dd>{visible.filter(row => row.status === "Enrolled").length}</dd></div>
        <div><dt><ClipboardCheck aria-hidden="true"/>Completed</dt><dd>{visible.filter(row => row.status === "Completed").length}</dd></div>
        <div><dt>Dropped</dt><dd>{visible.filter(row => row.status === "Dropped").length}</dd></div>
      </dl>}
      <RecordTable key={semester} heads={["Course","Units","Semester","Enrollment date","Status"]}
        label="Search this student’s courses" empty="This student has no enrollment records." rows={visible.map(row => {
          const course = row.courses ? `${row.courses.course_code} · ${row.courses.course_name}` : "—";
          const term = termLabel(row.semesters);
          const date = new Intl.DateTimeFormat("en-US",{dateStyle:"medium"}).format(new Date(row.enrolled_at));
          return {key:row.id,status:row.status,search:[course,term,date,row.status].join(" "),
            cells:[course,row.courses?.units ?? "—",term,date,<Badge text={row.status}/>]};
        })}/>
    </>}
  </section>;
}
