import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Bell, BookOpen, BookPlus, CalendarDays, ChartColumn, ChevronDown, ClipboardList, ClipboardPlus, GraduationCap, History, KeyRound, LayoutDashboard, LogOut, Menu, Search, ShieldAlert, UserRound, UserPlus, Users, X, type LucideIcon } from "lucide-react";
import { SecurityAlertBell } from "./SecurityAlerts";
import { routesFor } from "./navigation";
import { api, supabase, type Profile, type Student } from "./lib";

type SearchStudent = Student & { program?: string };
function StudentSearch() {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<SearchStudent[]>([]);
  const [status, setStatus] = useState("");
  const [selected, select] = useState<SearchStudent>();
  const root = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const cache = useRef<SearchStudent[] | null>(null);
  useEffect(() => {
    if (!query.trim()) {cache.current = null; return;}
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = cache.current ?? await api<SearchStudent[]>("/api/students", { signal: controller.signal });
        if (controller.signal.aborted) return;
        cache.current = data;
        const matches = data.filter(s => [s.first_name+" "+s.last_name,s.last_name+", "+s.first_name,s.student_no,s.program].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
        setRows(matches); setStatus(matches.length ? "" : "No students found");
      } catch { if (!controller.signal.aborted) setStatus("Unable to load students."); }
    }, 300);
    return () => {clearTimeout(timer); controller.abort();};
  }, [query]);
  useEffect(() => {
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setQuery(""); };
    document.addEventListener("pointerdown", outside); return () => document.removeEventListener("pointerdown", outside);
  }, []);
  function open(student: SearchStudent) {select(student); setQuery(""); dialog.current?.showModal();}
  return <div className="student-search" ref={root} onKeyDown={e => {
    if (e.key === "Escape") {setQuery(""); input.current?.focus();}
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const buttons = Array.from(root.current!.querySelectorAll<HTMLButtonElement>(".search-results button"));
      if (buttons.length) {e.preventDefault(); const index = buttons.indexOf(document.activeElement as HTMLButtonElement); buttons[(index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();}
    }
  }}><form role="search" onSubmit={e => {e.preventDefault(); if (rows[0] && query.trim()) open(rows[0]);}}>
    <Search size={16}/><input ref={input} aria-label="Search students" placeholder="Search…" value={query} onChange={e => {setQuery(e.target.value);setRows([]);setStatus("Searching…");}}/><kbd>↵</kbd></form>
    {query.trim() && <div className="search-results">{status && <p role="status">{status}</p>}{rows.map(s => <button key={s.id} onClick={() => open(s)}>{s.first_name} {s.last_name}<small>{s.student_no} · {s.program || "Program unavailable"}</small></button>)}</div>}
    <dialog ref={dialog} className="seis-dialog" aria-label="Student profile" onClose={() => {select(undefined);input.current?.focus();}}>
      {selected && <><header><h2>{selected.first_name} {selected.last_name}</h2><button aria-label="Close student profile" onClick={() => dialog.current?.close()}><X/></button></header>
      <dl>{Object.entries({"Student ID":selected.student_no,Program:selected.program || "Unavailable",Status:selected.status,Email:selected.email}).filter(([,v])=>v).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
    </dialog>
  </div>;
}

const routeDetails: Record<string, {icon: LucideIcon; description: string}> = {
  "/reports/student-enrollment": {icon: ClipboardList, description: "Review an individual student’s courses and enrollment history"},
  "/my/enroll": {icon: ClipboardPlus, description: "Request a course for the active semester"},
  "/dashboard": {icon: LayoutDashboard, description: "See the current semester at a glance"},
  "/students": {icon: Users, description: "Find student records"},
  "/students/add": {icon: UserPlus, description: "Create a student record"},
  "/enrollments/add": {icon: ClipboardPlus, description: "Enroll a student in a course"},
  "/enrollments/current": {icon: ClipboardList, description: "View current student enrollments"},
  "/enrollments/history": {icon: History, description: "Look up past enrollments"},
  "/courses": {icon: BookOpen, description: "Browse the course catalog"},
  "/courses/add": {icon: BookPlus, description: "Create a course"},
  "/reports/students": {icon: ChartColumn, description: "Review student records and status"},
  "/reports/enrollment": {icon: ChartColumn, description: "Review enrollment by term"},
  "/reports/courses": {icon: ChartColumn, description: "Review course capacity and usage"},
  "/users": {icon: Users, description: "Manage accounts and roles"},
  "/users/add": {icon: UserPlus, description: "Create a user account"},
  "/settings/years": {icon: CalendarDays, description: "Manage academic years"},
  "/settings/semesters": {icon: CalendarDays, description: "Manage semesters and active terms"},
  "/security": {icon: ShieldAlert, description: "SQL injection attempts blocked by the ML layer"},
  "/my/courses": {icon: BookOpen, description: "View your enrolled courses"},
  "/my/grades": {icon: GraduationCap, description: "View your grades"},
  "/my/history": {icon: History, description: "Review your past enrollments"},
  "/my/profile": {icon: UserRound, description: "View your account and student details"},
  "/my/password": {icon: KeyRound, description: "Update your sign-in password"},
};

export function TopNavigation({profile, onPassword}:{profile:Profile;onPassword:()=>void}) {
  const [panel, setPanel] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const groupNav = useRef<HTMLElement>(null);
  const [pending, setPending] = useState<number>();
  const owner = useRef<HTMLElement | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const location = useLocation();
  const staff = profile.role === "admin" || profile.role === "registrar";
  const entries = routesFor(profile.role);
  const groups = [...new Set(entries.map(entry => entry.group))];

  useEffect(() => {
    if (!staff) return;
    const controller = new AbortController();
    const refresh = () => api<{requests:{status:string}[]}>("/api/requests",{signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) setPending(data.requests.filter(r=>r.status==="Pending").length);
    }).catch(()=>{});
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => {controller.abort();clearInterval(timer);};
  }, [staff,location.key]);

  useEffect(() => {setPanel(null);setMobileOpen(false);}, [location.key]);
  useEffect(() => {
    if (!mobileOpen) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!groupNav.current?.contains(target) && !mobileTrigger.current?.contains(target)) setMobileOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !panel) {
        setMobileOpen(false);
        mobileTrigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [mobileOpen, panel]);
  useEffect(() => {
    if (!panel) return;
    const outside = (event: PointerEvent | FocusEvent) => {
      if (!owner.current?.contains(event.target as Node)) setPanel(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanel(null);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [panel]);

  function toggle(name: string, button: HTMLButtonElement) {
    trigger.current = button;
    owner.current = button.parentElement;
    setPanel(current => current === name ? null : name);
  }

  function selectOption() {
    trigger.current?.focus();
    setPanel(null);
    if (mobileOpen) mobileTrigger.current?.focus();
    setMobileOpen(false);
  }

  return <header className="seis-header">
    <div className="seis-start">
      <NavLink to="/dashboard" className="seis-brand">SEIS</NavLink>
      {staff && <StudentSearch/>}
    </div>
    <nav ref={groupNav} id="seis-main-navigation" className="seis-groups" aria-label="Main navigation" data-mobile-open={mobileOpen}>
      {groups.map((group, index) => {
        const options = entries.filter(entry => entry.group === group);
        const id = "seis-nav-" + index;
        if (group === "Main" && profile.role !== "admin") return <div className="seis-group" key={group}>
          <NavLink className="seis-dashboard-link" end to="/dashboard" onClick={selectOption}>Dashboard</NavLink>
        </div>;
        return <div className="seis-group" key={group}>
          <button type="button" aria-expanded={panel === group} aria-controls={id}
            data-current={options.some(entry => entry.path === location.pathname)}
            onClick={event => toggle(group, event.currentTarget)}>
            {group}<ChevronDown aria-hidden="true"/>
          </button>
          <div id={id} className="seis-menu" hidden={panel !== group}>
            {options.map(entry => {
              const {icon: Icon, description} = routeDetails[entry.path];
              return <NavLink end key={entry.path} to={entry.path} onClick={selectOption}>
                <span className="menu-icon"><Icon aria-hidden="true"/></span><span>{entry.label}<small>{description}</small></span>
              </NavLink>;
            })}
            {group === "Account" && <button type="button" onClick={() => void supabase.auth.signOut()}>
              <span className="menu-icon"><LogOut aria-hidden="true"/></span><span>Logout<small>End your SEIS session</small></span>
            </button>}
          </div>
        </div>;
      })}
    </nav>
    <div className="seis-tools">
      <button ref={mobileTrigger} type="button" className="seis-mobile-toggle" aria-label="Navigation menu"
        aria-expanded={mobileOpen} aria-controls="seis-main-navigation"
        onClick={() => {setPanel(null);setMobileOpen(!mobileOpen);}}><Menu aria-hidden="true"/></button>
      {staff && <NavLink className="seis-requests" to="/requests" title="Enrollment requests"
        aria-label={pending === undefined ? "Enrollment requests" : `Enrollment requests, ${pending} pending`}>
        <Bell aria-hidden="true"/>{pending !== undefined && <span className="count">{pending}</span>}
      </NavLink>}
      {profile.role === "admin" && <SecurityAlertBell/>}
      {profile.role === "admin" && <NavLink to="/settings">Settings</NavLink>}
      <button type="button" aria-label="Change password" onClick={()=>{setPanel(null);onPassword();}}><KeyRound aria-hidden="true"/></button>
      <div className="seis-account">
        <button type="button" className="seis-avatar" aria-label="Account menu" aria-expanded={panel === "avatar"} aria-controls="seis-account-menu"
          onClick={event => toggle("avatar", event.currentTarget)}>
          <span className="avatar-initial" aria-hidden="true">{profile.full_name.slice(0,1)}</span>
          <span className="seis-account-name">{profile.full_name}</span>
          <span className="count seis-account-role">{profile.role}</span>
        </button>
        <div id="seis-account-menu" className="account-pop" hidden={panel !== "avatar"}>
          <strong>{profile.full_name}</strong> <span className="count">{profile.role}</span>
          <small>{profile.email}</small>
          <button type="button" onClick={() => void supabase.auth.signOut()}><LogOut aria-hidden="true"/>Logout</button>
        </div>
      </div>
    </div>
  </header>;
}
