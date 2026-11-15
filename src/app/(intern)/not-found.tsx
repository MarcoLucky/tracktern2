import { PageState } from "@/components/shared/page-state";
import { ProtectedLayout } from "@/components/shared/protected-layout";

export default function InternNotFound() {
  return <ProtectedLayout role="Intern"><PageState kind="notFound" /></ProtectedLayout>;
}
