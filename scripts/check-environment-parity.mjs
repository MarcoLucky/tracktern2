import { URL } from "node:url";
import { readdir, readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);

async function sourceFiles(directory) {
  const entries = await readdir(new URL(directory, root), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const relativePath = `${directory}/${entry.name}`;
    if (entry.isDirectory()) files.push(...await sourceFiles(relativePath));
    else if (/\.(?:ts|tsx|mjs)$/.test(entry.name)) files.push(relativePath);
  }
  return files;
}

const runtimeFiles = [
  ...await sourceFiles("src"),
  "cloudflare.config.ts",
  "scripts/validate-deploy-env.mjs",
];
const runtimeSources = await Promise.all(runtimeFiles.map(async (path) => ({
  path,
  source: await readFile(new URL(path, root), "utf8"),
})));
const configurationPaths = [
  ".env.example",
  ".dev.vars.example",
  ".github/workflows/ci.yml",
  "cloudflare.config.ts",
  "scripts/validate-deploy-env.mjs",
];
const configuration = (await Promise.all(configurationPaths.map((path) => readFile(new URL(path, root), "utf8")))).join("\n");
const processEnvironment = new Set();
const runtimeBindings = new Set();

for (const { source } of runtimeSources) {
  for (const match of source.matchAll(/process\.env(?:\.([A-Z][A-Z0-9_]*)|\[['"]([A-Z][A-Z0-9_]*)['"]\])/g)) {
    processEnvironment.add(match[1] ?? match[2]);
  }
  for (const match of source.matchAll(/(?<!process\.)\benv\.([A-Z][A-Z0-9_]*)/g)) {
    runtimeBindings.add(match[1]);
  }
}

for (const environment of ["STAGING", "PRODUCTION"]) {
  for (const resource of ["D1_ID", "D1_NAME", "FILES_BUCKET", "GOOGLE_CALLBACK_URL", "GOOGLE_DRIVE_ENABLED", "GOOGLE_DRIVE_REDIRECT_URI"]) {
    processEnvironment.add(`TERNSKOOL_${environment}_${resource}`);
  }
}

const cloudflareConfig = await readFile(new URL("cloudflare.config.ts", root), "utf8");
const configuredBindings = new Set(
  [...cloudflareConfig.matchAll(/^\s{8,}([A-Z][A-Z0-9_]*):\s*bindings\./gm)].map((match) => match[1]),
);
const missingEnvironment = [...processEnvironment].filter((name) => !new RegExp(`\\b${name}\\b`).test(configuration));
const missingBindings = [...runtimeBindings].filter((name) => !configuredBindings.has(name));

if (missingEnvironment.length || missingBindings.length) {
  if (missingEnvironment.length) console.error(`Undocumented or unconfigured environment variables: ${missingEnvironment.join(", ")}`);
  if (missingBindings.length) console.error(`Cloudflare bindings missing from cloudflare.config.ts: ${missingBindings.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log(`Environment parity verified: ${processEnvironment.size} variables and ${runtimeBindings.size} bindings.`);
}

