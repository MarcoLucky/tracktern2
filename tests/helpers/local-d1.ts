import { readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";

export async function createLocalBindings() {
  const platform = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.jsonc",
    persist: false,
    remoteBindings: false,
  });
  const migration = await readFile(new URL("../../migrations/0000_wooden_solo.sql", import.meta.url), "utf8");
  const seed = await readFile(new URL("../../scripts/seed-local.sql", import.meta.url), "utf8");
  for (const statement of migration.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean)) {
    await platform.env.DB.prepare(statement).run();
  }
  for (const statement of seed.split(";").map((part) => part.trim()).filter(Boolean)) {
    await platform.env.DB.prepare(statement).run();
  }
  return platform;
}
