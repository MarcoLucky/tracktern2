import Link from "next/link";
import type { ReactNode } from "react";
import { SessionKeepAlive } from "@/components/auth/SessionKeepAlive";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { PortalIdentity } from "@/components/shared/PortalIdentity";
import { PortalSidebar } from "@/components/shared/PortalSidebar";
import { ClassroomNavigationProvider } from "@/components/shared/ClassroomNavigationContext";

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
    <ClassroomNavigationProvider><div className={authenticated ? "flex min-h-screen flex-col bg-slate-50 xl:flex-row" : "flex min-h-screen flex-col bg-slate-50"}>
      <a className="skip-link" href="#main-content">Skip to content</a>
      {authenticated && <PortalSidebar role={role} />}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-slate-200 bg-white">
          <div className={`mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8 ${authenticated ? "pl-14 xl:pl-6" : ""}`}>
            <Link aria-label="TernSkool home" className={authenticated ? "hidden" : undefined} href="/">
              <BrandLogo className="h-8 w-32 xl:h-10 xl:w-36" priority />
            </Link>
            {authenticated ? (
              <PortalIdentity role={role} />
            ) : (
              <p className="ml-auto text-sm text-slate-600">{role} portal</p>
            )}
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="mx-auto flex min-w-0 w-full max-w-7xl flex-1 flex-col px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8">
          {authenticated && <SessionKeepAlive />}
          {children}
        </main>
      </div>
    </div></ClassroomNavigationProvider>
  );
}
