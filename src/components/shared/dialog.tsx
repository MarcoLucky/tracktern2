"use client";

import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { Button } from "./button";

type DialogProps = {
  open: boolean;
  title: string;
  hideTitle?: boolean;
  description?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
};

export function Dialog({ open, title, hideTitle = false, description, className, style, children, actions, onClose }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      style={style}
      className={`ui-card m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto text-slate-950 shadow-xl backdrop:bg-slate-950/50 ${className ?? ""}`}>
      <h2 id={titleId} className={hideTitle ? "sr-only" : "ui-heading-2 min-w-0 break-words"}>{title}</h2>
      {description && <p id={descriptionId} className="ui-description mt-2 break-words text-slate-600">{description}</p>}
      {children && <div className="mt-4 min-w-0">{children}</div>}
      {actions !== null && (
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          {actions ?? <Button variant="secondary" onClick={onClose}>Close</Button>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", cancelLabel = "Cancel", destructive = false, confirmVariant = "primary", loading = false, onConfirm, onClose }: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  confirmVariant?: "primary" | "success";
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} title={title} description={description} onClose={onClose}
      actions={
        <>
          <Button variant="secondary" disabled={loading} onClick={onClose}>{cancelLabel}</Button>
          <Button variant={destructive ? "danger" : confirmVariant} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      } />
  );
}
