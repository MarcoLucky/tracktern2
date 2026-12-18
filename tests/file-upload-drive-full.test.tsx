// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/components/intern/prepareReportImage", () => ({
  prepareReportImage: (file: File) => Promise.resolve(file),
}));

import { FileUpload } from "../src/components/shared/FileUpload";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("stops image upload before creating an intent when Drive is disconnected", async () => {
  const fetch = vi.fn();
  const onBeforeSelect = vi.fn(() => false);
  vi.stubGlobal("fetch", fetch);
  render(<FileUpload purpose="DAILY_REPORT_ATTACHMENT" parentId="attendance-a" value={[]} onChange={vi.fn()} driveImages onBeforeSelect={onBeforeSelect} />);

  fireEvent.change(screen.getByLabelText("Daily report attachment"), {
    target: { files: [new File(["image"], "evidence.jpg", { type: "image/jpeg" })] },
  });

  expect(onBeforeSelect).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});

it("surfaces confirmed Drive quota errors to the account-switch UI", async () => {
  class XhrMock {
    status = 409;
    responseType = "";
    response = { success: false, error: { code: "DRIVE_STORAGE_FULL", message: "Google storage is full." } };
    withCredentials = false;
    upload = { onprogress: null as ((event: ProgressEvent) => void) | null };
    onload: ((this: XhrMock, event: ProgressEvent) => void) | null = null;
    onerror: ((this: XhrMock, event: ProgressEvent) => void) | null = null;
    onabort: ((this: XhrMock, event: ProgressEvent) => void) | null = null;

    open() {}
    setRequestHeader() {}
    getResponseHeader() { return null; }
    send() { queueMicrotask(() => this.onload?.call(this, new ProgressEvent("load"))); }
    abort() { this.onabort?.call(this, new ProgressEvent("abort")); }
  }
  const onDriveStorageFull = vi.fn();
  vi.stubGlobal("crypto", { randomUUID: () => "pending-file" });
  vi.stubGlobal("XMLHttpRequest", XhrMock);
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    success: true,
    data: { id: "upload-intent", uploadUrl: "/api/v1/files/upload-intents/upload-intent/content" },
    requestId: "test-request",
  })));

  render(
    <FileUpload
      purpose="DAILY_REPORT_ATTACHMENT"
      parentId="attendance-a"
      value={[]}
      onChange={vi.fn()}
      driveImages
      onDriveStorageFull={onDriveStorageFull}
    />,
  );
  fireEvent.change(screen.getByLabelText("Daily report attachment"), {
    target: { files: [new File(["image"], "evidence.jpg", { type: "image/jpeg" })] },
  });

  await waitFor(() => expect(onDriveStorageFull).toHaveBeenCalledOnce());
  expect(await screen.findByText("Google storage is full.")).toBeTruthy();
});
