"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

export function PublicFooter({ children }: { children: ReactNode }) {
  const isHomePage = usePathname() === "/";

  if (!isHomePage) return null;
  return <footer className="border-t border-slate-200 bg-slate-50">{children}</footer>;
}
