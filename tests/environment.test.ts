import { describe, expect, it } from "vitest";
import { validateEnvironment } from "../src/server/environment";

describe("runtime environment validation", () => {
  const validEnvironment = {
    APP_ENV: "local",
    APP_TIMEZONE: "Asia/Manila",
    HEALTH_CHECK_TOKEN: "local-health-token-that-is-at-least-32-chars",
    AUTH_SECRET: "local-session-secret-that-is-at-least-32-characters",
    OTP_HMAC_SECRET: "local-otp-hmac-secret-that-is-at-least-32-characters",
    RESEND_API_KEY: "local-resend-api-key",
    RESEND_FROM_EMAIL: "sender@example.invalid",
    DB: {},
    FILES: {},
    AUTH_RATE_LIMITER: {},
    OTP_RATE_LIMITER: {},
    QDTR_RATE_LIMITER: {},
    FILES_RATE_LIMITER: {},
  };

  it("accepts configured environment values and bindings", () => {
    expect(validateEnvironment(validEnvironment)).toEqual([]);
  });

  it("reports invalid environment names, timezones, secrets, and bindings", () => {
    expect(validateEnvironment({
      APP_ENV: "unknown",
      APP_TIMEZONE: "Not/A-Timezone",
      HEALTH_CHECK_TOKEN: "short",
      AUTH_SECRET: "short",
      OTP_HMAC_SECRET: "short",
      RESEND_API_KEY: undefined,
      DB: undefined,
      FILES: undefined,
      AUTH_RATE_LIMITER: undefined,
      OTP_RATE_LIMITER: undefined,
      QDTR_RATE_LIMITER: undefined,
      FILES_RATE_LIMITER: undefined,
    })).toEqual([
      "APP_ENV", "APP_TIMEZONE", "HEALTH_CHECK_TOKEN", "AUTH_SECRET",
      "OTP_HMAC_SECRET", "RESEND_API_KEY",
      "RESEND_FROM_EMAIL",
      "DB", "FILES", "AUTH_RATE_LIMITER", "OTP_RATE_LIMITER", "QDTR_RATE_LIMITER", "FILES_RATE_LIMITER",
    ]);
  });

  it("requires complete Google OAuth configuration and an allow-listed callback path", () => {
    expect(validateEnvironment({
      ...validEnvironment,
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      GOOGLE_CALLBACK_URL: "http://localhost:5173/api/v1/auth/google/callback",
    })).toEqual([]);
    expect(validateEnvironment({
      ...validEnvironment,
      GOOGLE_CLIENT_ID: "google-client-id",
    })).toEqual(expect.arrayContaining(["GOOGLE_CLIENT_SECRET", "GOOGLE_CALLBACK_URL"]));
    expect(validateEnvironment({
      ...validEnvironment,
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      GOOGLE_CALLBACK_URL: "https://tracktern.example/unsafe-callback",
    })).toContain("GOOGLE_CALLBACK_URL");
  });
});
