import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatTime } from "../src/shared/date-format";

describe("shared date formatting", () => {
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
