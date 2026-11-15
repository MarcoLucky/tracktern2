import Image from "next/image";
import Link from "next/link";

const linkClass = "font-mono text-sm font-semibold uppercase tracking-wide text-slate-700 underline-offset-4 hover:text-blue-800 hover:underline";

export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link href="/">
            <Image src="/images/Logo.png" alt="TrackTern home" width={44} height={46} priority />
          </Link>
          <nav aria-label="Public navigation" className="flex flex-wrap gap-x-6 gap-y-2">
            <Link className={linkClass} href="/">Home</Link>
            <Link className={linkClass} href="/qdtr">QDTR</Link>
            <Link className={linkClass} href="/login">Login</Link>
            <Link className={linkClass} href="/register">Register</Link>
          </nav>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="w-full flex-1 px-4 outline-none sm:px-6 lg:px-8">
        {children}
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="w-full px-4 py-6 text-sm text-slate-700 sm:px-6 lg:px-8">
          <p>TrackTern · OJT monitoring system</p>
        </div>
      </footer>
    </div>
  );
}
