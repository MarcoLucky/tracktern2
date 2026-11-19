import { PageState } from "@/components/shared/page-state";

const labels: Record<string, string> = {
  "accomplishment-reports": "Accomplishment Reports",
  dtr: "Daily Time Record",
  progress: "Progress",
  requirements: "Requirements",
  settings: "Settings",
};

export function PortalSectionUnavailable({ role, section }: { role: "Intern" | "Instructor"; section: string[] }) {
  const name = labels[section.at(-1) ?? ""] ?? "Portal section";
  const home = role === "Intern" ? "/intern" : "/instructor";
  return (
    <PageState
      kind="disabled"
      title={`${name} is not available yet`}
      message={`This ${role.toLowerCase()} portal section will be available when its workflow is implemented.`}
      href={home}
      action="Return to dashboard"
    />
  );
}
