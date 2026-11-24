import { ClassroomRequirementSubmissions } from "@/components/instructor/ClassroomRequirementSubmissions";

export default async function ClassroomRequirementSubmissionsPage({
  params,
}: {
  params: Promise<{ classroomId: string; requirementId: string }>;
}) {
  const { classroomId, requirementId } = await params;
  return <ClassroomRequirementSubmissions classroomId={classroomId} requirementId={requirementId} />;
}
