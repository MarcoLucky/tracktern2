import { notFound } from "next/navigation";
import { ClassroomDocumentFormats } from "@/components/instructor/ClassroomDocumentFormats";
import { DOCUMENT_FORMAT_TYPES } from "@/shared/document-formats";

export default async function ClassroomDocumentFormatPage({
  params,
}: {
  params: Promise<{ classroomId: string; type: string }>;
}) {
  const { classroomId, type: routeType } = await params;
  const type = DOCUMENT_FORMAT_TYPES.find((item) => item === routeType);
  if (!type) notFound();

  return <ClassroomDocumentFormats classroomId={classroomId} disabled={false} editorType={type} />;
}
