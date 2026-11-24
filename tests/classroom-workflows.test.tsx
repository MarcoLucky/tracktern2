// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClassroomAccomplishments } from "../src/components/instructor/ClassroomAccomplishments";
import { ClassroomRequirements } from "../src/components/instructor/ClassroomRequirements";
import { ClassroomRequirementSubmissions } from "../src/components/instructor/ClassroomRequirementSubmissions";
import { InternAccomplishments } from "../src/components/intern/InternAccomplishments";
import { InternMyClass } from "../src/components/intern/InternMyClass";
import { InternRequirementSubmission } from "../src/components/intern/InternRequirementSubmission";
import { InternRequirements } from "../src/components/intern/InternRequirements";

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

  it("renders Instructor requirements in a table with icon actions", async () => {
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

    await screen.findByText("Weekly evidence");
    expect(screen.getByRole("button", { name: "Create requirement" })).toBeTruthy();
    expect(Array.from(screen.getAllByRole("columnheader"), (header) => header.textContent))
      .toEqual(["Title", "Posted", "Due Date", "Status", "Actions"]);
    const requirementRow = screen.getByRole("row", { name: /Weekly evidence/ });
    expect(within(requirementRow).getByText("Open")).toBeTruthy();
    expect(within(requirementRow).getByRole("link", { name: "View submissions" }).getAttribute("href"))
      .toBe("/instructor/classrooms/class-a/requirements/requirement-a/submissions");
    expect(within(requirementRow).getByRole("button", { name: "Edit requirement" })).toBeTruthy();
    const closeButton = within(requirementRow).getByRole("button", { name: "Close requirement" });
    expect(closeButton.className).toContain("bg-green-600");
    expect(closeButton.className).toContain("size-12");
    expect(closeButton.querySelector("svg")?.classList.contains("size-7")).toBe(true);
    const archiveButton = within(requirementRow).getByRole("button", { name: "Archive requirement" });
    expect(archiveButton.className).toContain("bg-red-600");

    fireEvent.click(closeButton);
    const closeDialog = await screen.findByRole("dialog", { name: "Close requirement?" });
    expect(within(closeDialog).getByText(/stop new Intern submissions/)).toBeTruthy();
    fireEvent.click(within(closeDialog).getByRole("button", { name: "Close requirement" }));

    await screen.findByText("Closed");
    const reopenedRow = screen.getByRole("row", { name: /Weekly evidence/ });
    const reopenButton = within(reopenedRow).getByRole("button", { name: "Reopen requirement" });
    expect(within(reopenedRow).getByText("Closed")).toBeTruthy();
    expect(reopenButton.className).toContain("bg-slate-600");
    expect(reopenButton.className).toContain("size-12");
    expect(reopenButton.querySelector("svg")?.classList.contains("size-7")).toBe(true);
    fireEvent.click(reopenButton);
    const reopenDialog = await screen.findByRole("dialog", { name: "Reopen requirement?" });
    fireEvent.click(within(reopenDialog).getByRole("button", { name: "Cancel" }));

    fireEvent.click(within(reopenedRow).getByRole("button", { name: "Archive requirement" }));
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

    expect(await screen.findByText("Test Intern")).toBeTruthy();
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
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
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
    expect(screen.getByText("Accepted")).toBeTruthy();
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

    expect(await screen.findByText("Nov 24, 2026, 5:54 PM")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Request revision" }));
    const reviewDialog = await screen.findByRole("dialog", { name: "Test Intern" });
    expect(within(reviewDialog).queryByRole("button", { name: "Accept submission" })).toBeNull();
    fireEvent.change(within(reviewDialog).getByLabelText("Instructor feedback"), {
      target: { value: "Please check the missing date." },
    });
    fireEvent.click(within(reviewDialog).getByRole("button", { name: "Request revision" }));

    expect(await screen.findByText("Revision requested.")).toBeTruthy();
    expect(screen.getByText("Revision needed")).toBeTruthy();
    expect(JSON.parse(fetch.mock.calls[1][1].body as string)).toMatchObject({
      status: "NEEDS_REVISION",
      feedback: "Please check the missing date.",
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

    expect(await screen.findByText("Completed assigned work.")).toBeTruthy();
    expect(screen.getByRole("table", { name: "Daily Accomplishment Reports" }).closest(".ui-card")).toBeNull();
    expect(screen.getByRole("link", { name: "evidence.pdf" }).getAttribute("href"))
      .toBe("/api/v1/files/daily-file/download");
    expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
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
