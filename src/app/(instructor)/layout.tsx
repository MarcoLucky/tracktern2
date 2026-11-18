import type { ReactNode } from "react";
import { ProtectedLayout } from "@/components/shared/protected-layout";
import { PageState } from "@/components/shared/page-state";
import { canAccessPortal } from "@/server/auth/portalAccess";

export default async function InstructorLayout({ children }: { children: ReactNode }) {
  if (!await canAccessPortal("INSTRUCTOR")) {
    return (
      <ProtectedLayout role="Instructor">
        <PageState
          kind="unauthorized"
          title="Instructor sign-in required"
          message="Sign in with an active Instructor account to view this portal. No private data is available until access is verified."
          href="/login"
          action="Sign in"
        />
      </ProtectedLayout>
    );
  }
  return <ProtectedLayout role="Instructor" authenticated>{children}</ProtectedLayout>;
}
