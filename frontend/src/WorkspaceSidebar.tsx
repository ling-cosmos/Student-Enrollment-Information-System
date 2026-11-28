import { useEffect, useRef, useState } from "react";
import { Fragment } from "react";
import { routesFor } from "./navigation";
import { NavLink } from "react-router-dom";
import { BookOpen, ChartNoAxesCombined, ChevronLeft, ChevronRight, ClipboardList, GraduationCap, LayoutDashboard, LogOut, Menu, Settings, Users, X, type LucideIcon } from "lucide-react";
import { supabase, type Profile } from "./lib";
import "./workspace-sidebar.css";

type PanelProps = { profile: Profile; onPassword: () => void };
function CollapseButton({ small, drawer, onClick }: { small: boolean; drawer: boolean; onClick: () => void }) {
  const label = drawer ? "Close navigation" : small ? "Expand sidebar" : "Collapse sidebar";
  const Icon = drawer ? X : small ? ChevronRight : ChevronLeft;
  return <button className="cs-collapse" aria-label={label} title={label} onClick={onClick}><Icon size={16}/></button>;
}

function UserCard({ profile, onPassword }: PanelProps) {
  const [view, setView] = useState<"closed" | "menu" | "profile">("closed");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setView("closed");
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  return <div className="cs-account" ref={root} onKeyDown={e => {
    if (e.key === "Escape" && view !== "closed") {
      e.preventDefault(); e.stopPropagation(); setView("closed"); trigger.current?.focus();
    }
  }}>
    <button ref={trigger} className="cs-user" title="Account menu" aria-label={'Account menu for ' + profile.full_name} aria-expanded={view !== "closed"} onClick={() => setView(view === "closed" ? "menu" : "closed")}>
      <span className="cs-avatar">{profile.full_name.slice(0, 1).toUpperCase()}<i/></span>
      <span className="cs-copy"><span className="cs-name"><strong>{profile.full_name}</strong><b>{profile.role}</b></span><small>{profile.email}</small></span>
    </button>
    {view !== "closed" && <div className="cs-pop">
      <button onClick={() => setView(view === "profile" ? "menu" : "profile")} aria-expanded={view === "profile"}>Profile</button>
      {view === "profile" && <p>{profile.full_name}<br/>{profile.email}<br/>{profile.role}</p>}
      <button onClick={() => {setView("closed"); onPassword();}}>Change password</button>
      <button onClick={() => void supabase.auth.signOut()}>Sign out</button>
    </div>}
  </div>;
}

function NavItem({ to, label, icon: Icon, close }: {to: string; label: string; icon: LucideIcon; close: () => void}) {
  return <NavLink end to={to} title={label} aria-label={label} className="cs-item" onClick={close}><Icon/><span>{label}</span></NavLink>;
}

export function WorkspaceSidebar({ profile, onPassword }: PanelProps) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("seis-sidebar-collapsed") === "true");
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 900px)").matches);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const media = matchMedia("(max-width: 900px)");
    const change = () => setMobile(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => { localStorage.setItem("seis-sidebar-collapsed", String(collapsed)); }, [collapsed]);
  const small = collapsed && !mobile;
  const close = () => dialog.current?.close();
  const entries = routesFor(profile.role);
  const icons:Record<string,LucideIcon> = {Main:LayoutDashboard,Students:Users,Enrollment:ClipboardList,Courses:BookOpen,Reports:ChartNoAxesCombined,System:Settings,"My Academics":BookOpen,Account:Users};
  const panel = <aside className={'cs-panel' + (small ? ' cs-small' : '')} aria-label="Workspace sidebar">
    <div className="cs-brand"><GraduationCap/><span><strong>SEIS</strong><small>Academic workspace</small></span></div>
    <CollapseButton small={small} drawer={mobile} onClick={() => mobile ? close() : setCollapsed(!collapsed)}/>
    <UserCard profile={profile} onPassword={() => {close(); onPassword();}}/>
    <nav className="cs-nav" aria-label="Main navigation">
      {entries.map((entry,i) => <Fragment key={entry.path}>
        {entries[i-1]?.group !== entry.group && <p>{entry.group}</p>}
        <NavItem to={entry.path} label={entry.label} icon={icons[entry.group]} close={close}/>
      </Fragment>)}
      {profile.role === "student" && <button className="cs-item" aria-label="Logout" title="Logout" onClick={() => void supabase.auth.signOut()}><LogOut/><span>Logout</span></button>}
    </nav>
    <footer>{profile.role !== "student" && <button className="cs-item" aria-label="Sign out" title="Sign out" onClick={() => void supabase.auth.signOut()}><LogOut/><span>Sign out</span></button>}
    </footer>
  </aside>;
  return mobile ? <><button className="cs-launch" title="Open navigation" aria-label="Open navigation" onClick={() => dialog.current?.showModal()}><Menu/></button>
    <dialog className="cs-drawer" aria-label="Workspace navigation" ref={dialog} onClick={event => {if (event.target === dialog.current) close();}}>{panel}</dialog></> : panel;
}
