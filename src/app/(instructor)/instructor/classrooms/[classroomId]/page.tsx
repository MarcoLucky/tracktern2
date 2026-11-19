import { ClassroomManagement } from "@/components/instructor/ClassroomManagement";

export default async function ClassroomManagementPage({
  params,
  searchParams,
}: {
  params: Promise<{ classroomId: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  const [{ classroomId }, query] = await Promise.all([params, searchParams]);
  return <ClassroomManagement classroomId={classroomId} section={query.section ?? "interns"} />;
}
