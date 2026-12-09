// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ClassroomDocumentFormats } from "../src/components/instructor/ClassroomDocumentFormats";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows a setup notifier and reports the number of unpublished formats", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://localhost").pathname;
    const type = path.endsWith("/MONTHLY_DTR") ? "MONTHLY_DTR" : "WEEKLY_ACCOMPLISHMENT";
    return Response.json({
      success: true,
      requestId: "test-request",
      data: {
        classroomId: "class-a",
        type,
        formatId: type === "MONTHLY_DTR" ? "monthly-format" : null,
        draft: null,
        published: type === "MONTHLY_DTR" ? { id: "monthly-version", versionNo: 1 } : null,
        history: [],
        blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
      },
    });
  });
  const onSetupStatusChange = vi.fn();
  vi.stubGlobal("fetch", fetch);

  render(
    <ClassroomDocumentFormats
      classroomId="class-a"
      disabled={false}
      onSetupStatusChange={onSetupStatusChange}
    />,
  );

  const heading = await screen.findByRole("heading", { name: /Document formats/ });
  expect(within(heading).getByText("!")).toBeTruthy();
  expect(await screen.findByText(/Publish the required formats here/)).toBeTruthy();
  expect(onSetupStatusChange).toHaveBeenLastCalledWith(1);
});
