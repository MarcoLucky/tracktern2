import type { ReactNode } from "react";
import { ProtectedLayout } from "@/components/shared/protected-layout";

export default function InternLayout({ children }: { children: ReactNode }) {
  return <ProtectedLayout role="Intern">{children}</ProtectedLayout>;
}
