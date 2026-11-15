import { bindings, defineConfig, defineWorker } from "cf/config";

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
      databaseName: "tracktern-local",
      databaseId: "00000000-0000-4000-8000-000000000001",
      filesBucket: "tracktern-local-files",
    };
  }

  const prefix = environment === "staging" ? "TRACKTERN_STAGING" : "TRACKTERN_PRODUCTION";
  const placeholderId = environment === "staging"
    ? "00000000-0000-4000-8000-000000000002"
    : "00000000-0000-4000-8000-000000000003";

  return {
    databaseName: process.env[`${prefix}_D1_NAME`] ?? `tracktern-${environment}-replace-me`,
    databaseId: process.env[`${prefix}_D1_ID`] ?? placeholderId,
    filesBucket: process.env[`${prefix}_FILES_BUCKET`] ?? `tracktern-${environment}-replace-me`,
  };
}

export default defineConfig(({ mode }) => {
  const environment = deploymentEnvironment(mode);
  const resources = environmentResources(environment);

  return {
    worker: defineWorker({
      name: environment === "local" ? "tracktern-local" : `tracktern-${environment}`,
      entrypoint: "./src/worker.ts",
      compatibilityDate: "2026-11-13",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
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
        APP_ENV: bindings.text(environment),
        APP_TIMEZONE: bindings.text(process.env.APP_TIMEZONE ?? "Asia/Manila"),
        HEALTH_CHECK_TOKEN: bindings.secret(),
        SESSION_JWT_SECRET: bindings.secret(),
        GOOGLE_CLIENT_ID: bindings.secret(),
        GOOGLE_CLIENT_SECRET: bindings.secret(),
        RESEND_API_KEY: bindings.secret(),
      },
    }),
  };
});
