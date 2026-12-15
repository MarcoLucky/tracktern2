import { AnnouncementFeed } from "@/components/shared/announcements";
import { PageTitle } from "@/components/shared/page-title";

export default function InternHome() {
  return (
    <section>
      <PageTitle title="Dashboard" description="Updates from your current classroom." />
      <AnnouncementFeed heading="Classroom announcements" pageSize={25} showSeeMore />
    </section>
  );
}
