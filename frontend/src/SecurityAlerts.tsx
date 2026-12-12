import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { api } from "./lib";
import { Loading, RecordTable, SectionHeading, useToast } from "./WorkspaceUI";
import "./security.css";

export type SecurityAlert = {
  id: number; created_at: string; ip_address: string; user_agent: string | null; device: string | null;
  method: string; path: string; field: string; input: string; score: number; confidence: number;
  user_id: string | null; user_email: string | null; reviewed: boolean; reviewed_at: string | null;
};

const when = (date: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date));
const percent = (value: number) => `${(value * 100).toFixed(value >= 0.999 ? 1 : 0)}%`;

function Confidence({ value }: { value: number }) {
  const level = value >= 0.95 ? "high" : value >= 0.8 ? "medium" : "low";
  return <span className={`sqli-confidence ${level}`} title={`Model confidence that this is an SQL injection: ${(value * 100).toFixed(2)}%`}>
    <span className="sqli-meter" aria-hidden="true"><i style={{ width: `${Math.round(value * 100)}%` }}/></span>{percent(value)}
  </span>;
}

export function SecurityAlertsPage() {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const toast = useToast();
  const load = () => api<SecurityAlert[]>("/api/security/alerts")
    .then(data => { setAlerts(data); setError(""); })
    .catch(e => setError((e as Error).message))
    .finally(() => setLoading(false));
  useEffect(() => { void load(); const timer = setInterval(load, 15000); return () => clearInterval(timer); }, []);

  async function review(alert: SecurityAlert) {
    try {
      await api("/api/security/alerts", { method: "PATCH", body: JSON.stringify({ id: alert.id }) });
      toast("Alert marked as reviewed.");
      void load();
    } catch (e) { setError((e as Error).message); }
  }

  const open = alerts.filter(a => !a.reviewed).length;
  return <>
    <SectionHeading title="Security alerts" subtitle="SQL injection attempts blocked by the machine learning layer before they reached the database."/>
    {error && <div className="alert error" role="alert">{error}</div>}
    <section className="sqli-summary" aria-label="Alert summary">
      <div><strong>{alerts.length}</strong><span>Blocked attempts</span></div>
      <div><strong>{open}</strong><span>Not yet reviewed</span></div>
      <div><strong>{new Set(alerts.map(a => a.ip_address)).size}</strong><span>Unique IP addresses</span></div>
    </section>
    <section className="card"><header><h2>Blocked requests</h2></header>
      {loading ? <Loading label="Loading alerts…"/> : <RecordTable label="Search IP, device, user or input"
        heads={["Time", "Confidence", "Input", "IP address", "Device", "User", "Where", "Status"]}
        empty="No SQL injection attempts have been detected."
        rows={alerts.map(a => ({
          key: a.id,
          status: a.reviewed ? "Reviewed" : "New",
          search: [a.ip_address, a.device, a.user_email, a.input, a.path, a.field].join(" "),
          cells: [
            when(a.created_at),
            <Confidence value={a.confidence}/>,
            <code className="sqli-input" title={a.input}>{a.input}</code>,
            <span className="sqli-ip">{a.ip_address}</span>,
            <span title={a.user_agent ?? ""}>{a.device ?? "Unknown device"}</span>,
            a.user_email ?? <span className="sqli-muted">Not signed in</span>,
            <span className="sqli-muted">{a.method} {a.path}<br/>field: {a.field}</span>,
            a.reviewed ? <span className="badge completed">Reviewed</span>
              : <button type="button" className="button" onClick={() => void review(a)}>Mark reviewed</button>,
          ],
        }))}/>}
    </section>
  </>;
}

// Header indicator for admins: shows unreviewed alerts and pops a notification when a new attempt arrives.
export function SecurityAlertBell() {
  const [open, setOpen] = useState<number>();
  const lastSeen = useRef<number | null>(null);
  const toast = useToast();
  const notify = useRef(toast);
  notify.current = toast;
  const location = useLocation();
  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => api<SecurityAlert[]>("/api/security/alerts", { signal: controller.signal }).then(alerts => {
      if (controller.signal.aborted) return;
      setOpen(alerts.filter(a => !a.reviewed).length);
      const newest = alerts[0];
      if (newest && lastSeen.current !== null && newest.id > lastSeen.current)
        notify.current(`Possible SQL injection blocked from ${newest.ip_address} (${newest.device ?? "unknown device"}), ${percent(newest.confidence)} confidence.`);
      lastSeen.current = newest?.id ?? 0;
    }).catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [location.key]);
  return <NavLink className={`seis-requests sqli-bell${open ? " has-alerts" : ""}`} to="/security" title="Security alerts"
    aria-label={open === undefined ? "Security alerts" : `Security alerts, ${open} not reviewed`}>
    <ShieldAlert aria-hidden="true"/>{open ? <span className="count">{open}</span> : null}
  </NavLink>;
}
