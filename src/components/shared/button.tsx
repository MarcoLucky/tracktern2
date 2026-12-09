"use client";

import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";

const buttonVariants = {
  primary: "border border-transparent bg-blue-600 text-white hover:bg-blue-700",
  success: "border border-transparent bg-green-600 text-white hover:bg-green-700",
  neutral: "border border-transparent bg-slate-600 text-white hover:bg-slate-700",
  secondary: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50",
  danger: "border border-transparent bg-red-600 text-white hover:bg-red-700",
  ghost: "border border-transparent bg-transparent text-slate-800 hover:bg-slate-100",
};

const buttonBaseClass = "inline-flex min-h-10 max-w-full items-center justify-center whitespace-normal rounded-lg px-4 py-2 text-center text-sm font-semibold shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

export function BackIcon() {
  return (
    <svg aria-hidden="true" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
      <path d="M19 12H5m7 7-7-7 7-7" />
    </svg>
  );
}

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
      className={`${buttonBaseClass} disabled:cursor-not-allowed disabled:opacity-60 ${buttonVariants[variant]} ${props.className ?? ""}`}>
      {loading ? "Please wait…" : children}
    </button>
  );
}

export function ButtonLink({
  className,
  variant = "primary",
  ...props
}: Omit<ComponentProps<typeof Link>, "className"> & { className?: string; variant?: keyof typeof buttonVariants }) {
  return <Link {...props} className={`${buttonBaseClass} ${buttonVariants[variant]} ${className ?? ""}`} />;
}
