// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClassroomAccomplishments } from "../src/components/instructor/ClassroomAccomplishments";
import { ClassroomRequirements } from "../src/components/instructor/ClassroomRequirements";
import { ClassroomRequirementSubmissions } from "../src/components/instructor/ClassroomRequirementSubmissions";
import { InternAccomplishments } from "../src/components/intern/InternAccomplishments";
import { InternDtr } from "../src/components/intern/InternDtr";
import { InternMyClass } from "../src/components/intern/InternMyClass";
import { InternRequirementSubmission } from "../src/components/intern/InternRequirementSubmission";
import { InternRequirements } from "../src/components/intern/InternRequirements";
import { ClassroomAttendance } from "../src/components/instructor/ClassroomAttendance";
import { InstructorClassrooms } from "../src/components/instructor/InstructorClassrooms";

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

describe("classroom requirement and accomplishment views", () => {
  it("shows pending assigned classroom invitations dimmed and accepts them", async () => {
    const pending = {
      id: "assigned-classroom", name: "Field Study", course: "BS Biology", targetMinutes: 6000,
      semester: "First Semester", academicYear: "2026-2027", inviteCode: null, status: "ACTIVE",
      accessType: "ASSIGNED", permission: "EDIT", invitationStatus: "PENDING", assignmentId: "assignment-a",
    };
    const accepted = { ...pending, invitationStatus: "ACCEPTED" };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response([pending]))
      .mockResolvedValueOnce(response({ status: "ACCEPTED" }))
      .mockResolvedValueOnce(response([accepted]));
    vi.stubGlobal("fetch", fetch);
    render(<InstructorClassrooms />);

    const classroomHeading = await screen.findByRole("heading", { name: "Field Study" });
    expect(classroomHeading.closest("li")?.querySelector(".opacity-60")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(await screen.findByRole("link", { name: "Manage classroom" })).toBeTruthy();
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({ method: "POST" });
  });

  it("removes a pending classroom invitation after reject", async () => {
    const pending = {
      id: "assigned-classroom", name: "Field Study", course: "BS Biology", targetMinutes: 6000,
      semester: "First Semester", academicYear: "2026-2027", inviteCode: null, status: "ACTIVE",
      accessType: "ASSIGNED", permission: "VIEW_ONLY", invitationStatus: "PENDING", assignmentId: "assignment-a",
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response([pending]))
      .mockResolvedValueOnce(response({ status: "REJECTED" }))
      .mockResolvedValueOnce(response([]));
    vi.stubGlobal("fetch", fetch);
    render(<InstructorClassrooms />);

    await screen.findByRole("heading", { name: "Field Study" });
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(await screen.findByRole("heading", { name: "No classrooms yet" })).toBeTruthy();
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({ method: "POST" });
  });

  it("sorts Intern requirements by due date and can sort by newest posted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({
      requirements: [
        {
          id: "older-requirement",
          title: "Older requirement",
          instructions: "Older instructions.",
          deadlineAt: "2026-11-24T10:00:00.000Z",
          status: "OPEN",
          createdAt: "2026-11-22T00:00:00.000Z",
          latestSubmission: null,
        },
        {
          id: "newer-requirement",
          title: "Newer requirement",
          instructions: "Newer instructions.",
          deadlineAt: "2026-11-26T10:00:00.000Z",
          status: "OPEN",
          createdAt: "2026-11-23T00:00:00.000Z",
          latestSubmission: null,
        },
      ],
    })));
    render(<InternRequirements />);

    const titles = await screen.findAllByRole("heading", { level: 2 });
    expect(titles.map((title) => title.textContent)).toEqual(["Older requirement", "Newer requirement"]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "recently-posted" } });
    expect(screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent))
      .toEqual(["Newer requirement", "Older requirement"]);
  });

  it("searches requirements and filters by submission status with counts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response({
      requirements: [
        {
          id: "todo-requirement",
          title: "Research notes",
          instructions: "Gather archival citations.",
          deadlineAt: "2026-11-24T10:00:00.000Z",
          status: "OPEN",
          createdAt: "2026-11-22T00:00:00.000Z",
          latestSubmission: null,
        },
        {
          id: "submitted-requirement",
          title: "Monthly report",
          instructions: "Record field sampling.",
          deadlineAt: "2026-11-25T10:00:00.000Z",
          status: "OPEN",
          createdAt: "2026-11-23T00:00:00.000Z",
          latestSubmission: { status: "SUBMITTED" },
        },
        {
          id: "accepted-requirement",
          title: "Safety checklist",
          instructions: "Review signed forms.",
          deadlineAt: "2026-11-26T10:00:00.000Z",
          status: "OPEN",
          createdAt: "2026-11-24T00:00:00.000Z",
          latestSubmission: { status: "ACCEPTED" },
        },
      ],
    })));
    render(<InternRequirements />);

    const filters = await screen.findByRole("group", { name: "Filter requirements" });
    expect(within(filters).getByRole("button", { name: "All 3" })).toBeTruthy();
    expect(within(filters).getByRole("button", { name: "To do 1" })).toBeTruthy();
    expect(within(filters).getByRole("button", { name: "Submitted 1" })).toBeTruthy();
    expect(within(filters).getByRole("button", { name: "Accepted 1" })).toBeTruthy();

    fireEvent.click(within(filters).getByRole("button", { name: "Submitted 1" }));
    expect(screen.getByRole("heading", { name: "Monthly report" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Research notes" })).toBeNull();

    fireEvent.click(within(filters).getByRole("button", { name: "All 3" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search requirements" }), {
      target: { value: "citations" },
    });
    expect(screen.getByRole("heading", { name: "Research notes" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Monthly report" })).toBeNull();
  });

  it("shows posted dates without status badges and links Intern requirement actions to a page", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        classroomId: "class-a",
        requirements: [{
          id: "requirement-a",
          classroomId: "class-a",
          title: "Weekly evidence",
          instructions: "Upload the completed PDF.",
          deadlineAt: "2026-11-25T10:00:00.000Z",
          template: {
            id: "template-file",
            originalName: "worksheet.pdf",
            mimeType: "application/pdf",
            sizeBytes: 128,
            category: "REQUIREMENT_TEMPLATE",
            createdAt: "2026-11-23T00:00:00.000Z",
          },
          status: "OPEN",
          createdAt: "2026-11-23T00:00:00.000Z",
          updatedAt: "2026-11-23T00:00:00.000Z",
          latestSubmission: {
            id: "submission-a",
            status: "NEEDS_REVISION",
            submittedAt: "2026-11-22T00:00:00.000Z",
            comment: "Please see the attached file.",
            feedback: "Add the missing date.",
            reviewedAt: "2026-11-22T03:00:00.000Z",
            versionNo: 1,
            files: [{
              id: "submitted-file",
              originalName: "submission.pdf",
              mimeType: "application/pdf",
              sizeBytes: 512,
              category: "REQUIREMENT_SUBMISSION",
              createdAt: "2026-11-22T00:00:00.000Z",
            }],
          },
        }],
      }))
      .mockResolvedValueOnce(response({
        id: "requirement-a",
        classroomId: "class-a",
        title: "Weekly evidence",
        instructions: "Upload the completed PDF.",
        deadlineAt: "2026-11-25T10:00:00.000Z",
        template: {
          id: "template-file",
          originalName: "worksheet.pdf",
          mimeType: "application/pdf",
          sizeBytes: 128,
          category: "REQUIREMENT_TEMPLATE",
          createdAt: "2026-11-23T00:00:00.000Z",
        },
        status: "OPEN",
        createdAt: "2026-11-23T00:00:00.000Z",
        updatedAt: "2026-11-23T00:00:00.000Z",
        submissions: [{
          id: "submission-a",
          requirementId: "requirement-a",
          membershipId: "membership-a",
          status: "NEEDS_REVISION",
          submittedAt: "2026-11-22T00:00:00.000Z",
          comment: "Please see the attached file.",
          feedback: "Add the missing date.",
          reviewedAt: "2026-11-22T03:00:00.000Z",
          versionNo: 1,
          files: [{
            id: "submitted-file",
            originalName: "submission.pdf",
            mimeType: "application/pdf",
            sizeBytes: 512,
            category: "REQUIREMENT_SUBMISSION",
            createdAt: "2026-11-22T00:00:00.000Z",
          }],
        }],
      }));
    vi.stubGlobal("fetch", fetch);
    render(<InternRequirements />);

    const requirementTitle = await screen.findByText("Weekly evidence");
    expect(requirementTitle.className).toContain("text-xl");
    expect(requirementTitle.className).toContain("truncate");
    const requirementStatuses = screen.getAllByText("Revision needed");
    const desktopStatus = requirementStatuses.find((status) => status.parentElement?.className.includes("xl:inline-flex"));
    const mobileStatus = requirementStatuses.find((status) => status.parentElement?.className.includes("xl:hidden"));
    expect(requirementTitle.parentElement?.contains(desktopStatus ?? null)).toBe(true);
    expect(mobileStatus?.parentElement?.className).toContain("xl:hidden");
    expect(screen.getByRole("link", { name: "Submit" }).parentElement?.contains(mobileStatus ?? null)).toBe(true);
    const dueDate = screen.getByText("Due: Nov 25, 2026, 6:00 PM");
    const postedDate = screen.getByText("Posted: Nov 23, 2026");
    expect(dueDate.className).toContain("font-semibold");
    expect(dueDate.parentElement).toBe(postedDate.parentElement);
    expect(dueDate.nextElementSibling).toBe(postedDate);
    expect(screen.getAllByText("Upload the completed PDF.")[0].className).toContain("line-clamp-4");
    expect(screen.queryByText(/^Open$/)).toBeNull();
    expect(screen.queryByText("Add the missing date.")).toBeNull();
    const submitLink = screen.getByRole("link", { name: "Submit" });
    expect(submitLink.getAttribute("href")).toBe("/intern/requirements/requirement-a");
    expect(screen.getByRole("link", { name: "Download template" }).getAttribute("href"))
      .toBe("/api/v1/files/template-file/download");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the submission form and preview on the dedicated Intern page", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      instructions: "Upload the completed PDF.",
      deadlineAt: "2026-11-25T10:00:00.000Z",
      template: {
        id: "template-file",
        originalName: "worksheet.pdf",
        mimeType: "application/pdf",
        sizeBytes: 128,
        category: "REQUIREMENT_TEMPLATE",
        createdAt: "2026-11-23T00:00:00.000Z",
      },
      status: "OPEN",
      createdAt: "2026-11-23T00:00:00.000Z",
      updatedAt: "2026-11-23T00:00:00.000Z",
      submissions: [{
        id: "submission-a",
        requirementId: "requirement-a",
        membershipId: "membership-a",
        status: "NEEDS_REVISION",
        submittedAt: "2026-11-22T00:00:00.000Z",
        comment: "Please see the attached file.",
        feedback: "Add the missing date.",
        reviewedAt: "2026-11-22T03:00:00.000Z",
        versionNo: 1,
        files: [{
          id: "submitted-file",
          originalName: "submission.pdf",
          mimeType: "application/pdf",
          sizeBytes: 512,
          category: "REQUIREMENT_SUBMISSION",
          createdAt: "2026-11-22T00:00:00.000Z",
        }],
      }],
    }));
    vi.stubGlobal("fetch", fetch);
    render(<InternRequirementSubmission requirementId="requirement-a" />);

    const submissionTitle = await screen.findByRole("heading", { level: 1, name: "My submission" });
    expect(submissionTitle.parentElement?.parentElement?.contains(screen.getByText("Revision needed"))).toBe(true);
    expect(screen.queryByRole("heading", { level: 2, name: "My submission" })).toBeNull();
    expect(screen.getByText(/^Submitted\s+Nov/)).toBeTruthy();
    expect(screen.getByText("Your comment")).toBeTruthy();
    expect(screen.getByText("Submitted File")).toBeTruthy();
    expect(screen.getAllByText(/^(Template|Submitted File)$/).map((label) => label.textContent))
      .toEqual(["Template", "Submitted File"]);
    expect(screen.queryByText("Reviewed")).toBeNull();
    expect(screen.queryByText("Accepted")).toBeNull();
    expect(screen.getByRole("link", { name: "Download" }).getAttribute("href"))
      .toBe("/api/v1/files/submitted-file/download");
    expect(screen.getByText("Instructor feedback")).toBeTruthy();
    expect(screen.getByLabelText("Comment")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open template" }).getAttribute("href"))
      .toBe("/api/v1/files/template-file/download?inline=1");
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const filePreview = await screen.findByRole("dialog", { name: "File preview" });
    expect(within(filePreview).getByTitle("Document preview").getAttribute("src"))
      .toBe("/api/v1/files/submitted-file/download?inline=1");
    expect(within(filePreview).queryByText("submission.pdf")).toBeNull();
    expect(within(filePreview).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(filePreview).getByRole("button", { name: "Close preview" }));
    expect(screen.getByRole("heading", { level: 1, name: "My submission" })).toBeTruthy();
  });

  it("shows accepted status and Instructor feedback only in the Intern submission popup", async () => {
    const requirement = {
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      instructions: "Upload the completed PDF.",
      deadlineAt: "2026-11-25T10:00:00.000Z",
      template: null,
      status: "OPEN",
      createdAt: "2026-11-23T00:00:00.000Z",
      updatedAt: "2026-11-23T00:00:00.000Z",
    };
    const submission = {
      id: "submission-a",
      requirementId: "requirement-a",
      membershipId: "membership-a",
      status: "ACCEPTED",
      submittedAt: "2026-11-22T00:00:00.000Z",
      comment: null,
      feedback: "Your work is complete.",
      reviewedAt: "2026-11-22T03:00:00.000Z",
      versionNo: 1,
      files: [],
    };
    const fetch = vi.fn().mockResolvedValueOnce(response({ ...requirement, submissions: [submission] }));
    vi.stubGlobal("fetch", fetch);
    render(<InternRequirementSubmission requirementId="requirement-a" />);

    const submissionTitle = await screen.findByRole("heading", { level: 1, name: "My submission" });
    expect(submissionTitle.parentElement?.parentElement?.contains(screen.getByText("Accepted"))).toBe(true);
    expect(screen.getByText(/^Submitted\s+Nov/)).toBeTruthy();
    expect(screen.queryByText("Your comment")).toBeNull();
    expect(screen.queryByText("Submitted File")).toBeNull();
    expect(screen.queryByText("Reviewed")).toBeNull();
    expect(screen.queryByText("Your submission has been accepted.")).toBeNull();
    expect(screen.getByText("Instructor feedback")).toBeTruthy();
    expect(screen.getByText("Your work is complete.")).toBeTruthy();
  });

  it("lets an Intern unsubmit the latest pending version and displays only the new current version", async () => {
    const requirement = {
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      instructions: "Upload the completed PDF.",
      deadlineAt: "2099-11-25T10:00:00.000Z",
      template: null,
      status: "OPEN",
      createdAt: "2026-11-23T00:00:00.000Z",
      updatedAt: "2026-11-23T00:00:00.000Z",
    };
    const current = {
      id: "submission-v2",
      requirementId: "requirement-a",
      membershipId: "membership-a",
      status: "SUBMITTED",
      submittedAt: "2026-11-23T00:00:00.000Z",
      comment: "Latest version.",
      feedback: null,
      reviewedAt: null,
      versionNo: 2,
      files: [],
    };
    const previous = {
      ...current,
      id: "submission-v1",
      status: "NEEDS_REVISION",
      comment: "Earlier version.",
      feedback: "Please correct the date.",
      versionNo: 1,
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ ...requirement, submissions: [current, previous] }))
      .mockResolvedValueOnce(response({ deleted: true }))
      .mockResolvedValueOnce(response({ ...requirement, submissions: [previous] }));
    vi.stubGlobal("fetch", fetch);
    render(<InternRequirementSubmission requirementId="requirement-a" />);

    expect(await screen.findByText("Latest version.")).toBeTruthy();
    expect(screen.queryByText("Earlier version.")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "My submission" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Unsubmit" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Unsubmit this work?" })).getByRole("button", { name: "Unsubmit" }));

    expect(await screen.findByText("Your submission was removed.")).toBeTruthy();
    expect(screen.getByText("Earlier version.")).toBeTruthy();
    expect(screen.queryByText("Latest version.")).toBeNull();
    expect(fetch.mock.calls[1][1]?.method).toBe("DELETE");
    expect(new URL(String(fetch.mock.calls[1][0])).pathname).toBe("/api/v1/intern/submissions/submission-v2");
  });

  it("shows the submission workflow inside the Intern's View Classroom Requirements tab", async () => {
    const classroom = {
      id: "class-a",
      name: "Class A",
      targetMinutes: 600,
      semester: "First Semester",
      academicYear: "2026-2027",
      classroomStatus: "ACTIVE",
      membershipStatus: "ACTIVE",
      joinedAt: "2026-11-20T00:00:00.000Z",
      endedAt: null,
      instructorFirstName: "Taylor",
      instructorLastName: "Instructor",
      instructorEmail: "taylor@example.invalid",
      image: null,
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response([classroom]))
      .mockResolvedValueOnce(response(classroom))
      .mockResolvedValueOnce(response({
        classroomId: "class-a",
        requirements: [{
          id: "requirement-a",
          classroomId: "class-a",
          title: "Evidence task",
          instructions: "Upload your evidence.",
          deadlineAt: "2099-11-25T10:00:00.000Z",
          template: null,
          status: "OPEN",
          createdAt: "2026-11-23T00:00:00.000Z",
          updatedAt: "2026-11-23T00:00:00.000Z",
          latestSubmission: null,
        }],
      }));
    vi.stubGlobal("fetch", fetch);
    render(<InternMyClass />);

    fireEvent.click(await screen.findByRole("button", { name: "View classroom" }));
    fireEvent.click(await screen.findByRole("button", { name: "Requirements" }));

    expect(await screen.findByText("Evidence task")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Submit" }).getAttribute("href"))
      .toBe("/intern/requirements/requirement-a?source=classroom");
  });

  it("preserves Instructor requirement cards and exposes labeled actions on small screens", async () => {
    const requirement = {
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      instructions: "Upload the completed PDF.",
      deadlineAt: "2026-11-25T10:00:00.000Z",
      template: {
        id: "template-file",
        originalName: "worksheet.pdf",
        mimeType: "application/pdf",
        sizeBytes: 128,
        category: "REQUIREMENT_TEMPLATE",
        createdAt: "2026-11-23T00:00:00.000Z",
      },
      status: "OPEN",
      createdAt: "2026-11-23T00:00:00.000Z",
      updatedAt: "2026-11-23T00:00:00.000Z",
    };
    const listResponse = (status: "OPEN" | "CLOSED") => response({
      classroomId: "class-a",
      requirements: [{ ...requirement, status }],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    }, { pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } });
    const fetch = vi.fn()
      .mockResolvedValueOnce(listResponse("OPEN"))
      .mockResolvedValueOnce(response({}))
      .mockResolvedValueOnce(listResponse("CLOSED"));
    vi.stubGlobal("fetch", fetch);
    render(<ClassroomRequirements classroomId="class-a" classroomStatus="ACTIVE" />);

    await screen.findAllByText("Weekly evidence");
    expect(screen.getByRole("button", { name: "Create requirement" })).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Classroom requirements" })).toBeNull();
    expect(screen.getByRole("button", { name: "Filters" }).className).toContain("bg-blue-600");
    const desktopSearch = screen.getAllByLabelText("Search requirements").find((input) => input.closest("form"));
    expect(desktopSearch?.closest("form")?.className).toContain("hidden");
    const requirementCard = screen.getByRole("heading", { name: "Weekly evidence" }).closest<HTMLElement>(".ui-card");
    if (!requirementCard) throw new Error("Requirement card was not rendered.");
    expect(within(requirementCard).getByText("Open")).toBeTruthy();
    expect(within(requirementCard).getAllByRole("link", { name: "View submissions" })[0].getAttribute("href"))
      .toBe("/instructor/classrooms/class-a/requirements/requirement-a/submissions");
    expect(within(requirementCard).getByRole("button", { name: "Edit requirement" })).toBeTruthy();
    expect(within(requirementCard).getByRole("button", { name: "Edit" })).toBeTruthy();
    const closeButton = within(requirementCard).getByRole("button", { name: "Close requirement" });
    expect(closeButton.className).toContain("bg-green-600");
    expect(closeButton.className).toContain("size-12");
    expect(closeButton.querySelector("svg")?.classList.contains("size-7")).toBe(true);
    const archiveButton = within(requirementCard).getByRole("button", { name: "Archive requirement" });
    expect(archiveButton.className).toContain("bg-red-600");

    fireEvent.click(closeButton);
    const closeDialog = await screen.findByRole("dialog", { name: "Close requirement?" });
    expect(within(closeDialog).getByText(/stop new Intern submissions/)).toBeTruthy();
    fireEvent.click(within(closeDialog).getByRole("button", { name: "Close requirement" }));

    await screen.findAllByText("Closed");
    const reopenedCard = screen.getByRole("heading", { name: "Weekly evidence" }).closest<HTMLElement>(".ui-card");
    if (!reopenedCard) throw new Error("Updated requirement card was not rendered.");
    const reopenButton = within(reopenedCard).getByRole("button", { name: "Reopen requirement" });
    expect(within(reopenedCard).getByText("Closed")).toBeTruthy();
    expect(reopenButton.className).toContain("bg-slate-600");
    expect(reopenButton.className).toContain("size-12");
    expect(reopenButton.querySelector("svg")?.classList.contains("size-7")).toBe(true);
    fireEvent.click(reopenButton);
    const reopenDialog = await screen.findByRole("dialog", { name: "Reopen requirement?" });
    fireEvent.click(within(reopenDialog).getByRole("button", { name: "Cancel" }));

    fireEvent.click(within(reopenedCard).getByRole("button", { name: "Archive requirement" }));
    const archiveDialog = await screen.findByRole("dialog", { name: "Archive requirement?" });
    fireEvent.click(within(archiveDialog).getByRole("button", { name: "Cancel" }));
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("renders the requested Instructor submission columns and reviews files and comments", async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      requirementId: "requirement-a",
      requirement: {
        id: "requirement-a",
        classroomId: "class-a",
        title: "Weekly evidence",
        classroomStatus: "ACTIVE",
      },
      submissions: [{
        id: "submission-a",
        requirementId: "requirement-a",
        membershipId: "membership-a",
        comment: "Please see the attached file.",
        status: "SUBMITTED",
        submittedAt: "2026-11-22T00:00:00.000Z",
        reviewedBy: null,
        feedback: "Feedback detail should not appear in the table.",
        reviewedAt: null,
        versionNo: 1,
        files: [{
          id: "submission-file",
          originalName: "evidence.pdf",
          mimeType: "application/pdf",
          sizeBytes: 128,
          category: "REQUIREMENT_SUBMISSION",
          createdAt: "2026-11-22T00:00:00.000Z",
        }],
        intern: { firstName: "Test", lastName: "Intern", profileImageId: "intern-profile-file" },
      }],
      pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
    }, { pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } }));
    vi.stubGlobal("fetch", fetch);
    render(<ClassroomRequirementSubmissions classroomId="class-a" requirementId="requirement-a" />);

    expect((await screen.findAllByText("Test Intern")).length).toBeGreaterThan(0);
    const submissionsHeading = screen.getByRole("heading", { name: "Submissions" });
    expect(submissionsHeading).toBeTruthy();
    const submissionCount = screen.getByText("1 Intern submission");
    expect(submissionsHeading.parentElement?.parentElement?.contains(submissionCount)).toBe(true);
    const downloadAllButton = screen.getByRole("link", { name: "Download all" });
    expect(downloadAllButton.getAttribute("href"))
      .toBe("/api/v1/instructor/requirements/requirement-a/submissions/download-all");
    expect(downloadAllButton.className).toContain("bg-blue-600");
    expect(downloadAllButton.parentElement?.parentElement?.className).toContain("justify-end");
    expect(screen.getByRole("button", { name: "Approve all" }).className).toContain("bg-green-600");
    expect(screen.getByRole("table", { name: "Requirement submissions" }).closest(".ui-card")).toBeNull();
    expect(Array.from(screen.getAllByRole("columnheader"), (header) => header.textContent))
      .toEqual(["Intern", "Date", "Time submitted", "Status and feedback", "Reviewed at", "Actions"]);
    expect(screen.queryByText("12345")).toBeNull();
    expect(screen.queryByText("Version 1")).toBeNull();
    const submissionRow = screen.getByRole("row", { name: /Test Intern/ });
    expect(within(submissionRow).getAllByRole("cell")[3].textContent).toBe("Submitted");
    expect(screen.queryByText("Feedback detail should not appear in the table.")).toBeNull();
    expect(document.querySelector('img[src="/api/v1/files/intern-profile-file/download?inline=1"]')).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Review" })[0]);
    const reviewDialog = await screen.findByRole("dialog", { name: "Test Intern" });
    expect(within(reviewDialog).getByRole("button", { name: "Request revision" }).className).toContain("bg-red-600");
    expect(within(reviewDialog).getByRole("button", { name: "Accept submission" }).className).toContain("bg-green-600");
    fireEvent.click(within(reviewDialog).getByRole("button", { name: /evidence\.pdf/ }));
    const filePreview = await screen.findByRole("dialog", { name: "File preview" });
    expect(within(filePreview).getByTitle("Document preview").getAttribute("src"))
      .toBe("/api/v1/files/submission-file/download?inline=1");
    expect(within(filePreview).queryByText("evidence.pdf")).toBeNull();
    fireEvent.click(within(filePreview).getByRole("button", { name: "Close preview" }));
    expect(screen.getByRole("dialog", { name: "Test Intern" })).toBeTruthy();
    expect(within(reviewDialog).getByText("Please see the attached file.")).toBeTruthy();
    expect(screen.getByLabelText("Instructor feedback")).toBeTruthy();
  });

  it("confirms and approves pending submissions across all pages", async () => {
    const submission = {
      id: "submission-a",
      requirementId: "requirement-a",
      membershipId: "membership-a",
      comment: null,
      status: "SUBMITTED",
      submittedAt: "2026-11-22T00:00:00.000Z",
      reviewedBy: null,
      feedback: null,
      reviewedAt: null,
      versionNo: 1,
      files: [],
      intern: { firstName: "Test", lastName: "Intern", profileImageId: null },
    };
    const requirement = {
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      classroomStatus: "ACTIVE",
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        requirementId: "requirement-a",
        requirement,
        submissions: [submission],
        pagination: { page: 1, pageSize: 20, total: 25, totalPages: 2 },
      }, { pagination: { page: 1, pageSize: 20, total: 25, totalPages: 2 } }))
      .mockResolvedValueOnce(response({ requirementId: "requirement-a", approvedCount: 3 }))
      .mockResolvedValueOnce(response({
        requirementId: "requirement-a",
        requirement,
        submissions: [{ ...submission, status: "ACCEPTED", reviewedBy: "instructor-a" }],
        pagination: { page: 1, pageSize: 20, total: 25, totalPages: 2 },
      }, { pagination: { page: 1, pageSize: 20, total: 25, totalPages: 2 } }));
    vi.stubGlobal("fetch", fetch);
    render(<ClassroomRequirementSubmissions classroomId="class-a" requirementId="requirement-a" />);

    fireEvent.click(await screen.findByRole("button", { name: "Approve all" }));
    const confirmDialog = await screen.findByRole("dialog", { name: "Approve all pending submissions?" });
    expect(within(confirmDialog).getByText(/across all pages/)).toBeTruthy();
    const approveButton = within(confirmDialog).getByRole("button", { name: "Approve all" });
    expect(approveButton.className).toContain("bg-green-600");
    fireEvent.click(approveButton);

    expect(await screen.findByText("3 submissions approved.")).toBeTruthy();
    expect(screen.getAllByText("Accepted").length).toBeGreaterThan(0);
    expect(new URL(String(fetch.mock.calls[1][0])).pathname)
      .toBe("/api/v1/instructor/requirements/requirement-a/submissions/approve-all");
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: "POST" });
  });

  it("requests a revision for an accepted submission and shows its review time in a separate column", async () => {
    const submission = {
      id: "submission-a",
      requirementId: "requirement-a",
      membershipId: "membership-a",
      comment: "Please see the attached file.",
      status: "ACCEPTED",
      submittedAt: "2026-11-22T00:00:00.000Z",
      reviewedBy: "instructor-a",
      feedback: null,
      reviewedAt: "2026-11-24T09:54:00.000Z",
      versionNo: 1,
      files: [],
      intern: { firstName: "Test", lastName: "Intern", profileImageId: null },
    };
    const requirement = {
      id: "requirement-a",
      classroomId: "class-a",
      title: "Weekly evidence",
      classroomStatus: "ACTIVE",
    };
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({
        requirementId: "requirement-a",
        requirement,
        submissions: [submission],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }, { pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } }))
      .mockResolvedValueOnce(response({ ...submission, status: "NEEDS_REVISION", feedback: "Please check the missing date." }))
      .mockResolvedValueOnce(response({
        requirementId: "requirement-a",
        requirement,
        submissions: [{ ...submission, status: "NEEDS_REVISION", feedback: "Please check the missing date." }],
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }, { pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 } }));
    vi.stubGlobal("fetch", fetch);
    render(<ClassroomRequirementSubmissions classroomId="class-a" requirementId="requirement-a" />);

    expect((await screen.findAllByText("Nov 24, 2026, 5:54 PM")).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: "Request revision" })[0]);
    const reviewDialog = await screen.findByRole("dialog", { name: "Test Intern" });
    expect(within(reviewDialog).queryByRole("button", { name: "Accept submission" })).toBeNull();
    fireEvent.change(within(reviewDialog).getByLabelText("Instructor feedback"), {
      target: { value: "Please check the missing date." },
    });
    fireEvent.click(within(reviewDialog).getByRole("button", { name: "Request revision" }));

    expect(await screen.findByText("Revision requested.")).toBeTruthy();
    expect(screen.getAllByText("Revision needed").length).toBeGreaterThan(0);
    expect(JSON.parse(fetch.mock.calls[1][1].body as string)).toMatchObject({
      status: "NEEDS_REVISION",
      feedback: "Please check the missing date.",
    });
  });

  describe("attendance views", () => {
    const internAttendance = (weekendAttendanceEnabled: boolean) => ({
      internFirstName: "Alex",
      serverTime: "2026-11-25T01:00:00.000Z",
      timezone: "Asia/Manila",
      localDate: "2026-11-25",
      isWeekday: true,
      permittedAction: "TIME_IN" as const,
      actionBlockedReason: null,
      activeMembership: {
        id: "membership-a",
        classroomId: "class-a",
        classroomName: "Class A",
        weekendAttendanceEnabled,
      },
      currentAttendance: null,
      lastRecord: null,
      todayRenderedMinutes: 0,
      todayRenderedHours: "0.00",
      todayRenderedDuration: "0 h 00 m",
      currentMonthRenderedDuration: "0 h 00 m",
      currentWeekCompletedDates: [],
      selectedMonth: "2026-11",
      selectedMonthRenderedMinutes: 0,
      selectedMonthRenderedHours: "0.00",
      activeSessionDuration: null,
      renderedMinutes: 0,
      renderedHours: "0.00",
      records: [],
    });

    const attendanceRecord = {
      id: "attendance-a",
      attendanceDate: "2026-11-25",
      timeInAt: "2026-11-25T01:00:00.000Z",
      timeOutAt: "2026-11-25T02:00:00.000Z",
      renderedMinutes: 60,
      renderedHours: "1.00",
      renderedDuration: "1 h 00 m",
      timezone: "Asia/Manila",
      status: "COMPLETE" as const,
      correctionStatus: "PENDING" as const,
      correctionRequest: {
        id: "correction-a",
        status: "PENDING" as const,
        requestedTimeInAt: "2026-11-25T01:00:00.000Z",
        requestedTimeOutAt: "2026-11-25T02:30:00.000Z",
        reason: "The time out was recorded early.",
        createdAt: "2026-11-26T01:00:00.000Z",
      },
      intern: {
        id: "intern-a",
        firstName: "Alex",
        lastName: "Intern",
        internCode: "12345",
        profileImageId: null,
      },
    };

    it("hides weekend days when the active membership disables weekend attendance", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(internAttendance(false), {
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      })));
      render(<InternDtr />);

      expect(await screen.findByText("This week")).toBeTruthy();
      expect(screen.getByText("0 of 5 days")).toBeTruthy();
      expect(screen.queryByText("Sa")).toBeNull();
      expect(screen.queryByText("Su")).toBeNull();
    });

    it("shows weekend days when the active membership enables weekend attendance", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(internAttendance(true), {
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      })));
      render(<InternDtr />);

      expect(await screen.findByText("This week")).toBeTruthy();
      expect(screen.getByText("0 of 7 days")).toBeTruthy();
      expect(screen.getByText("Sa")).toBeTruthy();
      expect(screen.getByText("Su")).toBeTruthy();
    });

    it("shows Instructor DTR KPIs without an Intern ID or correction/action columns", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([attendanceRecord], {
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        summary: { totalInterns: 32, todayTimeIn: 28, todayTimeOut: 26, onDutyNow: 2 },
      })));
      render(<ClassroomAttendance classroomId="class-a" />);

      expect(await screen.findByRole("table", { name: "Classroom DTR history" })).toBeTruthy();
      expect(screen.getByText("Total Interns")).toBeTruthy();
      expect(screen.getByText("Today's Time In")).toBeTruthy();
      expect(screen.getByText("Today's Time Out")).toBeTruthy();
      expect(screen.getByText("On Duty Now")).toBeTruthy();
      expect(screen.getByText("32")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Apply filters" }).className).toContain("bg-blue-600");
      expect(screen.getByRole("region", { name: "Classroom DTR history (scrollable table)" })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Alex Intern" })).toBeNull();
      expect(screen.queryByText("12345")).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Correction" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Actions" })).toBeNull();
    });

    it("keeps the correction table limited to requested times, status, and review action", async () => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([attendanceRecord], {
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        summary: { totalInterns: 32, todayTimeIn: 28, todayTimeOut: 26, onDutyNow: 2 },
      })));
      render(<ClassroomAttendance classroomId="class-a" mode="corrections" />);

      expect(await screen.findByRole("table", { name: "Classroom DTR corrections" })).toBeTruthy();
      expect(screen.queryByRole("columnheader", { name: "Current Time In" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Current Time Out" })).toBeNull();
      expect(screen.queryByRole("columnheader", { name: "Reason" })).toBeNull();
      expect(screen.queryByText("12345")).toBeNull();
      expect(screen.getAllByRole("button", { name: "Review request" }).length).toBeGreaterThan(0);
    });

    it("keeps attendance filters as drafts until save and rejects an invalid date range", async () => {
      const fetch = vi.fn().mockResolvedValue(response([attendanceRecord], {
        pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      }));
      vi.stubGlobal("fetch", fetch);
      render(<ClassroomAttendance classroomId="class-a" />);

      expect((await screen.findAllByText("Alex Intern")).length).toBeGreaterThan(0);
      fireEvent.click(screen.getByRole("button", { name: "Filters" }));
      let dialog = screen.getByRole("dialog", { name: "Filter attendance" });
      fireEvent.change(within(dialog).getByLabelText("From date"), { target: { value: "2026-11-26" } });
      fireEvent.change(within(dialog).getByLabelText("To date"), { target: { value: "2026-11-25" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Save Filters" }));

      expect(within(dialog).getByRole("alert").textContent).toContain("From date must be on or before the To date.");
      expect(dialog.hasAttribute("open")).toBe(true);
      expect(fetch).toHaveBeenCalledTimes(1);

      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      fireEvent.click(screen.getByRole("button", { name: "Filters" }));
      dialog = screen.getByRole("dialog", { name: "Filter attendance" });
      expect(within(dialog).getByLabelText("From date").getAttribute("value")).toBe("");
      expect(within(dialog).getByLabelText("To date").getAttribute("value")).toBe("");
    });

    it("uses green for approved and red for rejected correction status badges", async () => {
      const approvedRecord = {
        ...attendanceRecord,
        id: "attendance-approved",
        correctionRequest: { ...attendanceRecord.correctionRequest, id: "correction-approved", status: "APPROVED" as const },
      };
      const rejectedRecord = {
        ...attendanceRecord,
        id: "attendance-rejected",
        correctionRequest: { ...attendanceRecord.correctionRequest, id: "correction-rejected", status: "REJECTED" as const },
      };
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response([approvedRecord, rejectedRecord], {
        pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
      })));
      render(<ClassroomAttendance classroomId="class-a" mode="corrections" />);

      expect((await screen.findAllByText("Approved")).every((badge) => badge.classList.contains("bg-green-700"))).toBe(true);
      expect(screen.getAllByText("Rejected").every((badge) => badge.classList.contains("bg-red-700"))).toBe(true);
    });

    it("allows correction review with a decision and feedback but no approved-time fields", async () => {
      vi.stubGlobal("fetch", vi.fn()
        .mockResolvedValueOnce(response([attendanceRecord], {
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        }))
        .mockResolvedValueOnce(response(attendanceRecord))
        .mockResolvedValueOnce(response([], {
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
        })));
      render(<ClassroomAttendance classroomId="class-a" mode="corrections" />);

      fireEvent.click((await screen.findAllByRole("button", { name: "Review request" }))[0]);
      expect(await screen.findByLabelText("Instructor feedback (optional)")).toBeTruthy();
      expect(screen.queryByLabelText("Approved time in")).toBeNull();
      expect(screen.queryByLabelText("Approved time out")).toBeNull();
      expect(screen.getByRole("button", { name: "Reject" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Approve correction" })).toBeTruthy();
    });
  });

  it("renders Instructor review records with role-protected file links and actions", async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      classroomId: "class-a",
      dailyReports: [{
        id: "daily-a",
        membershipId: "membership-a",
        title: "Daily report",
        activities: "Completed assigned work.",
        reportDate: "2026-11-20",
        status: "SUBMITTED",
        submittedAt: "2026-11-20T09:00:00.000Z",
        feedback: null,
        reviewedAt: null,
        versionNo: 1,
        intern: { userId: "intern-a", firstName: "Test", lastName: "Intern", internCode: "12345" },
        files: [{
          id: "daily-file",
          originalName: "evidence.pdf",
          mimeType: "application/pdf",
          sizeBytes: 128,
          category: "DAILY_REPORT_ATTACHMENT",
          createdAt: "2026-11-20T09:00:00.000Z",
        }],
      }],
      weeklyReports: [],
      pagination: {
        dailyReports: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        weeklyReports: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
      },
    }));
    vi.stubGlobal("fetch", fetch);
    render(<ClassroomAccomplishments classroomId="class-a" classroomStatus="ACTIVE" />);

    expect((await screen.findAllByText("Completed assigned work.")).length).toBeGreaterThan(0);
    expect(screen.getByRole("table", { name: "Daily Accomplishment Reports" }).closest(".ui-card")).toBeNull();
    expect(screen.getAllByRole("link", { name: "evidence.pdf" })[0].getAttribute("href"))
      .toBe("/api/v1/files/daily-file/download");
    expect(screen.getAllByRole("button", { name: "Review" }).length).toBeGreaterThan(0);
  });

  it("shows the Intern's own daily and weekly report history read-only", async () => {
    const fetch = vi.fn().mockResolvedValue(response({
      dailyReports: [{
        id: "daily-a",
        membershipId: "membership-a",
        title: "Daily report",
        activities: "Prepared the classroom materials.",
        reportDate: "2026-11-20",
        status: "APPROVED",
        submittedAt: "2026-11-20T09:00:00.000Z",
        feedback: "Approved.",
        reviewedAt: "2026-11-21T02:00:00.000Z",
        versionNo: 1,
        classroom: { id: "class-a", name: "Class A" },
        files: [],
      }],
      weeklyReports: [{
        id: "weekly-a",
        membershipId: "membership-a",
        weekStart: "2026-11-16",
        weekEnd: "2026-11-20",
        status: "NEEDS_REVISION",
        submittedAt: "2026-11-20T09:00:00.000Z",
        feedback: "Include Friday's activities.",
        reviewedAt: "2026-11-21T02:00:00.000Z",
        generatedAt: "2026-11-20T08:00:00.000Z",
        classroom: { id: "class-a", name: "Class A" },
        file: {
          id: "weekly-file",
          originalName: "weekly.pdf",
          mimeType: "application/pdf",
          sizeBytes: 256,
          category: "GENERATED_PDF",
          createdAt: "2026-11-20T08:00:00.000Z",
        },
      }],
      pagination: {
        dailyReports: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
        weeklyReports: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
      },
    }));
    vi.stubGlobal("fetch", fetch);
    render(<InternAccomplishments />);

    expect(await screen.findByText("Prepared the classroom materials.")).toBeTruthy();
    expect(screen.getByText("Include Friday's activities.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "weekly.pdf" }).getAttribute("href"))
      .toBe("/api/v1/files/weekly-file/download");
    expect(screen.queryByRole("button", { name: "Review" })).toBeNull();
  });
});
