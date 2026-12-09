// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClassroomDocumentFormats } from "../src/components/instructor/ClassroomDocumentFormats";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function response(data: unknown): Response {
  return Response.json({ success: true, data, requestId: "format-editor-test" });
}

describe("classroom document format editor", () => {
  it("opens as a dedicated page and saves a structured draft", async () => {
    const formatPath = "/api/v1/instructor/classrooms/classroom-a/document-formats/WEEKLY_ACCOMPLISHMENT";
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === "/api/v1/instructor/classrooms/classroom-a") {
        return Promise.resolve(response({ status: "ACTIVE" }));
      }
      if (path === formatPath && init?.method === "PUT") {
        const layout = JSON.parse(String(init.body)) as {
          layout: { pageSize: string; margin: number; blocks: unknown[] };
        };
        return Promise.resolve(response({
          classroomId: "classroom-a",
          type: "WEEKLY_ACCOMPLISHMENT",
          formatId: "format-a",
          draft: { id: "draft-a", versionNo: 1, layout: layout.layout },
          published: null,
          history: [],
          blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
        }));
      }
      if (path === formatPath) {
        return Promise.resolve(response({
          classroomId: "classroom-a",
          type: "WEEKLY_ACCOMPLISHMENT",
          formatId: null,
          draft: null,
          published: null,
          history: [],
          blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
        }));
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    vi.stubGlobal("fetch", fetch);

    render(<ClassroomDocumentFormats
      classroomId="classroom-a"
      disabled={false}
      editorType="WEEKLY_ACCOMPLISHMENT"
    />);

    expect(await screen.findByRole("region", { name: "Printable page editor" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Document tools" })).toBeTruthy();
    const backLink = screen.getByRole("link", { name: "Back to classroom settings" });
    expect(backLink.getAttribute("href")).toBe("/instructor/classrooms/classroom-a?section=settings");
    const fieldCard = screen.getByRole("group", { name: "Insert field" });
    const fieldDropdown = screen.getByRole("combobox", { name: "Insert field" });
    expect(fieldCard.contains(fieldDropdown)).toBe(true);
    expect(screen.getByText("Insert field").parentElement).toBe(fieldDropdown.parentElement);
    expect(fieldDropdown.parentElement?.className).toContain("grid-cols-[auto_minmax(0,1fr)]");
    expect(screen.getByRole("button", { name: "Add text" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add heading" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add table" })).toBeTruthy();
    const addLogo = screen.getByRole("button", { name: "Add image/logo" });
    expect(addLogo.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(addLogo);
    expect(screen.getByRole("region", { name: "Add image/logo" })).toBeTruthy();
    expect(screen.getByLabelText("Document format logo")).toBeTruthy();
    fireEvent.click(addLogo);
    expect(screen.getByText(/Your page is blank/)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add heading" }));
    const headingContent = screen.getByRole("textbox", { name: "Heading block text" });
    expect(headingContent).toHaveProperty("value", "Heading");
    expect(screen.queryByLabelText("Font size")).toBeNull();
    const headingOptions = screen.getByRole("button", { name: "More options for heading block 1" });
    fireEvent.click(headingOptions);
    expect(screen.getByRole("region", { name: "Heading settings" })).toBeTruthy();
    expect(screen.getByLabelText("Font size")).toBeTruthy();
    fireEvent.change(headingContent, { target: { value: "Weekly progress" } });

    fireEvent.click(screen.getByRole("button", { name: "Add text" }));
    const textContent = screen.getByRole("textbox", { name: "Text block content" });
    expect(textContent).toHaveProperty("value", "Enter text here.");
    fireEvent.click(headingOptions);
    expect(screen.getByRole("region", { name: "Heading settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More options for text block 2" }));
    expect(screen.queryByRole("region", { name: "Heading settings" })).toBeNull();
    expect(screen.getByRole("region", { name: "Text settings" })).toBeTruthy();
    fireEvent.change(textContent, { target: { value: "Today's progress" } });

    fireEvent.change(screen.getByRole("combobox", { name: "Insert field" }), { target: { value: "week.label" } });
    expect(screen.getByText("[Week period]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add table" }));
    expect(screen.getByText("{{ Date }}")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More options for table block 4" }));
    expect(screen.getByRole("region", { name: "Table settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete column 1" }));
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => {
      expect(fetch.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true);
    });
    expect(await screen.findByText("Draft saved. Draft formats are not used in report PDFs.")).toBeTruthy();
    expect(screen.getByText("Draft v1")).toBeTruthy();
    const saveCall = fetch.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(saveCall?.[1]?.body)).layout.blocks).toMatchObject([
      { type: "heading", text: "Weekly progress" },
      { type: "text", text: "Today's progress" },
      { type: "field", field: "week.label" },
      { type: "table" },
    ]);
  }, 10000);

  it("shows server validation details when a draft layout is rejected", async () => {
    const formatPath = "/api/v1/instructor/classrooms/classroom-a/document-formats/MONTHLY_DTR";
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === "/api/v1/instructor/classrooms/classroom-a") {
        return Promise.resolve(response({ status: "ACTIVE" }));
      }
      if (path === formatPath && init?.method === "PUT") {
        return Promise.resolve(Response.json({
          success: false,
          error: {
            code: "INVALID_DOCUMENT_FIELD",
            message: "This field is not available for the selected document type.",
            fields: { "blocks.2.field": "Choose a field from this document type's catalog." },
          },
          requestId: "format-editor-test",
        }, { status: 422 }));
      }
      if (path === formatPath) {
        return Promise.resolve(response({
          classroomId: "classroom-a",
          type: "MONTHLY_DTR",
          formatId: null,
          draft: null,
          published: null,
          history: [],
          blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
        }));
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    vi.stubGlobal("fetch", fetch);

    render(<ClassroomDocumentFormats
      classroomId="classroom-a"
      disabled={false}
      editorType="MONTHLY_DTR"
    />);

    expect(await screen.findByRole("region", { name: "Printable page editor" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Save draft" }));

    expect(await screen.findByText(
      "This field is not available for the selected document type. blocks.2.field: Choose a field from this document type's catalog.",
    )).toBeTruthy();
  }, 10000);

  it("moves and resizes logos with keyboard controls and saves their page position", async () => {
    const formatPath = "/api/v1/instructor/classrooms/classroom-a/document-formats/WEEKLY_ACCOMPLISHMENT";
    const initialLayout = {
      pageSize: "LETTER",
      margin: 48,
      blocks: [{ type: "image", assetId: "a0a00000-0000-4000-8000-000000000001", width: 120, height: 60, alt: "Class logo" }],
    };
    const fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (path === "/api/v1/instructor/classrooms/classroom-a") {
        return Promise.resolve(response({ status: "ACTIVE" }));
      }
      if (path === formatPath && init?.method === "PUT") {
        const saved = JSON.parse(String(init.body)) as { layout: typeof initialLayout };
        return Promise.resolve(response({
          classroomId: "classroom-a",
          type: "WEEKLY_ACCOMPLISHMENT",
          formatId: "format-a",
          draft: { id: "draft-a", versionNo: 1, layout: saved.layout },
          published: null,
          history: [],
          blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
        }));
      }
      if (path === formatPath) {
        return Promise.resolve(response({
          classroomId: "classroom-a",
          type: "WEEKLY_ACCOMPLISHMENT",
          formatId: "format-a",
          draft: { id: "draft-a", versionNo: 1, layout: initialLayout },
          published: null,
          history: [],
          blankLayout: { pageSize: "LETTER", margin: 48, blocks: [] },
        }));
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });
    vi.stubGlobal("fetch", fetch);

    render(<ClassroomDocumentFormats
      classroomId="classroom-a"
      disabled={false}
      editorType="WEEKLY_ACCOMPLISHMENT"
    />);

    const image = await screen.findByRole("group", { name: /Image 1; drag to move/ }) as HTMLDivElement;
    fireEvent.keyDown(image, { key: "ArrowRight" });
    fireEvent.keyDown(image, { key: "ArrowDown", shiftKey: true });
    const page = screen.getByRole("region", { name: "Printable page editor" });
    vi.spyOn(page, "getBoundingClientRect").mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 816, bottom: 1056, width: 816, height: 1056, toJSON: () => ({}),
    });
    vi.spyOn(image, "getBoundingClientRect").mockReturnValue({
      x: 65, y: 77, left: 65, top: 77, right: 225, bottom: 157, width: 160, height: 80, toJSON: () => ({}),
    });
    fireEvent.pointerDown(image, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(image, { pointerId: 1, clientX: 113, clientY: 120 });
    fireEvent.pointerUp(image, { pointerId: 1, button: 0, clientX: 113, clientY: 120 });
    fireEvent.keyDown(screen.getByRole("button", { name: /Resize image 1/ }), { key: "ArrowRight" });
    fireEvent.keyDown(screen.getByRole("button", { name: /Resize image 1/ }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => {
      expect(fetch.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true);
    });
    const saveCall = fetch.mock.calls.find(([, init]) => init?.method === "PUT");
    expect(JSON.parse(String(saveCall?.[1]?.body)).layout.blocks[0]).toMatchObject({
      type: "image",
      x: 59,
      y: 73,
      width: 121,
      height: 61,
    });
  }, 10000);
});
