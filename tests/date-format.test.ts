import { describe, expect, it } from "vitest";
import { formatAccomplishmentPdfFileName, formatDate, formatDateTime, formatMonthlyDtrFileName, formatTime } from "../src/shared/date-format";

describe("shared date formatting", () => {
  it("formats accomplishment PDF names from the first and last saved entry dates", () => {
    expect(formatAccomplishmentPdfFileName("2026-11-23", "2026-11-26")).toBe("Weekly Accomplishment Report - Nov,23-26, 2026.pdf");
    expect(formatAccomplishmentPdfFileName("2026-11-30", "2026-12-02")).toBe("Weekly Accomplishment Report - Nov 30-Dec 2, 2026.pdf");
  });

  it("formats Monthly DTR downloads with the month name and year", () => {
    expect(formatMonthlyDtrFileName("2026-11")).toBe("November 2026 - Monthly DTR.pdf");
  });

  it("formats date-only and timestamp values consistently in the campus timezone", () => {
    expect(formatDate("2026-11-19")).toBe("Nov 19, 2026");
    expect(formatDate("2026-11-18T16:30:00.000Z")).toBe("Nov 19, 2026");
    expect(formatTime("2026-11-18T21:00:00.000Z")).toBe("5:00 AM");
    expect(formatDateTime("2026-11-18T21:00:00.000Z")).toBe("Nov 19, 2026, 5:00 AM");
  });

  it("uses the supplied fallback for missing timestamps", () => {
    expect(formatDateTime(null)).toBe("Not submitted");
    expect(formatDateTime(null, "Not available")).toBe("Not available");
  });
});
