import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Globe, ShieldAlert, ShieldCheck } from "lucide-react";
import { api } from "./lib";
import { Loading, RecordTable, SectionHeading, StatStrip, useToast } from "./WorkspaceUI";

export type SecurityAlert = {
  id: number;
  created_at: string;
  ip_address: string;
  user_agent: string | null;
  device: string | null;
  method: string;
  path: string;
  field: string;
  input: string;
  score: number;
  confidence: number;
  user_id: string | null;
  user_email: string | null;
  reviewed: boolean;
  reviewed_at: string | null;
};

const when = (date: string) =>
  new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(date));

function RiskLevel({ value }: { value: number }) {
  const level = value >= 0.95 ? "high" : value >= 0.8 ? "medium" : "low";
  const label = level === "high" ? "High" : level === "medium" ? "Medium" : "Low";
  return (
    <span className={`sqli-confidence ${level}`}>
      <span className="sqli-meter" aria-hidden="true">
        <i style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
      {label}
    </span>
  );
}

export function SecurityAlertsPage() {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const toast = useToast();

  const load = () => {
    setError("");
    return api<SecurityAlert[]>("/api/security/alerts")
      .then((data) => {
        setAlerts(Array.isArray(data) ? data : []);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    void load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);

  async function review(alert: SecurityAlert) {
    try {
      await api("/api/security/alerts", { method: "PATCH", body: JSON.stringify({ id: alert.id }) });
      toast("Activity marked as reviewed.");
      void load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const open = alerts.filter((a) => !a.reviewed).length;
  const uniqueIps = new Set(alerts.map((a) => a.ip_address)).size;

  return (
    <>
      <SectionHeading
        kicker="Account Security"
        title="Account security"
        subtitle="Review unusual sign-in and form activity that was automatically blocked to protect student and academic records."
      />
      {error && (
        <div className="alert error retry-row" role="alert">
          <span>{error}</span>
          <button type="button" className="button" onClick={() => { setLoading(true); void load(); }}>
            Try again
          </button>
        </div>
      )}

      <StatStrip
        label="Account security summary"
        items={[
          { label: "Blocked attempts", value: alerts.length, icon: ShieldAlert },
          {
            label: "Pending review",
            value: open,
            detail: open ? "Waiting for administrator review" : "All items reviewed",
            icon: ShieldCheck,
          },
          { label: "Unique IP addresses", value: uniqueIps, icon: Globe },
          {
            label: "Protection status",
            value: "Active",
            detail: "Automatic form and sign-in screening",
            icon: ShieldCheck,
          },
        ]}
      />

      <section className="card">
        <header>
          <h2>Blocked activity log</h2>
        </header>
        {loading ? (
          <Loading label="Loading activity log..." />
        ) : (
          <RecordTable
            label="Search IP, device, account, or text"
            heads={["Time", "Risk level", "Submitted text", "IP address", "Device", "Account", "Source", "Status"]}
            empty="No blocked activity has been recorded."
            rows={alerts.map((a) => ({
              key: a.id,
              status: a.reviewed ? "Reviewed" : "Pending",
              search: [a.ip_address, a.device, a.user_email, a.input, a.path, a.field].join(" "),
              cells: [
                when(a.created_at),
                <RiskLevel value={a.confidence} />,
                <span className="sqli-input" title={a.input}>
                  {a.input}
                </span>,
                <span className="sqli-ip">{a.ip_address}</span>,
                <span title={a.user_agent ?? ""}>{a.device ?? "Unknown device"}</span>,
                a.user_email ?? <span className="sqli-muted">Not signed in</span>,
                <span className="sqli-muted">
                  {a.path.includes("security/check") ? "Sign-in form" : a.path.replace(/^\/api\//, "")}
                  <br />
                  Field: {a.field}
                </span>,
                a.reviewed ? (
                  <span className="badge reviewed">Reviewed</span>
                ) : (
                  <button type="button" className="button" onClick={() => void review(a)}>
                    Mark reviewed
                  </button>
                ),
              ],
            }))}
          />
        )}
      </section>
    </>
  );
}

// Header indicator for admins: shows unreviewed security notices.
export function SecurityAlertBell() {
  const [open, setOpen] = useState<number>();
  const lastSeen = useRef<number | null>(null);
  const toast = useToast();
  const notify = useRef(toast);
  notify.current = toast;
  const location = useLocation();

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () =>
      api<SecurityAlert[]>("/api/security/alerts", { signal: controller.signal })
        .then((alerts) => {
          if (controller.signal.aborted) return;
          const list = Array.isArray(alerts) ? alerts : [];
          setOpen(list.filter((a) => !a.reviewed).length);
          const newest = list[0];
          if (newest && lastSeen.current !== null && newest.id > lastSeen.current) {
            notify.current(
              `Unusual input was blocked from ${newest.ip_address} (${newest.device ?? "unknown device"}). Review it in Account security.`
            );
          }
          lastSeen.current = newest?.id ?? 0;
        })
        .catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [location.key]);

  return (
    <NavLink
      className={`seis-requests sqli-bell${open ? " has-alerts" : ""}`}
      to="/security"
      title="Account security"
      aria-label={open === undefined ? "Account security" : `Account security, ${open} pending review`}
    >
      <ShieldAlert aria-hidden="true" />
      {open ? <span className="count">{open}</span> : null}
    </NavLink>
  );
}
