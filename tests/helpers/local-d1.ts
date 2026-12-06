import { readFile, readdir } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";

export async function createLocalBindings(options: { throughMigration?: string } = {}) {
  const platform = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.jsonc",
    persist: false,
    remoteBindings: false,
  });
  const seed = await readFile(new URL("../../scripts/seed-local.sql", import.meta.url), "utf8");
  const migrationDirectory = new URL("../../migrations/", import.meta.url);
  for (const file of (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql")).sort()) {
    if (options.throughMigration && file > options.throughMigration) break;
    const migration = await readFile(new URL(file, migrationDirectory), "utf8");
    for (const statement of migration.split("--> statement-breakpoint").map((part) => part.trim()).filter(Boolean)) {
      await platform.env.DB.prepare(statement).run();
    }
  }
  for (const statement of seed.split(";").map((part) => part.trim()).filter(Boolean)) {
    await platform.env.DB.prepare(statement).run();
  }
  return platform;
}
