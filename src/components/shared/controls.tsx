import {
  useId,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Button } from "./button";

const fieldClass = "block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600";
type FieldProps = { label: string; hint?: string; error?: string; required?: boolean };

export function FormField({ id, label, hint, error, required, children }: FieldProps & {
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-900" htmlFor={id}>
        {label}{required && <span aria-hidden="true" className="ml-1 text-red-700">*</span>}
      </label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-sm text-slate-600">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

function describedBy(id: string, hint?: string, error?: string, existing?: string) {
  return [existing, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
}

export function Input({ label, hint, error, id, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required}>
      <input {...props} id={fieldId} className={props.className ?? fieldClass} aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])} />
    </FormField>
  );
}

export function PasswordInput(props: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <Input {...props} type="password" autoComplete={props.autoComplete ?? "current-password"} />;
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

export function Select({ label, hint, error, id, children, ...props }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <FormField id={fieldId} label={label} hint={hint} error={error} required={props.required}>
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
  return <div {...props} className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${className ?? ""}`} />;
}

const badgeVariants = {
  neutral: "bg-slate-100 text-slate-800 ring-slate-300",
  info: "bg-blue-50 text-blue-800 ring-blue-200",
  success: "bg-green-50 text-green-800 ring-green-200",
  warning: "bg-amber-50 text-amber-900 ring-amber-200",
  danger: "bg-red-50 text-red-800 ring-red-200",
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
    <div role={error ? "alert" : "status"} className={`fixed bottom-4 right-4 z-20 max-w-sm rounded-lg p-4 shadow-lg ${error ? "bg-red-800 text-white" : "bg-slate-950 text-white"}`}>
      {message}
    </div>
  );
}

export function Table({ children, className, ...props }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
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
    <section role="status" className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      <p className="mt-2 text-sm text-slate-600">{description}</p>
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
    <section role="alert" className="rounded-xl border border-red-200 bg-red-50 p-6">
      <h2 className="text-lg font-semibold text-red-900">{title}</h2>
      <p className="mt-2 text-sm text-red-800">{description}</p>
      {retryHref && <a className="mt-4 inline-block font-semibold text-blue-800 underline underline-offset-2" href={retryHref}>{retryLabel}</a>}
    </section>
  );
}

export { Button } from "./button";

