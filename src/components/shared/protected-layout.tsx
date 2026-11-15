import type { ReactNode } from "react";

export function ProtectedLayout({ role, children }: { role: "Intern" | "Instructor"; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-screen-xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <p className="font-semibold text-slate-950">TrackTern</p>
          <p className="text-sm text-slate-600">{role} portal</p>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-screen-xl flex-1 px-4 py-8 outline-none sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
