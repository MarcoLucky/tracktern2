import { InternRequirementSubmission } from "@/components/intern/InternRequirementSubmission";

export default async function InternRequirementSubmissionPage({
  params,
  searchParams,
}: {
  params: Promise<{ requirementId: string }>;
  searchParams: Promise<{ source?: string }>;
}) {
  const [{ requirementId }, query] = await Promise.all([params, searchParams]);
  return (
    <InternRequirementSubmission
      requirementId={requirementId}
      returnToClassroom={query.source === "classroom"}
    />
  );
}
