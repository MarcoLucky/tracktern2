import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnnouncementCard, type AnnouncementDto } from "../src/components/shared/announcements";

describe("announcement card", () => {
  it("renders announcement content as escaped text", () => {
    const untrusted = "<img src=x onerror=alert(1)>";
    const announcement: AnnouncementDto = {
      id: "announcement-1",
      classroomId: "classroom-1",
      title: untrusted,
      body: untrusted,
      status: "ACTIVE",
      publishedAt: "2026-11-19T00:00:00.000Z",
      archivedAt: null,
      createdAt: "2026-11-19T00:00:00.000Z",
      updatedAt: "2026-11-19T00:00:00.000Z",
      author: { firstName: "Test", lastName: "Instructor" },
    };
    const markup = renderToStaticMarkup(<AnnouncementCard announcement={announcement} />);
    expect(markup).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(markup).not.toContain("<img");
  });
});
