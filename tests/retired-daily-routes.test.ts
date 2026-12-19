import { describe, expect, it } from "vitest";
import { POST as reviewDailyReport } from "../src/app/api/v1/accomplishments/[reportId]/review/route";
import { POST as submitDailyReport } from "../src/app/api/v1/intern/accomplishments/[reportId]/submit/route";
import { POST as unsubmitDailyReport } from "../src/app/api/v1/intern/accomplishments/[reportId]/unsubmit/route";

describe("retired daily submission routes", () => {
  it.each([
    ["submit", submitDailyReport],
    ["unsubmit", unsubmitDailyReport],
    ["review", reviewDailyReport],
  ])("returns a stable retirement response for the old daily %s endpoint", async (_name, route) => {
    const request = new Request("https://ternskool.example/api/v1/retired-daily-action", {
      method: "POST",
    });
    const response = await route(request);
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({
      success: false,
      error: { code: "DAILY_SUBMISSION_RETIRED" },
    });
  });
});
