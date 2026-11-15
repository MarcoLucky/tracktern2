import type { ReactNode } from "react";
import { ProtectedLayout } from "@/components/shared/protected-layout";

export default function InstructorLayout({ children }: { children: ReactNode }) {
  return <ProtectedLayout role="Instructor">{children}</ProtectedLayout>;
}
