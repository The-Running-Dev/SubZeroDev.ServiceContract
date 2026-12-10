/**
 * The committed standalone schemas (`schemas/`) are the ones an author's `$schema` points at,
 * so they are tested as files read from disk, not as the in-memory package they were cut from.
 *
 * Needs `dist/content-contract.json`, which `npm run build` writes — CI builds before it tests,
 * as `publish.test.ts` also assumes.
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { standaloneSchemaFiles } from "../src/standalone-schemas.js";
import type { ContentContractPackage } from "../src/types.js";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: { strict?: boolean; allErrors?: boolean }) => {
  compile(schema: unknown): ((data: unknown) => boolean) & { errors?: unknown };
};

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CAMPAIGN = "schemas/content-contract/v2/campaign.json";
const MANIFEST = "schemas/content-contract/v2/manifest.json";

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8"));
}

function builtPackage(): ContentContractPackage {
  const path = join(ROOT, "dist", "content-contract.json");
  expect(existsSync(path), "run `npm run build` first").toBe(true);
  return readJson(path) as ContentContractPackage;
}

function compileCommitted(path: string) {
  return new Ajv2020({ strict: false, allErrors: true }).compile(readJson(join(ROOT, path)));
}

/** The engine's own published campaign, through its package subpath export. */
function hollowMoon(): Record<string, unknown> {
  return readJson(require.resolve("@the-running-dev/game-engine/campaigns/hollow-moon.campaign.json")) as Record<
    string,
    unknown
  >;
}

describe("standalone content schemas — committed copies match the build", () => {
  it("writes exactly the manifest and campaign schemas, each at the path its $id names", () => {
    const files = standaloneSchemaFiles(builtPackage());
    expect(files.map((f) => f.path)).toEqual([MANIFEST, CAMPAIGN]);
    for (const file of files) {
      const parsed = JSON.parse(file.text) as { $id: string };
      expect(parsed.$id).toBe(`https://contracts.subzerodev.dev/${file.path.replace(/^schemas\//, "")}`);
    }
  });

  it("every committed file is byte-identical to what `npm run schemas` writes from this build", () => {
    for (const file of standaloneSchemaFiles(builtPackage())) {
      const committed = join(ROOT, file.path);
      expect(existsSync(committed), `${file.path} is missing: run \`npm run schemas\` and commit it`).toBe(true);
      expect(
        readFileSync(committed, "utf8"),
        `${file.path} differs from the build: run \`npm run build && npm run schemas\` and commit it`,
      ).toBe(file.text);
    }
  });

  it("says which engine version it was generated from, without changing what it validates", () => {
    const pkg = builtPackage();
    for (const path of [MANIFEST, CAMPAIGN]) {
      const committed = readJson(join(ROOT, path)) as Record<string, unknown>;
      expect(committed.$comment).toContain(`@the-running-dev/game-engine ${pkg.engineVersion}`);
      const { $comment: _comment, ...shape } = committed;
      expect(pkg.schemas).toContainEqual(shape);
    }
  });

  it("refuses an $id outside the schema host or with a relative segment", () => {
    const pkg = builtPackage();
    const withId = ($id: string) =>
      ({ ...pkg, schemas: [{ ...pkg.schemas[0], $id }] }) as unknown as ContentContractPackage;
    expect(() => standaloneSchemaFiles(withId("https://elsewhere.example/v2/campaign.json"))).toThrow(/not a \.json path/);
    expect(() => standaloneSchemaFiles(withId("https://contracts.subzerodev.dev/../campaign.json"))).toThrow(/relative/);
  });
});

describe("standalone content schemas — an author's campaign file, accepted and refused", () => {
  it("accepts the engine's published Hollow Moon campaign", () => {
    const validate = compileCommitted(CAMPAIGN);
    const ok = validate(hollowMoon());
    expect(validate.errors ?? null).toBeNull();
    expect(ok).toBe(true);
  });

  it("refuses campaign files the engine's portable format rules out", () => {
    const validate = compileCommitted(CAMPAIGN);
    const good = hollowMoon();
    const campaign = good.campaign as Record<string, unknown>;
    const { id: _id, ...campaignWithoutId } = campaign;
    const { strings: _strings, ...withoutStrings } = good;
    const refused: Record<string, unknown>[] = [
      { ...good, formatVersion: 1 },
      { ...good, campaign: campaignWithoutId },
      { ...good, campaign: { ...campaign, kindId: "not-a-kind" } },
      { ...good, campaign: { ...campaign, content: { totally: "not a story graph" } } },
      { ...good, unexpected: true },
      withoutStrings,
    ];
    expect(refused.map((doc) => validate(doc))).toEqual(refused.map(() => false));
  });

  it("the committed manifest schema compiles and refuses a wrong formatVersion", () => {
    const validate = compileCommitted(MANIFEST);
    const manifest = {
      formatVersion: 2,
      campaigns: [{ file: "x.json", id: "x", version: "1.0.0", digest: "sha-256:abc" }],
      resolution: "sha-256:def",
    };
    expect(validate(manifest)).toBe(true);
    expect(validate({ ...manifest, formatVersion: 1 })).toBe(false);
  });
});
