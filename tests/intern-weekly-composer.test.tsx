// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { InternWeeklyComposer } from "../src/components/intern/InternWeeklyComposer";

let showModalDescriptor: PropertyDescriptor | undefined;
let closeDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  showModalDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
  closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) { this.setAttribute("open", ""); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) { this.removeAttribute("open"); },
  });
});

afterEach(() => {
  cleanup();
  if (showModalDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showModalDescriptor);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
  if (closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "close", closeDescriptor);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const props = {
  refreshToken: 0,
  onEditDay: vi.fn(),
  driveStatus: null,
  driveStatusLoading: false,
  onConnectDrive: vi.fn(),
  onRefreshDrive: vi.fn(),
};

it("prompts about the weekly format and blocks weekly report actions", async () => {
  const readiness = {
    weekStart: "2026-11-23",
    weekEnd: "2026-11-29",
    dueDay: 7,
    dueDayName: "Sunday",
    autoSubmitEnabled: false,
    classroom: { id: "class-a", name: "Class A" },
    days: [],
    summary: {
      required: 1,
      saved: 1,
      missing: 0,
      open: 0,
      eligible: 1,
      totalMinutes: 60,
      ready: true,
    },
    missingDocumentFormats: ["MONTHLY_DTR", "WEEKLY_ACCOMPLISHMENT"],
    sourceFingerprint: "a".repeat(64),
    report: null,
  };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    success: true,
    data: readiness,
    requestId: "test-request",
  })));

  render(<InternWeeklyComposer {...props} />);
  fireEvent.change(screen.getByLabelText("Monday week start"), { target: { value: readiness.weekStart } });

  expect(await screen.findByRole("heading", { name: "Weekly Accomplishment Report format not published" }, { timeout: 5000 })).toBeTruthy();
  expect(screen.getByText(/Ask your Instructor to publish the Weekly Accomplishment Report format/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Generate PDF" }).hasAttribute("disabled")).toBe(true);
  expect(screen.queryByRole("button", { name: "Submit to Instructor" })).toBeNull();
});

it("does not block weekly report generation when only Monthly DTR is unpublished", async () => {
  const readiness = {
    weekStart: "2026-11-23",
    weekEnd: "2026-11-29",
    dueDay: 7,
    dueDayName: "Sunday",
    autoSubmitEnabled: false,
    classroom: { id: "class-a", name: "Class A" },
    days: [],
    summary: {
      required: 1,
      saved: 1,
      missing: 0,
      open: 0,
      eligible: 1,
      totalMinutes: 60,
      ready: true,
    },
    missingDocumentFormats: ["MONTHLY_DTR"],
    sourceFingerprint: "a".repeat(64),
    report: null,
  };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    success: true,
    data: readiness,
    requestId: "test-request",
  })));

  render(<InternWeeklyComposer {...props} />);

  const generateButton = await screen.findByRole("button", { name: "Generate PDF" });
  expect(generateButton.hasAttribute("disabled")).toBe(false);
  expect(screen.queryByRole("heading", { name: "Weekly Accomplishment Report format not published" })).toBeNull();
});

it("prompts a disconnected Intern to connect Drive when submitting a ready report", async () => {
  const readiness = {
    weekStart: "2026-11-23",
    weekEnd: "2026-11-29",
    dueDay: 7,
    dueDayName: "Sunday",
    autoSubmitEnabled: false,
    classroom: { id: "class-a", name: "Class A" },
    days: [],
    summary: { required: 1, saved: 1, missing: 0, open: 0, eligible: 1, totalMinutes: 60, ready: true },
    missingDocumentFormats: [],
    sourceFingerprint: "a".repeat(64),
    report: {
      id: "weekly-report",
      status: "GENERATED",
      version: 1,
      currentVersionId: "weekly-version",
      formatVersionId: "format-version",
      latestSubmittedVersionId: null,
      feedback: null,
      currentSourceFingerprint: "a".repeat(64),
      file: null,
    },
  };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    success: true,
    data: readiness,
    requestId: "test-request",
  })));

  render(
    <InternWeeklyComposer
      {...props}
      driveStatus={{ enabled: true, email: null, connected: false, reconnect: false, previousAccounts: 0 }}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Submit to Instructor" }));

  expect(await screen.findByRole("heading", { name: "Connect Google Drive to submit" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Connect Google Drive" })).toBeTruthy();
});
