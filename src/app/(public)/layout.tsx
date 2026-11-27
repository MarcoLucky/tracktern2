import Link from "next/link";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { PublicFooter } from "@/components/shared/PublicFooter";
import { PublicNavigation } from "@/components/shared/PublicNavigation";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-[84rem] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link aria-label="TernSkool home" href="/">
            <BrandLogo className="h-10 w-36 sm:w-40" priority />
          </Link>
          <PublicNavigation />
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="w-full flex-1 px-4 outline-none sm:px-6 lg:px-8">
        {children}
      </main>
      <PublicFooter>
        <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
          <div>
            <Link aria-label="TernSkool home" className="inline-flex items-center" href="/">
              <BrandLogo className="h-9 w-36" />
            </Link>
            <p className="ui-card-description mt-3 max-w-xs text-slate-600">
              Unified practicum tracking for attendance, reports, and instructor review.
            </p>
            <p className="mt-4 inline-flex items-center gap-2 border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[9px] font-semibold text-slate-700">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-green-600" />
              Local time / Asia-Manila
            </p>
          </div>

          <div>
            <h2 className="ui-heading-3 text-slate-950">Platform</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link className="hover:text-blue-800 hover:underline" href="/#capabilities">Features</Link></li>
              <li><Link className="hover:text-blue-800 hover:underline" href="/#how-it-works">How It Works</Link></li>
              <li><Link className="hover:text-blue-800 hover:underline" href="/#roles">Role Workspaces</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="ui-heading-3 text-slate-950">Portals</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li><Link className="hover:text-blue-800 hover:underline" href="/register">Intern Registration</Link></li>
              <li><Link className="hover:text-blue-800 hover:underline" href="/login?role=intern">Intern Login</Link></li>
              <li><Link className="hover:text-blue-800 hover:underline" href="/login?role=instructor">Instructor Login</Link></li>
              <li><Link className="hover:text-blue-800 hover:underline" href="/qdtr">Public QDTR</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="ui-heading-3 text-slate-950">Trust &amp; privacy</h2>
            <ul className="ui-card-description mt-3 space-y-2 text-slate-600">
              <li>Role-specific workspaces</li>
              <li>Reviewable practicum records</li>
              <li>Privacy-aware account access</li>
            </ul>
          </div>
        </div>
        <div className="border-t border-slate-200">
          <p className="mx-auto max-w-7xl px-4 py-4 font-mono text-[9px] text-slate-500 sm:px-6 lg:px-8">
            © {new Date().getFullYear()} TernSkool · OJT monitoring system
          </p>
        </div>
      </PublicFooter>
    </div>
  );
}
