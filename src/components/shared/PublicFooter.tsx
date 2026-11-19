"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function PublicFooter({ children }: { children: ReactNode }) {
  const isHomePage = usePathname() === "/";

  return (
    <footer className={`border-t border-slate-200 bg-slate-50 ${isHomePage ? "" : "hidden lg:block"}`}>
      {children}
    </footer>
  );
}
