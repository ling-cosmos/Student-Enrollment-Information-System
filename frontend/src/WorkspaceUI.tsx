import { NavLink, useLocation } from "react-router-dom";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChartNoAxesColumn,
  ClipboardList,
  Search,
  Settings,
  ShieldAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";

export function Badge({ text }: { text: string }) {
  return <span className={`badge ${text.toLowerCase()}`}>{text}</span>;
}

export function Loading({ label = "Loading records..." }: { label?: string }) {
  return (
    <div className="workspace-loading" role="status">
      <span>{label}</span>
      <div aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
    </div>
  );
}

export function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap records-scroll" tabIndex={0} role="region" aria-label={heads.join(", ")}>
      <table>
        <thead>
          <tr>
            {heads.map((head) => (
              <th key={head} scope="col">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

type RecordItem = { key: string | number; cells: ReactNode[]; search: string; status?: string };
const pageSize = 10;

export function RecordTable({
  heads,
  rows,
  empty,
  label,
  initialQuery = "",
}: {
  heads: string[];
  rows: RecordItem[];
  empty: string;
  label: string;
  initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const statuses = [...new Set(rows.flatMap((row) => (row.status ? [row.status] : [])))].sort();
  const filtered = rows.filter(
    (row) =>
      row.search.toLowerCase().includes(query.trim().toLowerCase()) && (!status || row.status === status)
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pages);
  const start = (activePage - 1) * pageSize;

  return (
    <>
      {rows.length > 0 && (
        <div className="records-controls">
          <label>
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label={label}
              placeholder={label}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
            />
          </label>
          {statuses.length > 1 && (
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          )}
        </div>
      )}
      {filtered.length > 0 ? (
        <Table heads={heads}>
          {filtered.slice(start, start + pageSize).map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </Table>
      ) : (
        <p className="capacity-note">{rows.length ? "No matching records." : empty}</p>
      )}
      {filtered.length > pageSize && (
        <div className="records-pagination" aria-label="Pagination">
          <span aria-live="polite">
            {start + 1}-{Math.min(start + pageSize, filtered.length)} of {filtered.length}
          </span>
          <button type="button" className="button" disabled={activePage === 1} onClick={() => setPage(activePage - 1)}>
            Previous
          </button>
          <button type="button" className="button" disabled={activePage === pages} onClick={() => setPage(activePage + 1)}>
            Next
          </button>
        </div>
      )}
    </>
  );
}

const ToastContext = createContext<(message: string) => void>(() => {});
// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <ToastContext.Provider value={(text) => setNotice({ text })}>
      {children}
      <div className="workspace-toast" role="status" aria-live="polite">
        {notice && (
          <div>
            {notice.text}
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(undefined)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function ValidatedInput({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [error, setError] = useState("");
  const inputId = useId();
  const messageId = inputId + "-error";
  return (
    <div className="validated-field">
      <label htmlFor={inputId}>{label}</label>
      <input
        {...props}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? messageId : undefined}
        onInvalid={(event) => setError(event.currentTarget.validationMessage)}
        onInput={(event) => {
          if (error) setError(event.currentTarget.validationMessage);
        }}
      />
      {error && (
        <small className="field-error" id={messageId}>
          {error}
        </small>
      )}
    </div>
  );
}

export type StatItem = {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: LucideIcon;
};

export function StatStrip({ items, label }: { items: StatItem[]; label?: string }) {
  return (
    <dl className="stat-strip" data-count={items.length} aria-label={label}>
      {items.map(({ label: itemLabel, value, detail, icon: Icon }) => (
        <div className="stat-strip-cell" key={itemLabel}>
          <dt>
            {Icon && <Icon aria-hidden="true" />}
            {itemLabel}
          </dt>
          <dd>{value}</dd>
          {detail && <small>{detail}</small>}
        </div>
      ))}
    </dl>
  );
}

export type ActionTileItem = {
  title: string;
  description: string;
  detail?: string;
  detailMono?: boolean;
  to?: string;
  icon: LucideIcon;
};

export function ActionGrid({ items, label }: { items: ActionTileItem[]; label: string }) {
  return (
    <nav className="action-grid" aria-label={label}>
      {items.map(({ title, description, detail, detailMono, to, icon: Icon }) =>
        to ? (
          <NavLink className="action-tile" to={to} key={title + to}>
            <span className="action-tile-icon" aria-hidden="true">
              <Icon />
            </span>
            <span className="action-tile-body">
              <strong>{title}</strong>
              <p>{description}</p>
              {detail && <span className={detailMono ? "action-tile-detail mono" : "action-tile-detail"}>{detail}</span>}
            </span>
            <ArrowUpRight className="action-tile-arrow" aria-hidden="true" />
          </NavLink>
        ) : (
          <div className="action-tile is-static" key={title + (detail || "")}>
            <span className="action-tile-icon" aria-hidden="true">
              <Icon />
            </span>
            <span className="action-tile-body">
              <strong>{title}</strong>
              <p>{description}</p>
              {detail && <span className={detailMono ? "action-tile-detail mono" : "action-tile-detail"}>{detail}</span>}
            </span>
          </div>
        )
      )}
    </nav>
  );
}

export function SectionHeading({
  title,
  subtitle,
  action,
  kicker,
  live = false,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  kicker?: string;
  live?: boolean;
}) {
  const { pathname } = useLocation();
  const prefix = pathname.split("/")[1];
  const section = {
    students: { name: "Students", Icon: Users },
    enrollments: { name: "Enrollment", Icon: ClipboardList },
    requests: { name: "Enrollment", Icon: ClipboardList },
    courses: { name: "Courses", Icon: BookOpen },
    reports: { name: "Reports", Icon: ChartNoAxesColumn },
    users: { name: "System", Icon: Settings },
    settings: { name: "System", Icon: Settings },
    security: { name: "Account Security", Icon: ShieldAlert },
    my: { name: "Student Portal", Icon: BookOpen },
  }[prefix];

  const labelText = kicker || section?.name;
  const Icon = section?.Icon;

  return (
    <header className="section-heading">
      <div className="section-heading-copy">
        {labelText && (
          <p className="micro-label">
            {live ? <span className="live-dot" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}
            {labelText}
          </p>
        )}
        <h1>{title}</h1>
        {subtitle && <p className="section-subtitle">{subtitle}</p>}
      </div>
      {action && <div className="section-actions">{action}</div>}
    </header>
  );
}
