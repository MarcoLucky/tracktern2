import { defineConfig } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const devVarsPath = fileURLToPath(new URL("./.dev.vars", import.meta.url));
const healthTokenLine = existsSync(devVarsPath)
  ? readFileSync(devVarsPath, "utf8").split(/\r?\n/).find((line) => /^\s*(?:export\s+)?HEALTH_CHECK_TOKEN\s*=/.test(line))
  : undefined;
const healthCheckToken = healthTokenLine
  ? healthTokenLine.slice(healthTokenLine.indexOf("=") + 1).trim().replace(/^(['"])(.*)\1$/, "$2")
  : "ternskool-browser-test-health-token-000000000000";

process.env.HEALTH_CHECK_TOKEN = healthCheckToken;

export default defineConfig({
  testDir: "./tests/browser",
  workers: process.env.CI ? 1 : undefined,
  use: { baseURL: "http://127.0.0.1:41739", browserName: "chromium" },
  webServer: {
    command: "npm run start -- --host 127.0.0.1 --port 41739 --strictPort",
    url: "http://127.0.0.1:41739",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      HEALTH_CHECK_TOKEN: healthCheckToken,
      SESSION_JWT_SECRET: "ternskool-browser-test-session-secret-000000000000",
      GOOGLE_CLIENT_ID: "ternskool-browser-test-client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "ternskool-browser-test-google-secret",
      GOOGLE_DRIVE_ENABLED: "false",
      GOOGLE_DRIVE_REDIRECT_URI: "http://localhost:5173/api/v1/intern/drive/callback",
      GOOGLE_DRIVE_CLIENT_ID: "ternskool-browser-test-drive-client.apps.googleusercontent.com",
      GOOGLE_DRIVE_CLIENT_SECRET: "ternskool-browser-test-drive-secret",
      GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      OTP_HMAC_SECRET: "ternskool-browser-test-otp-secret-000000000000",
      RESEND_API_KEY: "ternskool-browser-test-resend-key",
      RESEND_FROM_EMAIL: "Test <no-reply@example.invalid>",
    },
  },
});
