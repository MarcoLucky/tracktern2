import { PageState } from "@/components/shared/page-state";

export default function InternHome() {
  return (
    <PageState
      kind="unauthorized"
      title="Intern sign-in required"
      message="Authentication is not enabled yet. No Intern data is available in this placeholder."
      href="/"
      action="Return to public home"
    />
  );
}
