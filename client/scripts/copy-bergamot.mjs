/**
 * Copies the Bergamot engine (JS glue + WASM) into public/ so it is served
 * from the app's own origin. The translator spawns a classic worker that calls
 * importScripts() and locates the .wasm next to itself, which bundlers cannot
 * handle from node_modules — a plain static copy is the reliable path.
 */
import { cp, mkdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const clientRoot = dirname(here);
const target = join(clientRoot, "public", "bergamot");

let entry;

try {
  entry = require.resolve("@browsermt/bergamot-translator/translator.js");
} catch {
  console.warn("[bergamot] @browsermt/bergamot-translator is not installed, skipping asset copy");
  process.exit(0);
}

const packageRoot = dirname(entry);

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(entry, join(target, "translator.js"));
await cp(join(packageRoot, "worker"), join(target, "worker"), { recursive: true });

console.log("[bergamot] engine assets copied to public/bergamot");
