import Link from "next/link";
import type { ReactNode } from "react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { BrandLogo } from "@/components/shared/BrandLogo";

export function ProtectedLayout({
  role,
  children,
  authenticated = false,
}: {
  role: "Intern" | "Instructor";
  children: ReactNode;
  authenticated?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link aria-label="Ternify home" href="/">
            <BrandLogo className="h-10 w-36" priority />
          </Link>
          <div className="flex items-center gap-4">
            <p className="text-sm text-slate-600">{role} portal</p>
            {authenticated && <LogoutButton />}
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 outline-none sm:px-6 lg:px-8">
        {authenticated && <SessionKeepAlive />}
        {children}
      </main>
    </div>
  );
}
