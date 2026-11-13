"use client";

import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

const fieldClass = "block w-full rounded border border-slate-400 bg-white px-3 py-2 text-slate-950 disabled:bg-slate-100";
const buttonClass = "rounded bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-60";

type FieldProps = { label: string; hint?: string; error?: string };

function Field({ id, label, hint, error, children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block font-medium" htmlFor={id}>{label}</label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-sm text-slate-700">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm text-red-800">{error}</p>}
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
    <Field id={fieldId} label={label} hint={hint} error={error}>
      <input {...props} id={fieldId} className={props.className ?? fieldClass} aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])} />
    </Field>
  );
}

export function PasswordInput(props: FieldProps & Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  return <Input {...props} type="password" />;
}

export function Select({ label, hint, error, id, children, ...props }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <Field id={fieldId} label={label} hint={hint} error={error}>
      <select {...props} id={fieldId} className={props.className ?? fieldClass} aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])}>{children}</select>
    </Field>
  );
}

export function Checkbox({ label, hint, error, id, ...props }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <div className="space-y-1">
      <label className="flex items-start gap-2" htmlFor={fieldId}>
        <input {...props} id={fieldId} type="checkbox" className="mt-1" aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fieldId, hint, error, props["aria-describedby"])} />
        {label}
      </label>
      {hint && <p id={`${fieldId}-hint`} className="text-sm text-slate-700">{hint}</p>}
      {error && <p id={`${fieldId}-error`} className="text-sm text-red-800">{error}</p>}
    </div>
  );
}

export function Button({ loading = false, children, disabled, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
    className={props.className ?? buttonClass}>{loading ? "Please wait…" : children}</button>;
}

export function Alert({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div role={error ? "alert" : "status"} className="rounded border border-slate-400 bg-white p-4">{children}</div>;
}

export function FormSummary({ message, requestId }: { message: string; requestId?: string | null }) {
  return <Alert error><p>{message}</p>{requestId && <p className="mt-1 text-sm">Reference: {requestId}</p>}</Alert>;
}

export function Toast({ message, error = false }: { message: string; error?: boolean }) {
  return <div role={error ? "alert" : "status"} className="fixed bottom-4 right-4 z-20 max-w-sm rounded bg-slate-900 p-4 text-white">{message}</div>;
}

export function LoadingIndicator({ message = "Loading, please wait." }: { message?: string }) {
  return <p role="status" className="text-slate-700">{message}</p>;
}

export function ConfirmationView({ title, message, action }: { title: string; message: string; action: ReactNode }) {
  return <section role="status" className="space-y-3"><h2 className="text-xl font-semibold">{title}</h2><p>{message}</p>{action}</section>;
}

export function Dialog({ open, title, children, onClose }: {
  open: boolean; title: string; children: ReactNode; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="m-auto max-w-lg rounded border border-slate-300 bg-white p-6 text-slate-950 backdrop:bg-black/50">
      <h2 id={titleId} className="mb-4 text-xl font-semibold">{title}</h2>
      {children}
      <div className="mt-4"><Button onClick={onClose}>Close</Button></div>
    </dialog>
  );
}
