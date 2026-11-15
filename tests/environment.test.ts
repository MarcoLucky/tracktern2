import { describe, expect, it } from "vitest";
import { validateEnvironment } from "../src/server/environment";

describe("runtime environment validation", () => {
  const validEnvironment = {
    APP_ENV: "local",
    APP_TIMEZONE: "Asia/Manila",
    HEALTH_CHECK_TOKEN: "local-health-token-that-is-at-least-32-chars",
    DB: {},
    FILES: {},
  };

  it("accepts configured environment values and bindings", () => {
    expect(validateEnvironment(validEnvironment)).toEqual([]);
  });

  it("reports invalid environment names, timezones, secrets, and bindings", () => {
    expect(validateEnvironment({
      APP_ENV: "unknown",
      APP_TIMEZONE: "Not/A-Timezone",
      HEALTH_CHECK_TOKEN: "short",
      DB: undefined,
      FILES: undefined,
    })).toEqual(["APP_ENV", "APP_TIMEZONE", "HEALTH_CHECK_TOKEN", "DB", "FILES"]);
  });
});
