import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { BookOpen, ChartNoAxesCombined, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, GraduationCap, LayoutDashboard, LogOut, Menu, Settings, Users, X, type LucideIcon } from "lucide-react";
import { supabase, type Profile } from "./lib";
import "./workspace-sidebar.css";

type PanelProps = { profile: Profile; onPassword: () => void };
type Entry = { label: string; to?: string; add?: boolean };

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

function NavGroup({ label, icon: Icon, entries, small, expand, close }: {
  label: string; icon: LucideIcon; entries: Entry[]; small: boolean; expand: () => void; close: () => void;
}) {
  const { pathname, search } = useLocation();
  const destination = pathname + search;
  const active = entries.some(entry => entry.to === pathname);
  const [open, setOpen] = useState(active);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function keys(event: KeyboardEvent) {
    const links = Array.from(root.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
    const index = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "ArrowLeft") { setOpen(false); trigger.current?.focus(); }
    else if (event.key === "ArrowRight" || event.key === "ArrowDown" || event.key === "ArrowUp") {
      expand(); setOpen(true);
      requestAnimationFrame(() => {
        const items = root.current?.querySelectorAll<HTMLAnchorElement>("a");
        if (items?.length) items[(index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
      });
    } else return;
    event.preventDefault();
  }
  return <div ref={root} onKeyDown={keys}>
    <button ref={trigger} className={'cs-item' + (active ? ' cs-current' : '')} title={label} aria-label={label} aria-expanded={open && !small} onClick={() => {expand(); setOpen(small || !open);}}>
      <Icon/><span>{label}</span><ChevronDown className="cs-chevron"/>
    </button>
    {open && !small && <div className="cs-children">{entries.map(entry => entry.to ?
      <Link key={entry.label} to={entry.to} state={entry.add ? {addStudent:true} : null} onClick={close} aria-current={(entry.to === destination || (pathname === "/students" && entry.to === pathname)) && !entry.add ? "page" : undefined}>{entry.label}</Link> :
      <span key={entry.label} aria-disabled="true" title="Unavailable in SEIS">{entry.label}</span>)}</div>}
  </div>;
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
  const group = {small, close, expand: () => {if (small) setCollapsed(false);}};
  const panel = <aside className={'cs-panel' + (small ? ' cs-small' : '')} aria-label="Workspace sidebar">
    <div className="cs-brand"><GraduationCap/><span><strong>SEIS</strong><small>Academic workspace</small></span></div>
    <CollapseButton small={small} drawer={mobile} onClick={() => mobile ? close() : setCollapsed(!collapsed)}/>
    <UserCard profile={profile} onPassword={() => {close(); onPassword();}}/>
    <nav className="cs-nav" aria-label="Main navigation">
      <p>Menu</p>
      <NavItem to="/dashboard" label="Overview" icon={LayoutDashboard} close={close}/>
      <NavGroup {...group} label="Students" icon={Users} entries={[{label:"All students",to:"/students"}, ...(profile.role === "viewer" ? [] : [{label:"Add student",to:"/students",add:true}]), {label:"Import"}]}/>
      <NavGroup {...group} label="Courses" icon={BookOpen} entries={[{label:"Catalog",to:"/courses"},{label:"Schedules"}]}/>
      <NavGroup {...group} label="Enrollment" icon={ClipboardList} entries={[{label:"Current term",to:"/enrollments?term=current"},{label:"Pending"},{label:"History",to:"/enrollments"}]}/>
      <NavItem to="/reports" label="Reports" icon={ChartNoAxesCombined} close={close}/>
      {profile.role === "admin" && <NavItem to="/users" label="Users" icon={Users} close={close}/>}
    </nav>
    <footer>{profile.role === "admin" && <NavItem to="/settings" label="Settings" icon={Settings} close={close}/>}
      <button className="cs-item" title="Sign out" aria-label="Sign out" onClick={() => void supabase.auth.signOut()}><LogOut/><span>Sign out</span></button>
    </footer>
  </aside>;
  return mobile ? <><button className="cs-launch" title="Open navigation" aria-label="Open navigation" onClick={() => dialog.current?.showModal()}><Menu/></button>
    <dialog className="cs-drawer" aria-label="Workspace navigation" ref={dialog} onClick={event => {if (event.target === dialog.current) close();}}>{panel}</dialog></> : panel;
}
