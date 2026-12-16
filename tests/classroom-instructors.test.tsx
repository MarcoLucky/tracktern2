// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ClassroomInstructors } from "../src/components/instructor/ClassroomInstructors";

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

it("confirms and submits ownership transfer to an accepted Co-Instructor", async () => {
  const assignmentId = "8d6f19b8-1204-43c0-947a-d193c2c19af0";
  const instructor = {
    id: assignmentId,
    instructorUserId: "e4f67f49-f2e7-48aa-9c4a-51a697b504c3",
    firstName: "Jamie",
    lastName: "Instructor",
    email: "jamie@example.invalid",
    permission: "EDIT",
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    status: "ACCEPTED",
  };
  const transferRequest = vi.fn();
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), "http://localhost").pathname;
    if (path === "/api/v1/instructor/classrooms/class-a/instructors") {
      return Response.json({
        success: true,
        data: [instructor],
        requestId: "test-request",
      });
    }
    if (path.endsWith("/transfer-ownership")) {
      transferRequest(path, init?.method);
      return Response.json({
        success: true,
        data: { classroomId: "class-a", newOwnerUserId: instructor.instructorUserId },
        requestId: "test-request",
      });
    }
    throw new Error(`Unexpected API request: ${path}`);
  });
  const onOwnershipTransferred = vi.fn();
  vi.stubGlobal("fetch", fetch);

  render(
    <ClassroomInstructors
      classroomId="class-a"
      ownerName="Current Owner"
      ownerEmail="owner@example.invalid"
      allowOwnershipTransfer
      onOwnershipTransferred={onOwnershipTransferred}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: "Transfer ownership" }, { timeout: 5000 }));
  const dialog = await screen.findByRole("dialog", { name: "Transfer classroom ownership?" });
  expect(within(dialog).getByText(/you will remain as an EDIT Co-Instructor/i)).toBeTruthy();
  fireEvent.click(within(dialog).getByRole("button", { name: "Transfer ownership" }));

  await waitFor(() => {
    expect(transferRequest).toHaveBeenCalledWith(
      `/api/v1/instructor/classrooms/class-a/instructors/${assignmentId}/transfer-ownership`,
      "POST",
    );
    expect(onOwnershipTransferred).toHaveBeenCalledWith("Jamie Instructor");
  });
});
