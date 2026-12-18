"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { useClassroomNavigation } from "@/components/shared/ClassroomNavigationContext";

type PortalIconName = "dashboard" | "classroom" | "clock" | "report" | "requirements" | "settings";

const icons: Record<PortalIconName, ReactNode> = {
  dashboard: <><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z" /></>,
  classroom: <><path d="m2 9 10-5 10 5-10 5-10-5Z" /><path d="M6 11v5c3.5 2.5 8.5 2.5 12 0v-5M22 9v6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  report: <><path d="M5 3h14v18H5zM8 7h8M8 11h5" /><path d="m8 16 2 2 5-5" /></>,
  requirements: <><path d="M9 5h11M9 12h11M9 19h11" /><path d="m3 5 1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33h-.08a1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.77 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.23 9c.45.45 1.06.7 1.7.7H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
};

const navigation = {
  Intern: [
    { label: "Dashboard", href: "/intern", icon: "dashboard" },
    { label: "My Class", href: "/intern/my-class", icon: "classroom" },
    { label: "Daily Time Record", href: "/intern/dtr", icon: "clock" },
    { label: "Accomplishment Reports", href: "/intern/accomplishment-reports", icon: "report" },
    { label: "Requirements", href: "/intern/requirements", icon: "requirements" },
    { label: "Settings", href: "/intern/settings", icon: "settings" },
  ],
  Instructor: [
    { label: "Dashboard", href: "/instructor", icon: "dashboard" },
    { label: "Classrooms", href: "/instructor/classrooms", icon: "classroom" },
    { label: "Settings", href: "/instructor/settings", icon: "settings" },
  ],
} as const;

function PortalIcon({ name }: { name: PortalIconName }) {
  return (
    <svg aria-hidden="true" className={name === "settings" ? "size-5 shrink-0" : "size-4 shrink-0"} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      {icons[name]}
    </svg>
  );
}

export function PortalSidebar({ role }: { role: "Intern" | "Instructor" }) {
  const pathname = usePathname();
  const { navigation: classroomNavigation } = useClassroomNavigation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname, classroomNavigation?.activeId]);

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
        className="fixed left-4 top-3 z-[60] inline-flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-700 shadow-sm hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 xl:hidden"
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
          className="fixed inset-0 z-40 bg-slate-950/30 xl:hidden"
          onClick={() => setMenuOpen(false)}
          type="button"
        />
      )}
      <aside
        aria-label={`${role} sidebar`}
        className={`${menuOpen ? "visible translate-x-0" : "invisible -translate-x-full"} fixed inset-y-0 left-0 z-50 flex w-68 max-w-[85vw] flex-col overflow-y-auto border-r border-slate-200 bg-slate-50 text-slate-700 shadow-xl transition-transform duration-200 motion-reduce:transition-none xl:visible xl:sticky xl:top-0 xl:h-screen xl:self-start xl:w-60 xl:max-w-none xl:shrink-0 xl:translate-x-0 xl:shadow-none`}
        id={menuId}
      >
        <div className="flex min-h-[4.5rem] items-center border-b border-slate-200 px-4">
          <Link aria-label="TernSkool home" className="inline-flex w-full items-center justify-center" href="/">
            <BrandLogo className="h-10 w-auto" />
          </Link>
        </div>
        <div className="flex flex-1 flex-col px-3 py-4">
          {classroomNavigation && (
            <div className="mb-4 border-b border-slate-200 pb-4">
              <h2 className="mb-3 break-words px-3 text-sm font-semibold text-slate-900">
                {classroomNavigation.title}
              </h2>
              <button className="mb-3 flex min-h-10 w-full items-center gap-2 rounded-md px-3 text-sm font-medium text-blue-800 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-600" onClick={() => { classroomNavigation.onBack(); setMenuOpen(false); }} type="button">
                Back to classrooms
              </button>
              {classroomNavigation.title && (
                <p className="truncate px-3 text-sm font-semibold text-slate-900" title={classroomNavigation.title}>{classroomNavigation.title}</p>
              )}
            </div>
          )}
          <nav aria-label={classroomNavigation ? "Classroom sections" : `${role} portal`}>
            <ul className="space-y-1">
              {classroomNavigation ? classroomNavigation.items.map((item) => {
                const current = classroomNavigation.activeId === item.id;
                return <li key={item.id}><button
                  aria-current={current ? "page" : undefined}
                  className={`flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-3 text-left text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${current ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-blue-50 hover:text-blue-800"}`}
                  onClick={() => { classroomNavigation.onSelect(item.id); setMenuOpen(false); }}
                  type="button"
                ><span>{item.label}</span>{Boolean(item.badge) && <span aria-label={`${item.badge} items need attention`} className={`inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${current ? "bg-white text-red-700" : "bg-red-100 text-red-700"}`}>{item.badge}</span>}</button></li>;
              }) : navigation[role].map((item) => {
                const current = item.href === `/${role.toLowerCase()}`
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href}>
                    <Link
                      aria-current={current ? "page" : undefined}
                      className={`flex min-h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                        current ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-blue-50 hover:text-blue-800"
                      }`}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className={current ? "text-white" : "text-blue-700"}>
                        <PortalIcon name={item.icon} />
                      </span>
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="mt-auto border-t border-slate-200 pt-4">
            <LogoutButton />
          </div>
        </div>
      </aside>
    </>
  );
}
