import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/browser",
  use: { baseURL: "http://127.0.0.1:41739", browserName: "chromium" },
  webServer: {
    command: "npm run start -- --host 127.0.0.1 --port 41739 --strictPort",
    url: "http://127.0.0.1:41739",
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      HEALTH_CHECK_TOKEN: "tracktern-browser-test-health-token-000000000000",
      SESSION_JWT_SECRET: "tracktern-browser-test-session-secret-000000000000",
      GOOGLE_CLIENT_ID: "tracktern-browser-test-client.apps.googleusercontent.com",
      GOOGLE_CLIENT_SECRET: "tracktern-browser-test-google-secret",
    },
  },
});
