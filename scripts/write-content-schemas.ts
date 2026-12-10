/**
 * Writes the content contract's schemas as standalone files under `schemas/`, from the
 * `dist/content-contract.json` that `npm run build` produced. Run after the build, then commit
 * the result: `tests/standalone-schemas.test.ts` fails when a committed copy differs from what
 * this writes.
 *
 * Deliberately not part of `npm run build`. CI builds before it tests, so a build that rewrote
 * the committed copies would make that drift test pass against a file it had just overwritten.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { standaloneSchemaFiles } from "../src/standalone-schemas.js";
import type { ContentContractPackage } from "../src/types.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "dist", "content-contract.json"), "utf8")) as ContentContractPackage;
for (const file of standaloneSchemaFiles(pkg)) {
  const target = join(root, file.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, file.text, "utf8");
  console.log(`wrote ${file.path} — engine ${pkg.engineVersion}`);
}
