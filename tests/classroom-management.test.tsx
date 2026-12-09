// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ClassroomManagement } from "../src/components/instructor/ClassroomManagement";

Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
  configurable: true,
  value: function showModal(this: HTMLDialogElement) {
    this.open = true;
  },
});
Object.defineProperty(HTMLDialogElement.prototype, "close", {
  configurable: true,
  value: function close(this: HTMLDialogElement) {
    this.open = false;
  },
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function response(data: unknown, meta?: unknown): Response {
  return Response.json({ success: true, data, requestId: "test-request", ...(meta ? { meta } : {}) });
}

it("opens intern profile information with the authorized Locations and Unenroll actions", async () => {
  const classroom = {
    id: "class-a",
    name: "Class A",
    course: "BS Biology",
    targetMinutes: 29160,
    semester: "First Semester",
    academicYear: "2026-2027",
    inviteCode: "CLASSA01",
    status: "ACTIVE",
    archivedAt: null,
    instructorFirstName: "Taylor",
    instructorLastName: "Instructor",
    instructorEmail: "taylor@example.invalid",
    targetHoursLocked: false,
    accessType: "OWNED",
    permission: "OWNER",
  };
  const intern = {
    membershipId: "membership-a",
    status: "ACTIVE",
    joinedAt: "2026-11-20T00:00:00.000Z",
    endedAt: null,
    weekendAttendanceEnabled: true,
    hasOpenWeekendAttendance: false,
    attendanceStatus: null,
    firstName: "Aizza Marie",
    lastName: "Lunas",
    email: "aizza@example.invalid",
    contactNumber: "09171234567",
    profileImageId: null,
    renderedMinutes: 19440,
    targetMinutes: 29160,
    remainingMinutes: 9720,
    progressPercent: 67,
    internCode: "07369",
    course: "BS Biology",
    companyName: "Sample Company",
    companyLocation: "Iloilo City",
  };
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://localhost").pathname;
    if (path === "/api/v1/instructor/classrooms/class-a") return response(classroom);
    if (path === "/api/v1/instructor/classrooms/class-a/document-formats") {
      return response({
        classroomId: "class-a",
        formats: [
          { type: "MONTHLY_DTR", formatId: null, draft: null, published: null },
          { type: "WEEKLY_ACCOMPLISHMENT", formatId: null, draft: null, published: null },
        ],
      });
    }
    if (path === "/api/v1/instructor/classrooms/class-a/interns") {
      return response(
        {
          classroomId: "class-a",
          interns: [intern],
          summary: { totalInterns: 1, weekendAttendanceEnabled: 1, todayTimeIn: 0, onDutyNow: 0 },
        },
        { pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } },
      );
    }
    throw new Error(`Unexpected API request: ${path}`);
  });
  vi.stubGlobal("fetch", fetch);

  render(<ClassroomManagement classroomId="class-a" section="interns" />);
  const settingsLink = await screen.findByRole("link", { name: /Classroom Settings/ });
  expect(await within(settingsLink).findByText("2")).toBeTruthy();
  const informationButton = await screen.findByRole("button", { name: "View information for Aizza Marie Lunas" });
  expect(informationButton.className).toContain("size-12");
  expect(informationButton.querySelector("svg")?.classList.contains("size-7")).toBe(true);
  fireEvent.click(informationButton);

  const dialog = await screen.findByRole("dialog", { name: "Intern profile" });
  expect(within(dialog).getByText("Aizza Marie Lunas", { selector: "header h2" })).toBeTruthy();
  expect(within(dialog).getByText("OJT Progress")).toBeTruthy();
  expect(within(dialog).getByText(/67% Complete/)).toBeTruthy();
  expect(within(dialog).getByText("324 hours")).toBeTruthy();
  expect(within(dialog).getByText("486 hours")).toBeTruthy();
  expect(within(dialog).getByRole("progressbar", { name: "OJT Progress" }).getAttribute("aria-valuenow")).toBe("67");
  for (const value of [
    "07369",
    "aizza@example.invalid",
    "09171234567",
    "BS Biology",
    "Sample Company",
    "Iloilo City",
  ]) {
    expect(within(dialog).getByText(value, { selector: "dd" })).toBeTruthy();
  }
  const closeButton = within(dialog).getByRole("button", { name: "Close" });
  expect(closeButton.parentElement?.className).toContain("border-t");
  expect(within(dialog).getByRole("button", { name: "Locations" }).className).toContain("bg-green-600");
  fireEvent.click(within(dialog).getByRole("button", { name: "Unenroll" }));
  expect(await screen.findByRole("dialog", { name: "Unenroll Intern?" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Unenroll" }).className).toContain("bg-red-600");
});
