import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Hash, Mail, UserRound, type LucideIcon } from "lucide-react";
import { ActionGrid, Badge, Loading, RecordTable, SectionHeading } from "./WorkspaceUI";
import { api, supabase, type Student } from "./lib";

type Sheet = { columns: string[]; rows: string[][]; empty: string };
type RecordRow = {
  status: string;
  courses: { course_code: string; course_name: string };
  semesters: { name: string; academic_years: { year_label: string } };
  grades: { grade: string } | null;
};

async function academic(path: string): Promise<Sheet> {
  if (path === "/my/profile") {
    const { data, error } = await supabase
      .from("students")
      .select("student_no,first_name,last_name,email,status")
      .maybeSingle<Student>();
    if (error) throw new Error(error.message || "Unable to load student profile.");
    return {
      columns: ["Field", "Details"],
      empty: "No student record is linked to this account.",
      rows: data
        ? [
            ["Student number", data.student_no],
            ["Name", data.first_name + " " + data.last_name],
            ["Email", data.email],
            ["Status", data.status],
          ]
        : [],
    };
  }
  const grades = path === "/my/grades";
  let query = supabase
    .from("enrollments")
    .select("status,courses(course_code,course_name),semesters(name,academic_years(year_label)),grades(grade)")
    .order("enrolled_at", { ascending: false });
  if (path === "/my/courses") query = query.eq("status", "Enrolled");
  const { data, error } = await query.returns<RecordRow[]>();
  if (error) throw new Error(error.message || "Unable to load academic records.");
  return {
    columns: ["Course", "Semester", grades ? "Grade" : "Status"],
    empty: grades ? "No grades have been posted yet." : "No enrollments yet.",
    rows: (data ?? [])
      .filter((row) => !grades || row.grades)
      .map((row) => [
        row.courses.course_code + " · " + row.courses.course_name,
        row.semesters.name + " · " + row.semesters.academic_years.year_label,
        grades ? row.grades!.grade : row.status,
      ]),
  };
}

function groupByStatus(items: { status?: string | null }[]): string[][] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = item.status || "Unknown";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([status, total]) => [status, String(total)]);
}

async function report(path: string, signal?: AbortSignal): Promise<Sheet> {
  if (path === "/reports/courses") {
    const data = await api<{
      courseCounts?: { course_code: string; course_name?: string; capacity: number; enrolled_count: number }[];
    }>("/api/dashboard", { signal });
    const list = Array.isArray(data?.courseCounts) ? data.courseCounts : [];
    return {
      columns: ["Course", "Enrolled", "Seat capacity", "Percent filled"],
      empty: "No active courses in the current semester.",
      rows: list.map((c) => {
        const pct = c.capacity > 0 ? Math.min(100, Math.round((c.enrolled_count * 100) / c.capacity)) : 0;
        return [c.course_code, String(c.enrolled_count), String(c.capacity), `${pct}%`];
      }),
    };
  }

  const isStudents = path === "/reports/students";
  try {
    const { data, error } = await supabase
      .from(isStudents ? "student_status_totals" : "enrollment_status_totals")
      .select("status,total")
      .order("status");
    if (!error && Array.isArray(data)) {
      return {
        columns: ["Status", isStudents ? "Students" : "Enrollments"],
        empty: "No records to report yet.",
        rows: data.map((row) => [String(row.status), String(row.total)]),
      };
    }
  } catch {
    // Fall back to authenticated Next.js API aggregation below.
  }

  const rows = await api<{ status?: string }[]>(isStudents ? "/api/students" : "/api/enrollments", { signal });
  return {
    columns: ["Status", isStudents ? "Students" : "Enrollments"],
    empty: "No records to report yet.",
    rows: groupByStatus(Array.isArray(rows) ? rows : []),
  };
}

