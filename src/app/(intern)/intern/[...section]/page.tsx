import { PortalSectionUnavailable } from "@/components/shared/PortalSectionUnavailable";
import { notFound } from "next/navigation";

export default async function InternSectionPage({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  if (section[0] === "progress") notFound();
  return <PortalSectionUnavailable role="Intern" section={section} />;
}
