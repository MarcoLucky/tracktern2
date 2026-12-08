import {
  useState,
  useId,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Button } from "./button";

const fieldClass = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600";
type FieldProps = { label: string; hint?: string; error?: string; required?: boolean };

export function FormField({ id, label, hint, error, required, children, labelLayout = "top" }: FieldProps & {
  id: string;
  children: ReactNode;
  labelLayout?: "top" | "inline";
}) {
  return (
    <div className={labelLayout === "inline"
      ? "grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5"
      : "space-y-1.5"}>
      <label className={`text-sm font-medium text-slate-900 ${labelLayout === "inline" ? "shrink-0" : "block"}`} htmlFor={id}>
        {label}{required && <span aria-hidden="true" className="ml-1 text-red-700">*</span>}
      </label>
      {children}
      {hint && <p id={`${id}-hint`} className={`text-sm text-slate-600 ${labelLayout === "inline" ? "col-span-2" : ""}`}>{hint}</p>}
      {error && <p id={`${id}-error`} className={`text-sm text-red-700 ${labelLayout === "inline" ? "col-span-2" : ""}`}>{error}</p>}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string, existing?: string) {
  return [existing, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

export function Input({ label, hint, error, id, leadingIcon, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement> & {
  leadingIcon?: ReactNode;
}) {
  const generated = useId();
  const fieldId = id ?? generated;
  const input = (
    <input
      {...props}
      id={fieldId}
      className={props.className ?? `${fieldClass} ${leadingIcon ? "pl-9" : ""}`}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])}
    />
  );
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required}>
      {leadingIcon ? (
        <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
            {leadingIcon}
          </span>
          {input}
        </div>
      ) : input}
    </FormField>
  );
}

export function PasswordInput({
  label,
  hint,
  error,
  id,
  leadingIcon,
  ...props
}: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { leadingIcon?: ReactNode }) {
  const generated = useId();
  const fieldId = id ?? generated;
  const [visible, setVisible] = useState(false);

  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required}>
      <div className="relative">
        {leadingIcon && (
          <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
            {leadingIcon}
          </span>
        )}
        <input
          {...props}
          id={fieldId}
          type={visible ? "text" : "password"}
          autoComplete={props.autoComplete ?? "current-password"}
          className={props.className ?? `${fieldClass} pr-10 ${leadingIcon ? "pl-9" : ""}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])}
        />
        <button
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded text-slate-500 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          onClick={() => setVisible((current) => !current)}
          type="button"
        >
          <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" viewBox="0 0 24 24">
            <path d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z" />
            <circle cx="12" cy="12" r="2.5" />
            {visible && <path d="m4 4 16 16" />}
          </svg>
        </button>
      </div>
    </FormField>
  );
}

export function Textarea({ label, hint, error, id, ...props }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required}>
      <textarea {...props} id={fieldId} className={props.className ?? fieldClass} aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])} />
    </FormField>
  );
}

export function Select({ label, hint, error, id, children, labelLayout, ...props }: FieldProps & SelectHTMLAttributes<HTMLSelectElement> & {
  labelLayout?: "top" | "inline";
}) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required} labelLayout={labelLayout}>
      <select {...props} id={fieldId} className={props.className ?? fieldClass} aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])}>{children}</select>
    </FormField>
  );
}

export function Checkbox({ label, hint, error, id, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <div className="space-y-1.5">
      <label className="flex items-start gap-2 text-sm font-medium text-slate-900" htmlFor={fieldId}>
        <input {...props} id={fieldId} type="checkbox" className={props.className ?? "mt-1 size-4 rounded border-slate-300 text-blue-600 focus-visible:ring-blue-600"}
          aria-invalid={error ? true : undefined} aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])} />
        {label}{props.required && <span aria-hidden="true" className="text-red-700">*</span>}
      </label>
      {hint && <p id={`${fieldId}-hint`} className="text-sm text-slate-600">{hint}</p>}
      {error && <p id={`${fieldId}-error`} className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`ui-card ${className ?? ""}`} />;
}

const badgeVariants = {
  neutral: "bg-slate-700 text-white ring-slate-700",
  info: "bg-blue-700 text-white ring-blue-700",
  success: "bg-green-700 text-white ring-green-700",
  warning: "bg-amber-700 text-white ring-amber-700",
  danger: "bg-red-700 text-white ring-red-700",
};

export function StatusBadge({ children, variant = "neutral" }: { children: ReactNode; variant?: keyof typeof badgeVariants }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${badgeVariants[variant]}`}>{children}</span>;
}

export function Alert({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return (
    <div role={error ? "alert" : "status"} className={`rounded-lg border p-4 ${error ? "border-red-200 bg-red-50 text-red-900" : "border-blue-200 bg-blue-50 text-slate-900"}`}>
      {children}
    </div>
  );
}

export function FormSummary({ message, requestId }: { message: string; requestId?: string | null }) {
  return <Alert error><p>{message}</p>{requestId && <p className="mt-1 text-sm">Reference: {requestId}</p>}</Alert>;
}

export function Toast({ message, error = false }: { message: string; error?: boolean }) {
  return (
    <div role={error ? "alert" : "status"} className={`fixed bottom-4 left-4 right-4 z-20 mx-auto w-auto max-w-sm break-words rounded-lg p-4 shadow-lg sm:left-auto ${error ? "bg-red-800 text-white" : "bg-slate-950 text-white"}`}>
      {message}
    </div>
  );
}

export function Table({ children, className, ...props }: HTMLAttributes<HTMLTableElement>) {
  const label = props["aria-label"];
  return (
    <div
      aria-label={label ? `${label} (scrollable table)` : "Scrollable table"}
      className="max-w-full overflow-x-auto overscroll-x-contain rounded-lg border border-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      role="region"
      tabIndex={0}
    >
      <table {...props} className={`data-table min-w-full divide-y divide-slate-200 text-left text-sm ${className ?? ""}`}>
        {children}
      </table>
    </div>
  );
}

export function Pagination({ page, pageCount, onPageChange }: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}) {
  if (pageCount < 1) return null;
  const currentPage = Math.min(Math.max(1, page), pageCount);
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-slate-600" aria-live="polite">Page {currentPage} of {pageCount}</p>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)} aria-label="Previous page">
          Previous
        </Button>
        <Button type="button" variant="secondary" disabled={currentPage === pageCount} onClick={() => onPageChange(currentPage + 1)} aria-label="Next page">
          Next
        </Button>
      </div>
    </nav>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded bg-slate-200 motion-reduce:animate-none ${className ?? "h-4 w-full"}`} />;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <section role="status" className="ui-card border-dashed bg-slate-50 text-center">
      <h2 className="ui-heading-3 text-slate-950">{title}</h2>
      <p className="ui-card-description mt-2 text-slate-600">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </section>
  );
}

export function ErrorState({ title = "Something went wrong", description = "Please try again.", retryHref, retryLabel = "Try again" }: {
  title?: string;
  description?: string;
  retryHref?: string;
  retryLabel?: string;
}) {
  return (
    <section role="alert" className="ui-card border-red-200 bg-red-50">
      <h2 className="ui-heading-3 text-red-900">{title}</h2>
      <p className="ui-card-description mt-2 text-red-800">{description}</p>
      {retryHref && <a className="mt-4 inline-block font-semibold text-blue-800 underline underline-offset-2" href={retryHref}>{retryLabel}</a>}
    </section>
  );
}

export { Button } from "./button";
export { FileUpload, PrivateFileLink } from "./FileUpload";

