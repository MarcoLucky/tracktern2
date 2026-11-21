"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { BrandLogo } from "@/components/shared/BrandLogo";

type PortalIconName = "dashboard" | "classroom" | "clock" | "report" | "requirements" | "progress" | "settings";

const icons: Record<PortalIconName, ReactNode> = {
  dashboard: <><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></>,
  classroom: <><path d="m2 9 10-5 10 5-10 5-10-5Z" /><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5M22 9v6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  report: <><path d="M5 3h14v18H5zM8 7h8M8 11h5" /><path d="m8 16 2 2 5-5" /></>,
  requirements: <><path d="M9 5h11M9 12h11M9 19h11" /><path d="m3 5 1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2" /></>,
  progress: <><path d="M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7" /><path d="M2 21h20" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.1.9-1.5 2.6-1.4-.5a8 8 0 0 1-1.7 1l-.2 1.5h-3l-.2-1.5a8 8 0 0 1-1.7-1l-1.4.5-1.5-2.6 1.1-.9a7 7 0 0 1 0-2l-1.1-.9 1.5-2.6 1.4.5a8 8 0 0 1 1.7-1l.2-1.5h3l.2 1.5a8 8 0 0 1 1.7 1l1.4-.5 1.5 2.6-1.1.9a7 7 0 0 1 0 2Z" transform="translate(-1 -1)" /></>,
};

const navigation = {
  Intern: [
    { title: "Overview", items: [{ label: "Dashboard", href: "/intern", icon: "dashboard" }] },
    {
      title: "OJT Work",
      items: [
        { label: "My Class", href: "/intern/my-class", icon: "classroom" },
        { label: "Daily Time Record", href: "/intern/dtr", icon: "clock" },
        { label: "Accomplishment Reports", href: "/intern/accomplishment-reports", icon: "report" },
        { label: "Requirements", href: "/intern/requirements", icon: "requirements" },
      ],
    },
    {
      title: "Records",
      items: [
        { label: "Progress", href: "/intern/progress", icon: "progress" },
        { label: "Settings", href: "/intern/settings", icon: "settings" },
      ],
    },
  ],
  Instructor: [
    { title: "Overview", items: [{ label: "Dashboard", href: "/instructor", icon: "dashboard" }] },
    { title: "OJT Work", items: [{ label: "Classrooms", href: "/instructor/classrooms", icon: "classroom" }] },
    { title: "Records", items: [{ label: "Settings", href: "/instructor/settings", icon: "settings" }] },
  ],
} as const;

function PortalIcon({ name }: { name: PortalIconName }) {
  return (
    <svg aria-hidden="true" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      {icons[name]}
    </svg>
  );
}

export function PortalSidebar({ role }: { role: "Intern" | "Instructor" }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  return (
    <>
      <button
        aria-controls={menuId}
        aria-expanded={menuOpen}
        aria-label={`${menuOpen ? "Close" : "Open"} ${role.toLowerCase()} navigation`}
        className="fixed left-4 top-3 z-[60] inline-flex size-10 items-center justify-center rounded-lg bg-[#1f1f1f] text-white shadow-sm hover:bg-[#333333] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white xl:hidden"
        onClick={() => setMenuOpen((open) => !open)}
        type="button"
      >
        <svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="2" viewBox="0 0 24 24">
          {menuOpen ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
        </svg>
      </button>
      {menuOpen && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-slate-950/45 xl:hidden"
          onClick={() => setMenuOpen(false)}
          type="button"
        />
      )}
      <aside
        aria-label={`${role} sidebar`}
        className={`${menuOpen ? "visible translate-x-0" : "invisible -translate-x-full"} fixed inset-y-0 left-0 z-50 flex w-68 max-w-[85vw] flex-col overflow-y-auto bg-[#1f1f1f] text-white shadow-xl transition-transform duration-200 motion-reduce:transition-none xl:visible xl:sticky xl:top-0 xl:h-screen xl:self-start xl:w-64 xl:max-w-none xl:shrink-0 xl:translate-x-0 xl:shadow-none`}
        id={menuId}
      >
        <div className="flex min-h-[4.5rem] items-center justify-center border-b border-white/10 px-4">
          <Link aria-label="TernSkool home" className="shrink-0" href="/">
            <BrandLogo className="h-9 w-36" priority />
          </Link>
        </div>
        <div className="flex flex-1 flex-col px-4 py-5">
          <nav aria-label={`${role} portal`} className="space-y-5">
            {navigation[role].map((section) => (
              <section key={section.title}>
                <h2 className="mb-2 px-2 text-xs font-bold uppercase tracking-wide text-white/75">{section.title}</h2>
                <ul className="space-y-1">
                  {section.items.map((item) => {
                    const current = item.href === `/${role.toLowerCase()}`
                      ? pathname === item.href
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                    return (
                      <li key={item.href}>
                        <Link
                          aria-current={current ? "page" : undefined}
                          className={`-mx-4 flex min-h-10 items-center gap-3 px-6 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                            current ? "bg-blue-600 text-white" : "text-white hover:bg-white/10"
                          }`}
                          href={item.href}
                          onClick={() => setMenuOpen(false)}
                        >
                          <PortalIcon name={item.icon} />
                          <span>{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </nav>
          <div className="mt-auto border-t border-white/20 pt-4">
            <LogoutButton />
          </div>
        </div>
      </aside>
    </>
  );
}
