import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "my-next-app",
    entrypoint: "vinext/server/fetch-handler",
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
      FILES: bindings.r2({ name: "tracktern-files-local" }),
      DB: bindings.d1({
        id: "9f06293e-f921-4ded-a431-7a383d7e312f",
        name: "tracktern-dev",
        dev: { remote: true },
      }),
    },
  }),
});
