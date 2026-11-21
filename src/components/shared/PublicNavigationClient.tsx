"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const baseClass = "min-h-10 text-sm font-semibold underline-offset-4 hover:text-blue-800 hover:underline";

export function PublicNavigationClient({ dashboardHref }: { dashboardHref: string | null }) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const links = [
    { label: "Home", href: "/" },
    { label: "QDTR", href: "/qdtr" },
    { label: dashboardHref ? "Dashboard" : "Login", href: dashboardHref ?? "/login" },
    { label: "Start free", href: "/register" },
  ];

  useEffect(() => {
    if (!mobileMenuOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  function renderLinks(mobile = false) {
    return links.map(({ label, href }) => {
      const isActive = href === "/"
        ? pathname === href
        : pathname === href || pathname.startsWith(`${href}/`);

      const className = label === "Start free"
        ? `flex min-h-10 items-center justify-center rounded-full bg-black px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 hover:text-white ${mobile ? "w-full" : ""}`
        : `${mobile ? "flex items-center rounded-md px-3 py-2.5" : "flex items-center"} ${baseClass} ${isActive ? "text-blue-800 underline decoration-2" : "text-slate-700"}`;

      return (
        <Link
          key={label}
          aria-current={isActive ? "page" : undefined}
          className={className}
          href={href}
          onClick={mobile ? () => setMobileMenuOpen(false) : undefined}
        >
          {label}
        </Link>
      );
    });
  }

  return (
    <div className="relative flex items-center">
      <nav aria-label="Public navigation" className="hidden flex-wrap items-center gap-x-6 gap-y-2 lg:flex">
        {renderLinks()}
      </nav>
      <button
        aria-controls="public-mobile-navigation"
        aria-expanded={mobileMenuOpen}
        aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
        className="inline-flex size-10 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600 lg:hidden"
        onClick={() => setMobileMenuOpen((open) => !open)}
        type="button"
      >
        {mobileMenuOpen ? (
          <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 20 20">
            <path d="m5 5 10 10M15 5 5 15" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          </svg>
        ) : (
          <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 20 20">
            <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
          </svg>
        )}
      </button>
      <nav
        aria-label="Public navigation"
        className={`${mobileMenuOpen ? "block" : "hidden"} absolute right-0 top-full z-50 mt-2 w-52 rounded-lg border border-slate-200 bg-white p-2 shadow-lg lg:hidden`}
        id="public-mobile-navigation"
      >
        {renderLinks(true)}
      </nav>
    </div>
  );
}