const profileMeta: Record<string, { icon: LucideIcon; description: string; mono?: boolean }> = {
  "Student number": { icon: Hash, description: "Official university student identifier", mono: true },
  Name: { icon: UserRound, description: "Registered full legal name" },
  Email: { icon: Mail, description: "University email address" },
  Status: { icon: BadgeCheck, description: "Current enrollment standing" },
};

function DataPage({
  title,
  subtitle,
  path,
  load,
}: {
  title: string;
  subtitle?: string;
  path: string;
  load: (path: string, signal?: AbortSignal) => Promise<Sheet>;
}) {
  const [sheet, setSheet] = useState<Sheet>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setSheet(undefined);
    setError("");
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setSheet(undefined);
    setError("");
    load(path, controller.signal)
      .then((data) => {
        if (active) setSheet(data);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Unable to load records right now.");
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [path, load, attempt]);

  if (path === "/my/profile") {
    return (
      <>
        <SectionHeading title={title} subtitle={subtitle} />
        {error ? (
          <div className="alert error retry-row" role="alert">
            <span>{error}</span>
            <button type="button" className="button" onClick={retry}>
              Try again
            </button>
          </div>
        ) : !sheet ? (
          <section className="card">
            <Loading />
          </section>
        ) : sheet.rows.length ? (
          <ActionGrid
            label="Student profile details"
            items={sheet.rows.map(([label, value]) => ({
              title: label,
              description: profileMeta[label]?.description ?? "Student account detail",
              detail: value,
              detailMono: profileMeta[label]?.mono,
              icon: profileMeta[label]?.icon ?? UserRound,
            }))}
          />
        ) : (
          <section className="card">
            <p className="capacity-note">{sheet.empty}</p>
          </section>
        )}
      </>
    );
  }

  return (
    <>
      <SectionHeading title={title} subtitle={subtitle} />
      <section className="card">
        {error ? (
          <div className="alert error retry-row" role="alert" style={{ margin: 20 }}>
            <span>{error}</span>
            <button type="button" className="button" onClick={retry}>
              Try again
            </button>
          </div>
        ) : !sheet ? (
          <Loading />
        ) : (
          <RecordTable
            heads={sheet.columns}
            label="Search records"
            empty={sheet.empty}
            rows={sheet.rows.map((row, index) => {
              const statusIndex = sheet.columns.indexOf("Status");
              const courseIndex = sheet.columns.indexOf("Course");
              return {
                key: index,
                search: row.join(" "),
                status: row[statusIndex],
                cells: row.map((value, column) =>
                  column === statusIndex ? (
                    <Badge text={value} />
                  ) : column === courseIndex && !value.includes(" · ") ? (
                    <span className="mono">{value}</span>
                  ) : (
                    value
                  )
                ),
              };
            })}
          />
        )}
      </section>
    </>
  );
}

const pageMeta: Record<string, { title: string; subtitle: string }> = {
  "/my/profile": { title: "My Profile", subtitle: "Student record details linked to your university account." },
  "/my/grades": { title: "My Grades", subtitle: "Posted course grades across your enrolled semesters." },
  "/my/courses": { title: "My Courses", subtitle: "Courses you are currently enrolled in this semester." },
  "/my/history": { title: "Enrollment History", subtitle: "Complete record of your past and current course enrollments." },
  "/reports/students": { title: "Student report", subtitle: "Summary of student totals grouped by current status." },
  "/reports/courses": { title: "Course report", subtitle: "Seat enrollment, capacity, and fill rate across active courses." },
  "/reports/enrollment": { title: "Enrollment report", subtitle: "Summary of enrollment totals grouped by status." },
};

export function AcademicPage({ path }: { path: string }) {
  const meta = pageMeta[path] ?? { title: "Academic Records", subtitle: "" };
  return <DataPage title={meta.title} subtitle={meta.subtitle} path={path} load={academic} />;
}

export function ReportPage({ path }: { path: string }) {
  const meta = pageMeta[path] ?? { title: "Reports", subtitle: "" };
  return <DataPage title={meta.title} subtitle={meta.subtitle} path={path} load={report} />;
}
