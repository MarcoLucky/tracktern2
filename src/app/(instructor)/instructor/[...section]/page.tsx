import { PortalSectionUnavailable } from "@/components/shared/PortalSectionUnavailable";

export default async function InstructorSectionPage({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  return <PortalSectionUnavailable role="Instructor" section={section} />;
}
