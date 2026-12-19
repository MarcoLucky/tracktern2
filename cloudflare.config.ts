import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

type DeploymentEnvironment = "local" | "staging" | "production";

function deploymentEnvironment(mode: string | undefined): DeploymentEnvironment {
  if (!mode || mode === "development" || mode === "local") return "local";
  if (mode === "staging" || mode === "preview") return "staging";
  if (mode === "production") return "production";
  throw new Error(`Unsupported Cloudflare mode: ${mode}`);
}

function environmentResources(environment: DeploymentEnvironment) {
  if (environment === "local") {
    return {
      databaseName: "ternskool-local",
      databaseId: "00000000-0000-4000-8000-000000000001",
      filesBucket: "ternskool-local-files",
    };
  }

  const prefix = environment === "staging" ? "TERNSKOOL_STAGING" : "TERNSKOOL_PRODUCTION";
  const placeholderId = environment === "staging"
    ? "00000000-0000-4000-8000-000000000002"
    : "00000000-0000-4000-8000-000000000003";

  return {
    databaseName: process.env[`${prefix}_D1_NAME`] ?? `ternskool-${environment}-replace-me`,
    databaseId: process.env[`${prefix}_D1_ID`] ?? placeholderId,
    filesBucket: process.env[`${prefix}_FILES_BUCKET`] ?? `ternskool-${environment}-replace-me`,
  };
}

function googleCallbackUrl(environment: DeploymentEnvironment): string {
  if (environment === "local") {
    return process.env.GOOGLE_CALLBACK_URL
      ?? "http://localhost:5173/api/v1/auth/google/callback";
  }
  const prefix = environment === "staging" ? "TERNSKOOL_STAGING" : "TERNSKOOL_PRODUCTION";
  return process.env[`${prefix}_GOOGLE_CALLBACK_URL`] ?? "";
}

function rateLimitNamespace(environment: DeploymentEnvironment, group: "auth" | "otp" | "qdtr" | "files") {
  const groups = { auth: 1, otp: 2, qdtr: 3, files: 4 };
  const environments = { local: 1, staging: 2, production: 3 };
  return String(environments[environment] * 1000 + groups[group]);
}

export default defineConfig(({ mode }) => {
  const environment = deploymentEnvironment(mode);
  const resources = environmentResources(environment);
  const drivePrefix = environment === "staging" ? "TERNSKOOL_STAGING" : "TERNSKOOL_PRODUCTION";
  const driveRedirect = process.env[`${drivePrefix}_GOOGLE_DRIVE_REDIRECT_URI`] ?? "";
  const driveEnabled = process.env[`${drivePrefix}_GOOGLE_DRIVE_ENABLED`] === "true";
  if (environment !== "local" && driveEnabled && !driveRedirect) throw new Error("Configure the Drive callback before enabling uploads.");

  return {
    worker: defineWorker({
      name: environment === "local" ? "ternskool-local" : `ternskool-${environment}`,
      entrypoint: "./src/worker.ts",
      compatibilityDate: "2026-11-13",
      compatibilityFlags: ["nodejs_compat"],
      previewUrls: false,
      triggers: [triggers.scheduled({ schedule: "* * * * *" })],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: [
          "/api/*",
          "/intern",
          "/intern/*",
          "/instructor",
          "/instructor/*",
          "/login*",
          "/register*",
          "/verify-email*",
          "/forgot-password*",
        ],
      },
      env: {
        ASSETS: bindings.assets(),
        IMAGES: bindings.images(),
        DB: bindings.d1({
          id: resources.databaseId,
          name: resources.databaseName,
          dev: { remote: false },
        }),
        FILES: bindings.r2({ name: resources.filesBucket, dev: { remote: false } }),
        AUTH_RATE_LIMITER: bindings.rateLimit({
          namespace: rateLimitNamespace(environment, "auth"),
          simple: { limit: 5, period: 60 },
        }),
        OTP_RATE_LIMITER: bindings.rateLimit({
          namespace: rateLimitNamespace(environment, "otp"),
          simple: { limit: 3, period: 60 },
        }),
        QDTR_RATE_LIMITER: bindings.rateLimit({
          namespace: rateLimitNamespace(environment, "qdtr"),
          simple: { limit: 10, period: 60 },
        }),
        FILES_RATE_LIMITER: bindings.rateLimit({
          namespace: rateLimitNamespace(environment, "files"),
          simple: { limit: 10, period: 60 },
        }),
        APP_ENV: bindings.text(environment),
        APP_TIMEZONE: bindings.text(process.env.APP_TIMEZONE ?? "Asia/Manila"),
        GOOGLE_CALLBACK_URL: bindings.text(googleCallbackUrl(environment)),
        HEALTH_CHECK_TOKEN: bindings.secret(),
        SESSION_JWT_SECRET: bindings.secret(),
        ...(environment === "local" ? {
          GOOGLE_DRIVE_ENABLED: bindings.secret(),
          GOOGLE_DRIVE_REDIRECT_URI: bindings.secret(),
        } : {
          GOOGLE_DRIVE_ENABLED: bindings.text(driveEnabled ? "true" : "false"),
          GOOGLE_DRIVE_REDIRECT_URI: bindings.text(driveRedirect),
        }),
        ...(environment === "local" || driveRedirect ? {
          GOOGLE_DRIVE_CLIENT_ID: bindings.secret(),
          GOOGLE_DRIVE_CLIENT_SECRET: bindings.secret(),
          GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY: bindings.secret(),
        } : {}),
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        RESEND_API_KEY: bindings.secret(),
        OTP_HMAC_SECRET: bindings.secret(),
        RESEND_FROM_EMAIL: bindings.secret(),
      },
    }),
  };
});
