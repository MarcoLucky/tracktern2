import type { ReactNode } from "react";
import { ProtectedLayout } from "@/components/shared/protected-layout";
import { PageState } from "@/components/shared/page-state";
import { canAccessPortal } from "@/server/auth/portalAccess";

export default async function InternLayout({ children }: { children: ReactNode }) {
  if (!await canAccessPortal("INTERN")) {
    return (
      <ProtectedLayout role="Intern">
        <PageState
          kind="unauthorized"
          title="Intern sign-in required"
          message="Sign in with an active Intern account to view this portal. No private data is available until access is verified."
          href="/login"
          action="Sign in"
        />
      </ProtectedLayout>
    );
  }
  return <ProtectedLayout role="Intern" authenticated>{children}</ProtectedLayout>;
}
