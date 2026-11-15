import { PageState } from "@/components/shared/page-state";
import { ProtectedLayout } from "@/components/shared/protected-layout";

export default function InstructorNotFound() {
  return <ProtectedLayout role="Instructor"><PageState kind="notFound" /></ProtectedLayout>;
}
