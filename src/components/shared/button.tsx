"use client";

import type { ButtonHTMLAttributes } from "react";

const buttonVariants = {
  primary: "border border-transparent bg-blue-600 text-white hover:bg-blue-700",
  secondary: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50",
  danger: "border border-transparent bg-red-600 text-white hover:bg-red-700",
  ghost: "border border-transparent bg-transparent text-slate-800 hover:bg-slate-100",
};

export function Button({
  loading = false,
  children,
  disabled,
  type = "button",
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; variant?: keyof typeof buttonVariants }) {
  return (
    <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={`inline-flex min-h-10 max-w-full items-center justify-center whitespace-normal rounded-lg px-4 py-2 text-center text-sm font-semibold shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-60 ${buttonVariants[variant]} ${props.className ?? ""}`}>
      {loading ? "Please wait…" : children}
    </button>
  );
}
