import { useLocation } from "react-router-dom";
import { createContext, useContext, useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { BookOpen, ChartNoAxesColumn, ClipboardList, Search, Settings, Users, X } from "lucide-react";

export function Badge({ text }: { text: string }) {
  return <span className={`badge ${text.toLowerCase()}`}>{text}</span>;
}

export function Loading({ label = "Loading records…" }: { label?: string }) {
  return <div className="workspace-loading" role="status">
    <span>{label}</span>
    <div aria-hidden="true"><i/><i/><i/></div>
  </div>;
}

export function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return <div className="table-wrap records-scroll" tabIndex={0} role="region" aria-label={heads.join(", ")}>
    <table><thead><tr>{heads.map(head => <th key={head} scope="col">{head}</th>)}</tr></thead>
      <tbody>{children}</tbody></table>
  </div>;
}

type RecordItem = { key: string | number; cells: ReactNode[]; search: string; status?: string };
const pageSize = 10;

export function RecordTable({ heads, rows, empty, label, initialQuery = "" }: {
  heads: string[]; rows: RecordItem[]; empty: string; label: string; initialQuery?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const statuses = [...new Set(rows.flatMap(row => row.status ? [row.status] : []))].sort();
  const filtered = rows.filter(row => row.search.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!status || row.status === status));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const activePage = Math.min(page, pages);
  const start = (activePage - 1) * pageSize;
  return <>
    {rows.length > 0 && <div className="records-controls">
      <label><Search aria-hidden="true"/><input type="search" aria-label={label} placeholder={label}
        value={query} onChange={event => {setQuery(event.target.value); setPage(1);}}/></label>
      {statuses.length > 1 && <select aria-label="Filter by status" value={status}
        onChange={event => {setStatus(event.target.value); setPage(1);}}>
        <option value="">All statuses</option>{statuses.map(value => <option key={value}>{value}</option>)}
      </select>}
    </div>}
    {filtered.length > 0 ? <Table heads={heads}>
      {filtered.slice(start, start + pageSize).map(row => <tr key={row.key}>
        {row.cells.map((cell, index) => <td key={index}>{cell}</td>)}
      </tr>)}
    </Table> : <p className="capacity-note">{rows.length ? "No matching records." : empty}</p>}
    {filtered.length > pageSize && <div className="records-pagination" aria-label="Pagination">
      <span aria-live="polite">{start + 1}–{Math.min(start + pageSize, filtered.length)} of {filtered.length}</span>
      <button className="button" disabled={activePage === 1} onClick={() => setPage(activePage - 1)}>Previous</button>
      <button className="button" disabled={activePage === pages} onClick={() => setPage(activePage + 1)}>Next</button>
    </div>}
  </>;
}

const ToastContext = createContext<(message: string) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{text: string}>();
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(undefined), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return <ToastContext.Provider value={text => setNotice({text})}>
    {children}
    <div className="workspace-toast" role="status">
      {notice && <div>{notice.text}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice(undefined)}><X size={16}/></button></div>}
    </div>
  </ToastContext.Provider>;
}

export function ValidatedInput({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [error, setError] = useState("");
  const inputId = useId();
  const messageId = inputId + "-error";
  return <div className="validated-field">
    <label htmlFor={inputId}>{label}</label>
    <input {...props} id={inputId} aria-invalid={error ? true : undefined} aria-describedby={error ? messageId : undefined}
      onInvalid={event => setError(event.currentTarget.validationMessage)}
      onInput={event => {if (error) setError(event.currentTarget.validationMessage);}}/>
    {error && <small className="field-error" id={messageId}>{error}</small>}
  </div>;
}

export function SectionHeading({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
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
    security: { name: "System", Icon: Settings },
    my: { name: "Student portal", Icon: BookOpen },
  }[prefix];
  return <header className="section-heading">
    <div>
      {section && <p className="section-label"><section.Icon aria-hidden="true"/>{section.name}</p>}
      <h1>{title}</h1>
      {subtitle && <p className="section-subtitle">{subtitle}</p>}
    </div>
    {action && <div className="section-actions">{action}</div>}
  </header>;
}
