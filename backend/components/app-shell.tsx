import Link from "next/link";
import { BookOpen, Bot, ChartNoAxesCombined, ClipboardList, GraduationCap, LayoutDashboard, LogOut, Settings, Users } from "lucide-react";
import { signOut } from "@/app/actions";
import type { Profile } from "@/lib/types";

const links = [
  ["/dashboard", "Dashboard", LayoutDashboard], ["/students", "Students", Users], ["/courses", "Courses", BookOpen],
  ["/enrollments", "Enrollment", ClipboardList], ["/reports", "Reports", ChartNoAxesCombined],
] as const;

export function AppShell({ profile, children }: { profile: Profile; children: React.ReactNode }) {
  return <div className="app-shell"><aside className="sidebar"><Link href="/dashboard" className="sidebar-brand"><GraduationCap/><span><strong>SEIS</strong><small>Academic Admin</small></span></Link>
    <nav>{links.map(([href, label, Icon]) => <Link href={href} key={href}><Icon size={19}/>{label}</Link>)}
      {profile.role === "admin" && <><Link href="/users"><Users size={19}/>Users</Link><Link href="/settings"><Settings size={19}/>Settings</Link></>}
    </nav><div className="sidebar-foot"><Bot size={18}/><span>SEIS Assistant enabled</span></div></aside>
    <div className="workspace"><header className="topbar"><div><strong>{profile.full_name}</strong><span>{profile.role}</span></div><form action={signOut}><button className="icon-button" aria-label="Sign out"><LogOut size={19}/></button></form></header><main className="content">{children}</main></div>
  </div>;
}
