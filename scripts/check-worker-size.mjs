import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { URL, fileURLToPath } from "node:url";

const bundleDirectory = fileURLToPath(new URL("../.cloudflare/output/v1/workers/default/bundle/", import.meta.url));
const maxGzipBytes = 2500 * 1024;
let gzipBytes = 0;
let fileCount = 0;

async function measure(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      await measure(path);
    } else if (entry.isFile()) {
      gzipBytes += gzipSync(await readFile(path)).byteLength;
      fileCount += 1;
    }
  }
}

await measure(bundleDirectory);
if (fileCount === 0) throw new Error(`No Worker bundle files found in ${bundleDirectory}`);

const sizeKiB = (gzipBytes / 1024).toFixed(1);
console.log(`Worker bundle: ${sizeKiB} KiB gzip across ${fileCount} files (project budget: 2500 KiB).`);
if (gzipBytes > maxGzipBytes) {
  console.error("Worker bundle exceeds the 2500 KiB compressed project budget.");
  process.exitCode = 1;
}
