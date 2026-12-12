import { useCallback, useEffect, useState, type FormEvent } from "react";
import { NavLink } from "react-router-dom";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  ClipboardPlus,
  GraduationCap,
  History,
  UserRound,
} from "lucide-react";
import { ActionGrid, Badge, Loading, SectionHeading, StatStrip, Table, useToast } from "./WorkspaceUI";
import { api } from "./lib";

type Course = { course_code: string; course_name: string };
type Term = { name: string; academic_years: { year_label: string } };
type Enrollment = { id: number; status: string; courses: Course; semesters: Term };
type Request = Enrollment & {
  reason: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  students: { student_no: string; first_name: string; last_name: string };
};
type Data = {
  requests: Request[];
  courses?: (Course & { id: number })[];
  term?: (Term & { id: number; requests_open: string | null; requests_close: string | null }) | null;
  history?: Enrollment[];
};

function termName(term: Term) {
  return term.name + " · " + term.academic_years.year_label;
}

export function EnrollmentPortal({
  student,
  firstName,
  dedicated = false,
}: {
  student: boolean;
  firstName?: string;
  dedicated?: boolean;
}) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const load = useCallback(async () => setData(await api<Data>("/api/requests")), []);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>, id?: number) {
    event.preventDefault();
    if (busy) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    try {
      const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
      const body = student
        ? { course_id: Number(form.get("course")), semester_id: data?.term?.id }
        : { id, decision: submitter.value, reason: String(form.get("reason") || "").trim() };
      await api("/api/requests", { method: student ? "POST" : "PATCH", body: JSON.stringify(body) });
      if (student) formElement.reset();
      toast(student ? "Request submitted for registrar review." : "Decision saved.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const rows = data?.requests.filter((r) => student || (showHistory ? r.status !== "Pending" : r.status === "Pending")) || [];

  return (
    <>
      {dedicated ? (
        <SectionHeading
          title="Request enrollment"
          subtitle="Choose a course and submit it for registrar review."
          action={
            <NavLink className="button" to="/my/history">
              <History aria-hidden="true" />
              Enrollment history
            </NavLink>
          }
        />
      ) : student ? (
        <SectionHeading
          kicker={data?.term ? termName(data.term) : "Student dashboard"}
          live={Boolean(data?.term)}
          title={`Welcome, ${firstName || "student"}`}
          subtitle="Check your enrolled courses, posted grades, and semester course requests."
          action={
            <NavLink className="button primary" to="/my/enroll">
              <ClipboardPlus aria-hidden="true" />
              Request enrollment
            </NavLink>
          }
        />
      ) : (
        <SectionHeading
          title="Enrollment requests"
          subtitle="Review course requests submitted by students and record registrar decisions."
        />
      )}

      {error && (
        <div role="alert" className="alert error retry-row">
          <span>{error}</span>
          <button type="button" className="button" onClick={() => { setError(""); void load().catch((e) => setError(e.message)); }}>
            Try again
          </button>
        </div>
      )}
      {!data && !error && (
        <section className="card">
          <Loading label="Loading enrollment records..." />
        </section>
      )}

      {data && (
        <div className={student ? "student-dashboard" : undefined}>
          {student && !dedicated && (
            <>
              <StatStrip
                label="Student academic summary"
                items={[
                  {
                    label: "Enrolled courses",
                    value: data.history?.filter((row) => row.status === "Enrolled").length ?? 0,
                    icon: BookOpen,
                  },
                  {
                    label: "Pending requests",
                    value: rows.filter((row) => row.status === "Pending").length,
                    icon: ClipboardList,
                  },
                  {
                    label: "Completed courses",
                    value: data.history?.filter((row) => row.status === "Completed").length ?? 0,
                    icon: GraduationCap,
                  },
                  {
                    label: "Active term",
                    value: data.term ? data.term.name : "None",
                    detail: data.term?.academic_years.year_label,
                    icon: CalendarDays,
                  },
                ]}
              />
              <div style={{ gridColumn: "1 / -1" }}>
                <ActionGrid
                  label="Quick actions"
                  items={[
                    {
                      title: "My Courses",
                      description: "View your currently enrolled subjects for this term.",
                      to: "/my/courses",
                      icon: BookOpen,
                    },
                    {
                      title: "My Grades",
                      description: "Check posted academic grades across completed courses.",
                      to: "/my/grades",
                      icon: GraduationCap,
                    },
                    {
                      title: "Enrollment History",
                      description: "Browse past semester enrollments and status updates.",
                      to: "/my/history",
                      icon: History,
                    },
                    {
                      title: "My Profile",
                      description: "View your student record and university email.",
                      to: "/my/profile",
                      icon: UserRound,
                    },
                  ]}
                />
              </div>
            </>
          )}

          {student && (
            <section className="card student-request-card">
              <header>
                <h2>Request a course</h2>
              </header>
              {data.term ? (
                <form className="form-stack" onSubmit={save}>
                  <div className="request-term">
                    <strong>{termName(data.term)}</strong>
                    {(data.term.requests_open || data.term.requests_close) && (
                      <small>
                        Request window · {data.term.requests_open || "Open"} to {data.term.requests_close || "Ongoing"}
                      </small>
                    )}
                  </div>
                  <label>
                    Course
                    <select name="course" aria-label="Course" required defaultValue="">
                      <option value="" disabled>
                        Select a course
                      </option>
                      {data.courses?.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.course_code} · {c.course_name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!data.courses?.length && <p className="capacity-note">No courses are available to request for this semester.</p>}
                  <button type="submit" className="button primary" disabled={busy || !data.courses?.length}>
                    {busy ? "Submitting..." : "Submit request"}
                  </button>
                </form>
              ) : (
                <p className="capacity-note">No active semester is available.</p>
              )}
            </section>
          )}

          <section className="card">
            <header className="record-heading">
              <h2>{student ? "My requests" : showHistory ? "Decision history" : "Pending requests"}</h2>
              {!student && (
                <button type="button" className="button" onClick={() => setShowHistory(!showHistory)}>
                  {showHistory ? "View pending" : "View decision history"}
                </button>
              )}
            </header>
            {rows.length ? (
              rows.map((r) => (
                <article className="request-row" key={r.id}>
                  <div className="request-row-head">
                    <strong>
                      <span className="mono">{r.courses.course_code}</span> · {r.courses.course_name}
                    </strong>
                    <Badge text={r.status} />
                  </div>
                  <p>{termName(r.semesters)}</p>
                  {!student && (
                    <p>
                      <span className="mono">{r.students.student_no}</span> · {r.students.last_name}, {r.students.first_name}
                    </p>
                  )}
                  {r.reason && <p>Registrar feedback: {r.reason}</p>}
                  {r.reviewed_at && (
                    <small>
                      Reviewed {new Date(r.reviewed_at).toLocaleString()}
                      {!student && " · " + r.reviewed_by}
                    </small>
                  )}
                  {!student && r.status === "Pending" && (
                    <form className="inline-form" onSubmit={(event) => save(event, r.id)}>
                      <label>
                        Reason for return
                        <input name="reason" required maxLength={1000} placeholder="Enter feedback if returning" />
                      </label>
                      <button type="submit" className="button primary" value="Approved" formNoValidate disabled={busy}>
                        Approve
                      </button>
                      <button type="submit" className="button" value="Returned" disabled={busy}>
                        Return
                      </button>
                    </form>
                  )}
                </article>
              ))
            ) : (
              <p className="capacity-note">
                {student
                  ? "You have no course requests yet."
                  : showHistory
                    ? "No decisions recorded yet."
                    : "No requests awaiting review."}
              </p>
            )}
          </section>

          {student && !dedicated && (
            <section className="card student-history">
              <header className="record-heading">
                <h2>Recent enrollments</h2>
                <NavLink className="drill-link" to="/my/history">
                  View enrollment history
                  <ArrowUpRight aria-hidden="true" />
                </NavLink>
              </header>
              {data.history?.length ? (
                <Table heads={["Course", "Semester", "Status"]}>
                  {data.history.slice(0, 5).map((row) => (
                    <tr key={row.id}>
                      <td>
                        <strong className="mono">{row.courses.course_code}</strong> · {row.courses.course_name}
                      </td>
                      <td>{termName(row.semesters)}</td>
                      <td>
                        <Badge text={row.status} />
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <p className="capacity-note">No enrollments yet.</p>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}

export function ViewerOverview() {
  const [report, setReport] = useState<{
    stats: { enrolledStudents: number; enrollments: number; available: number };
    courseCounts: { id: number; course_code: string; capacity: number; enrolled_count: number }[];
  }>();
  const [error, setError] = useState("");
  useEffect(() => {
    api<NonNullable<typeof report>>("/api/dashboard")
      .then(setReport)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <>
      <SectionHeading title="Enrollment reports" />
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {report ? (
        <>
          <StatStrip
            label="Enrollment report totals"
            items={[
              { label: "Enrolled this term", value: report.stats.enrolledStudents },
              { label: "Course enrollments", value: report.stats.enrollments },
              { label: "Open seats", value: report.stats.available },
            ]}
          />
          <section className="card">
            <header>
              <h2>Course capacity</h2>
            </header>
            {report.courseCounts.map((c) => (
              <div className="list-row" key={c.id}>
                <strong className="mono">{c.course_code}</strong>
                <span>
                  {c.enrolled_count} / {c.capacity} seats
                </span>
              </div>
            ))}
          </section>
        </>
      ) : (
        !error && <Loading label="Loading report..." />
      )}
    </>
  );
}

export function AccountLog() {
  const [rows, setRows] = useState<
    { id: number; account_name: string; changed_at: string; old_role: string | null; new_role: string; active: boolean }[]
  >([]);
  const [error, setError] = useState("");
  useEffect(() => {
    api<typeof rows>("/api/account-changes")
      .then((list) => setRows(Array.isArray(list) ? list : []))
      .catch((e) => setError(e.message));
  }, []);
  return (
    <section className="card">
      <header>
        <h2>Recent account changes</h2>
      </header>
      {error && (
        <p className="alert error" role="alert">
          {error}
        </p>
      )}
      {rows.map((row) => (
        <div key={row.id} className="list-row">
          <strong>{row.account_name}</strong>
          <small>
            {row.old_role || "Created"} to {row.new_role} · {row.active ? "Active" : "Inactive"} ·{" "}
            {new Date(row.changed_at).toLocaleString()}
          </small>
        </div>
      ))}
      {!rows.length && !error && <p className="capacity-note">No changes recorded yet.</p>}
    </section>
  );
}
