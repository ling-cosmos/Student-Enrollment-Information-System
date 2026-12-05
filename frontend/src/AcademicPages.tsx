import { useEffect, useState } from "react";
import { Badge, Loading, RecordTable } from "./WorkspaceUI";
import { api, supabase, type Student } from "./lib";

type Sheet = { columns:string[]; rows:string[][]; empty:string };
type RecordRow = {
  status:string;
  courses:{course_code:string;course_name:string};
  semesters:{name:string; academic_years:{year_label:string}};
  grades:{grade:string}|null;
};

async function academic(path:string):Promise<Sheet> {
  if (path === "/my/profile") {
    const {data,error} = await supabase.from("students")
      .select("student_no,first_name,last_name,email,status").maybeSingle<Student>();
    if (error) throw error;
    return {columns:["Field","Details"],empty:"No student record is linked to this account.",
      rows:data ? [["Student number",data.student_no],["Name",data.first_name+" "+data.last_name],
        ["Email",data.email],["Status",data.status]] : []};
  }
  const grades = path === "/my/grades";
  let query = supabase.from("enrollments").select("status,courses(course_code,course_name),semesters(name,academic_years(year_label)),grades(grade)")
    .order("enrolled_at",{ascending:false});
  if (path === "/my/courses") query = query.eq("status","Enrolled");
  const {data,error} = await query.returns<RecordRow[]>();
  if (error) throw error;
  return {columns:["Course","Semester",grades?"Grade":"Status"],
    empty:grades?"No grades have been posted.":"No enrollments to display.",
    rows:(data ?? []).filter(row=>!grades || row.grades).map(row=>[
      row.courses.course_code+" — "+row.courses.course_name,
      row.semesters.name+" · "+row.semesters.academic_years.year_label,
      grades ? row.grades!.grade : row.status])};
}

async function report(path:string):Promise<Sheet> {
  if (path === "/reports/courses") {
    const data = await api<{courseCounts:{course_code:string;capacity:number;enrolled_count:number}[]}>("/api/dashboard");
    return {columns:["Course","Enrolled","Seat capacity"],empty:"No active courses in the current semester.",
      rows:data.courseCounts.map(c=>[c.course_code,String(c.enrolled_count),String(c.capacity)])};
  }
  const students = path === "/reports/students";
  const {data,error} = await supabase.from(students?"student_status_totals":"enrollment_status_totals")
    .select("status,total").order("status");
  if (error) throw error;
  return {columns:["Status",students?"Students":"Enrollments"],empty:"No records to report.",
    rows:data.map(row=>[row.status,String(row.total)])};
}

function DataPage({title,path,load}:{title:string;path:string;load:(path:string)=>Promise<Sheet>}) {
  const [sheet,setSheet] = useState<Sheet>();
  const [error,setError] = useState("");
  useEffect(()=>{
    let current = true;
    load(path).then(data=>{if(current)setSheet(data)}).catch(err=>{if(current)setError(err.message)});
    return ()=>{current=false};
  },[path,load]);
  return <><header className="page-head"><h1>{title}</h1></header><section className="card">
    {error ? <p className="alert error" role="alert">{error}</p> : !sheet ? <Loading/> :
      path === "/my/profile" && sheet.rows.length ? <dl className="profile-details">
        {sheet.rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{label === "Status" ? <Badge text={value}/> : value}</dd></div>)}
      </dl> : <RecordTable heads={sheet.columns} label="Search records" empty={sheet.empty}
        rows={sheet.rows.map((row,index) => {
          const statusIndex = sheet.columns.indexOf("Status");
          return {key:index, search:row.join(" "), status:row[statusIndex], cells:row.map((value,column) =>
            column === statusIndex ? <Badge text={value}/> : value)};
        })}/>}

  </section></>;
}
const titles:Record<string,string> = {
  "/my/profile":"My Profile","/my/grades":"My Grades","/my/courses":"My Courses","/my/history":"Enrollment History",
  "/reports/students":"Student report","/reports/courses":"Course report","/reports/enrollment":"Enrollment report"
};
export function AcademicPage({path}:{path:string}) {return <DataPage title={titles[path]} path={path} load={academic}/>;}
export function ReportPage({path}:{path:string}) {return <DataPage title={titles[path]} path={path} load={report}/>;}
