import { PortalSectionUnavailable } from "@/components/shared/PortalSectionUnavailable";

export default async function InternSectionPage({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  return <PortalSectionUnavailable role="Intern" section={section} />;
}
