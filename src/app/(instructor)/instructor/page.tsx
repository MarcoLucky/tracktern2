import { PageState } from "@/components/shared/page-state";

export default function InstructorHome() {
  return (
    <PageState
      kind="unauthorized"
      title="Instructor sign-in required"
      message="Authentication is not enabled yet. No Instructor data is available in this placeholder."
      href="/"
      action="Return to public home"
    />
  );
}
