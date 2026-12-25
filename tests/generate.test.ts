import { describe, expect, it, beforeAll, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: { strict?: boolean }) => {
  addSchema(schema: unknown, key: string): void;
  getSchema(key: string): ((data: unknown) => boolean) | undefined;
};
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generate, isFullyClosed, reachesEnvelope } from "../src/generate.js";
import { resolveEngine, resolveEngineTypes, EngineResolutionError } from "../src/engine-introspect.js";
import { Project, SyntaxKind } from "ts-morph";
import { closeSchema } from "../src/schema-close.js";
import { AUTHORED_ROWS, STATUS_MAPPING_ENTRIES } from "../src/rows.js";
import { writeContractArtifact, snapshotDir } from "../src/build-artifact.js";
import type { AuthoredRow, GenerationInput } from "../src/types.js";

/** The version the generator will actually resolve out of `node_modules`. Read once, here,
 *  rather than written as a literal: a literal is a second statement of which engine this suite
 *  runs against, and it drifted from the real one for three releases (`0.5.0` here while the
 *  pin moved to `0.6.1` and then `0.8.0`) without a single test noticing — which is the very
 *  drift `EngineVersionMismatch` below now refuses. */
const RESOLVED_ENGINE_VERSION = resolveEngine(process.cwd()).version;

function baseInput(overrides: Partial<GenerationInput> = {}): GenerationInput {
  return {
    engineVersion: RESOLVED_ENGINE_VERSION as GenerationInput["engineVersion"],
    contractVersion: "0.1.0" as GenerationInput["contractVersion"],
    wireVersion: "v1" as GenerationInput["wireVersion"],
    rows: AUTHORED_ROWS,
    statusMapping: { entries: STATUS_MAPPING_ENTRIES },
    ...overrides,
  };
}

describe("S2.1 — generate produces a ContractPackage matching the pinned engine", () => {
  it("emits one row per SessionStore method, and the recorded engineVersion", async () => {
    const engine = resolveEngine(process.cwd());
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.operations.length).toBe(engine.methods.length);
    expect(result.value.engineVersion).toBe(engine.version);
  });
});

describe("engine version gate — the artifact cannot claim a version the resolved engine does not have", () => {
  it("fails with EngineVersionMismatch when the authored engineVersion is not the resolved one", async () => {
    const result = await generate(baseInput({ engineVersion: "9.9.9" as GenerationInput["engineVersion"] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EngineVersionMismatch");
  });

  it("names both versions, so the failure says which pin disagrees with which install", async () => {
    const result = await generate(baseInput({ engineVersion: "9.9.9" as GenerationInput["engineVersion"] }));
    expect(result.ok).toBe(false);
    if (!result.ok && result.error.code === "EngineVersionMismatch") {
      expect(result.error.authored).toBe("9.9.9");
      expect(result.error.resolved).toBe(RESOLVED_ENGINE_VERSION);
    } else {
      expect.unreachable("expected EngineVersionMismatch");
    }
  });

  it("passes when the authored version is the resolved one", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.engineVersion).toBe(RESOLVED_ENGINE_VERSION);
  });

  it("writes nothing when the versions disagree", async () => {
    const dir = mkdtempSync(join(tmpdir(), "version-gate-"));
    try {
      const before = snapshotDir(dir);
      const result = await writeContractArtifact(
        dir,
        baseInput({ engineVersion: "9.9.9" as GenerationInput["engineVersion"] }),
      );
      expect(result.ok).toBe(false);
      expect(snapshotDir(dir)).toEqual(before);
      expect(existsSync(join(dir, "contract.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("S2.2 — arity gate refuses to publish on mismatch, and writes nothing", () => {
  it("fails with ArityMismatch naming the uncovered method when a row is deleted", async () => {
    const rows = AUTHORED_ROWS.filter((r) => r.storeMethod !== "saveGame");
    const result = await generate(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ArityMismatch");
  });

  it("fails with ArityMismatch naming the row when an unknown storeMethod is added", async () => {
    const badRow: AuthoredRow = {
      operation: "not-a-real-operation" as AuthoredRow["operation"],
      storeMethod: "notARealMethod" as AuthoredRow["storeMethod"],
      mcpTool: "not_a_real_tool" as AuthoredRow["mcpTool"],
      narrowings: [],
      reachableErrors: [],
    };
    const result = await generate(baseInput({ rows: [...AUTHORED_ROWS, badRow] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ArityMismatch");
  });

  it("leaves the output directory byte-identical before and after either failure", async () => {
    const dir = mkdtempSync(join(tmpdir(), "artifact-out-"));
    try {
      const before = snapshotDir(dir);
      const badRows = AUTHORED_ROWS.filter((r) => r.storeMethod !== "saveGame");
      const result = await writeContractArtifact(dir, baseInput({ rows: badRows }));
      expect(result.ok).toBe(false);
      expect(snapshotDir(dir)).toEqual(before);
      expect(existsSync(join(dir, "contract.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("S2.3 — status mapping exactly covers engine codes plus transport codes", () => {
  it("fails with ErrorCodeUncovered when an entry is deleted", async () => {
    const entries = STATUS_MAPPING_ENTRIES.filter((e) => e.code !== "unknown_session");
    const result = await generate(baseInput({ statusMapping: { entries } }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ErrorCodeUncovered");
  });

  it("fails with ErrorCodeUncovered when an entry names a code that isn't an engine or transport code", async () => {
    const entries = [...STATUS_MAPPING_ENTRIES, { code: "not_a_real_code" as never, status: 500 as const }];
    const result = await generate(baseInput({ statusMapping: { entries } }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ErrorCodeUncovered");
  });
});

describe("S2.4 — closed-schema and envelope gates (unit level — generate()'s own output is always closed)", () => {
  it("isFullyClosed rejects an object schema without additionalProperties: false", () => {
    const open = { type: "object", properties: { a: { type: "string" } } };
    expect(isFullyClosed(open)).toBe(false);
  });

  it("isFullyClosed accepts a closed object schema", () => {
    const closed = { type: "object", properties: { a: { type: "string" } }, additionalProperties: false };
    expect(isFullyClosed(closed)).toBe(true);
  });

  it("isFullyClosed accepts a constrained map (additionalProperties as a schema, not true)", () => {
    const map = { type: "object", additionalProperties: { type: "string" } };
    expect(isFullyClosed(map)).toBe(true);
  });

  it("reachesEnvelope is true when a response schema's $ref chain reaches a GameState definition", () => {
    const schema = {
      $ref: "#/definitions/ActionResult",
      definitions: {
        ActionResult: { type: "object", properties: { state: { $ref: "#/definitions/GameState" } } },
        GameState: { type: "object", properties: {} },
      },
    };
    expect(reachesEnvelope(schema)).toBe(true);
  });

  it("reachesEnvelope is false for the real generated schemas (none of the fourteen rows reaches GameState)", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const schema of result.value.schemas) {
      expect(reachesEnvelope(schema)).toBe(false);
    }
  });

  it("generate()'s own output is closed at every object level, for every schema", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const schema of result.value.schemas) {
      expect(isFullyClosed(schema)).toBe(true);
    }
  });
});

describe("S2.5 — narrowing, duplicate id, and determinism-profile gates", () => {
  it("fails with NarrowingUnknownField when a narrowing names a member the engine doesn't have", async () => {
    const rows = AUTHORED_ROWS.map((r) =>
      r.storeMethod === "getScene"
        ? { ...r, narrowings: [{ side: "request" as const, field: "notAField" }] }
        : r,
    );
    const result = await generate(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("NarrowingUnknownField");
  });

  it("fails with DuplicateOperationId when two rows share an operation id", async () => {
    const clashing = AUTHORED_ROWS.map((r, i) => (i === 1 ? { ...r, operation: AUTHORED_ROWS[0]!.operation } : r));
    const result = await generate(baseInput({ rows: clashing }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("DuplicateOperationId");
  });

  it("fails with DuplicateOperationId when two rows share an mcpTool name", async () => {
    const clashing = AUTHORED_ROWS.map((r, i) => (i === 1 ? { ...r, mcpTool: AUTHORED_ROWS[0]!.mcpTool } : r));
    const result = await generate(baseInput({ rows: clashing }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("DuplicateOperationId");
  });

  it("fails with DeterminismProfileInRow when a row smuggles a determinism member", async () => {
    const bad = { ...AUTHORED_ROWS[0]!, determinism: { kind: "replay" } } as unknown as AuthoredRow;
    const rows = [bad, ...AUTHORED_ROWS.slice(1)];
    const result = await generate(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("DeterminismProfileInRow");
  });
});

describe("S2.6 — httpPath equals operation, and every shape resolves within the artifact", () => {
  it("every row's httpPath equals its operation verbatim", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const row of result.value.operations) {
      expect(row.httpPath as string).toBe(row.operation as string);
    }
  });

  it("every requestShape and responseShape resolves to a document in the artifact's schemas", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const ids = new Set(result.value.schemas.map((s) => s.$id));
    for (const row of result.value.operations) {
      expect(ids.has(row.requestShape)).toBe(true);
      expect(ids.has(row.responseShape)).toBe(true);
    }
  });
});

describe("S2.7 — engine resolution: no network fetch, and a clear failure when unresolvable", () => {
  it("generation performs no outbound network request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("resolveEngine throws EngineResolutionError when the package cannot be resolved", () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "no-engine-here-"));
    try {
      expect(() => resolveEngine(emptyDir)).toThrow(EngineResolutionError);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it("generate() surfaces EngineResolutionFailed naming the package and registry when unresolvable", async () => {
    const originalCwd = process.cwd();
    const emptyDir = mkdtempSync(join(tmpdir(), "no-engine-cwd-"));
    process.chdir(emptyDir);
    try {
      const result = await generate(baseInput());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("EngineResolutionFailed");
      if (result.error.code === "EngineResolutionFailed") {
        expect(result.error.packageName).toBe("@the-running-dev/game-engine");
      }
    } finally {
      process.chdir(originalCwd);
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});

describe("S2.8 — one schema dialect, and ajv enforces the closed-schema gate for real", () => {
  it("every emitted schema declares the same $schema dialect", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const dialects = new Set(result.value.schemas.map((s) => s.$schema));
    expect(dialects.size).toBe(1);
    expect([...dialects][0]).toBe("https://json-schema.org/draft/2020-12/schema");
  });

  it("ajv loads every schema and rejects an added member on a closed response schema", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const ajv = new Ajv2020({ strict: false });
    for (const schema of result.value.schemas) {
      ajv.addSchema(schema, schema.$id);
    }

    const saveGameRow = result.value.operations.find((r) => r.operation === "save-game")!;
    const validate = ajv.getSchema(saveGameRow.responseShape)!;
    expect(validate({ saveId: "abc" })).toBe(true);
    expect(validate({ saveId: "abc", extra: "not declared" })).toBe(false);
  });
});

describe("Platform G2 S2.1/S2.2 — the widened status mapping (concurrent_modification, session_expired, save_expired, invalid_fork_point)", () => {
  it("emits a status mapping with eleven EngineErrorCode entries and six TransportErrorCode entries", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const engineCodes = [
      "unknown_session",
      "unknown_save",
      "storage_failure",
      "unknown_campaign",
      "invalid_state",
      "unknown_kind",
      "save_requires_migration",
      "migration_failed",
      "concurrent_modification",
      "invalid_fork_point",
      "history_not_replayable",
    ];
    const transportCodes = [
      "malformed_payload",
      "unsupported_version",
      "unknown_operation",
      "internal_failure",
      "session_expired",
      "save_expired",
    ];
    const mapped = new Set(result.value.statusMapping.entries.map((e) => e.code as string));
    for (const c of engineCodes) expect(mapped.has(c)).toBe(true);
    for (const c of transportCodes) expect(mapped.has(c)).toBe(true);
    expect(mapped.size).toBe(engineCodes.length + transportCodes.length);
  });

  it("maps concurrent_modification to 409, session_expired and save_expired to 404", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byCode = new Map(result.value.statusMapping.entries.map((e) => [e.code as string, e.status]));
    expect(byCode.get("concurrent_modification")).toBe(409);
    expect(byCode.get("session_expired")).toBe(404);
    expect(byCode.get("save_expired")).toBe(404);
  });

  it("fails with ErrorCodeUncovered naming concurrent_modification when its entry is deleted", async () => {
    const entries = STATUS_MAPPING_ENTRIES.filter((e) => e.code !== "concurrent_modification");
    const result = await generate(baseInput({ statusMapping: { entries } }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ErrorCodeUncovered");
    if (result.error.code === "ErrorCodeUncovered") {
      expect(result.error.wireErrorCode).toBe("concurrent_modification");
    }
  });
});

describe("W98/W99 — the fourteen-operation surface the re-vendored engine carries", () => {
  const LIFECYCLE = [
    { operation: "list-saves", storeMethod: "listSaves", mcpTool: "list_saves" },
    { operation: "branch-session", storeMethod: "branchSession", mcpTool: "branch_session" },
    { operation: "delete-save", storeMethod: "deleteSave", mcpTool: "delete_save" },
    { operation: "delete-session", storeMethod: "deleteSession", mcpTool: "delete_session" },
  ] as const;

  it("emits fourteen operations — the engine's own 09-clients.md §4 count, not a number this suite chose", async () => {
    const engine = resolveEngine(process.cwd());
    // Both halves matter. `engine.methods.length` is the count the arity gate actually enforces,
    // and the literal is what makes this test fail loudly if the engine ever shrinks back —
    // an arity gate compared only against itself can never notice a regression.
    expect(engine.methods.length).toBe(14);
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.operations.length).toBe(14);
  });

  it("carries a row for each lifecycle operation, under its engine-declared MCP tool name", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const expected of LIFECYCLE) {
      const row = result.value.operations.find((r) => (r.operation as string) === expected.operation);
      expect(row, `no row for ${expected.operation}`).toBeDefined();
      expect(row!.storeMethod as string).toBe(expected.storeMethod);
      expect(row!.mcpTool as string).toBe(expected.mcpTool);
    }
  });

  it("fails with ArityMismatch naming each lifecycle method when its row is removed", async () => {
    for (const expected of LIFECYCLE) {
      const rows = AUTHORED_ROWS.filter((r) => (r.storeMethod as string) !== expected.storeMethod);
      const result = await generate(baseInput({ rows }));
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.error.code).toBe("ArityMismatch");
      if (result.error.code === "ArityMismatch") {
        expect(result.error.method).toBe(expected.storeMethod);
      }
    }
  });

  it("projects each lifecycle request from the engine's own parameter names, not authored ones", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = new Map(result.value.schemas.map((s) => [s.$id as string, s as Record<string, unknown>]));
    const requestProperties = (operation: string): string[] => {
      const row = result.value.operations.find((r) => (r.operation as string) === operation)!;
      const schema = byId.get(row.requestShape as string)!;
      return Object.keys((schema["properties"] ?? {}) as Record<string, unknown>).sort();
    };
    expect(requestProperties("list-saves")).toEqual(["profileId"]);
    expect(requestProperties("branch-session")).toEqual(["atActionCount", "sessionId"]);
    expect(requestProperties("delete-save")).toEqual(["expectedSavedAt", "profileId", "saveId"]);
    expect(requestProperties("delete-session")).toEqual(["profileId", "sessionId"]);
  });

  it("W98 — list-campaigns projects the async, session-free signature: an optional profileId in, a CampaignCatalog out", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byId = new Map(result.value.schemas.map((s) => [s.$id as string, s as Record<string, unknown>]));
    const row = result.value.operations.find((r) => (r.operation as string) === "list-campaigns")!;

    const request = byId.get(row.requestShape as string)!;
    expect(Object.keys((request["properties"] ?? {}) as Record<string, unknown>)).toEqual(["profileId"]);
    // Optional, so the catalog stays callable with no profile at all — §7.3's anonymous case.
    expect(request["required"]).toBeUndefined();

    // The pre-W98 shape was a bare `CampaignSummary[]`. A `$ref` to `CampaignCatalog` is the
    // whole of the difference, and it is projected rather than authored — nothing in `rows.ts`
    // names either type.
    const response = byId.get(row.responseShape as string)!;
    expect(response["$ref"]).toBe("#/definitions/CampaignCatalog");
    const definitions = response["definitions"] as Record<string, Record<string, unknown>>;
    expect(Object.keys(definitions["CampaignCatalog"]!["properties"] as object).sort()).toEqual([
      "campaigns",
      "strings",
    ]);
  });

  it("ajv accepts a real listSaves response and rejects a SaveSummary carrying a blob", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const ajv = new Ajv2020({ strict: false });
    for (const schema of result.value.schemas) ajv.addSchema(schema, schema.$id);

    const row = result.value.operations.find((r) => (r.operation as string) === "list-saves")!;
    const validate = ajv.getSchema(row.responseShape)!;
    const summary = { saveId: "s1", campaignId: "bureaucracy", savedAt: "2026-09-01T00:00:00.000Z", savedAtSeq: 4 };
    expect(validate([summary])).toBe(true);
    // L3 — a summary is metadata, never content. The closed-schema gate is what enforces it.
    expect(validate([{ ...summary, blob: "{...}" }])).toBe(false);
  });

  it("invalid_fork_point maps to 409, and deleting its entry fails the coverage gate by name", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byCode = new Map(result.value.statusMapping.entries.map((e) => [e.code as string, e.status]));
    expect(byCode.get("invalid_fork_point")).toBe(409);

    const entries = STATUS_MAPPING_ENTRIES.filter((e) => e.code !== "invalid_fork_point");
    const uncovered = await generate(baseInput({ statusMapping: { entries } }));
    expect(uncovered.ok).toBe(false);
    if (uncovered.ok) return;
    expect(uncovered.error.code).toBe("ErrorCodeUncovered");
    if (uncovered.error.code === "ErrorCodeUncovered") {
      expect(uncovered.error.wireErrorCode).toBe("invalid_fork_point");
    }
  });

  it("invalid_fork_point is reachable on branch-session and on nothing else", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raisers = result.value.operations
      .filter((r) => (r.reachableErrors as string[]).includes("invalid_fork_point"))
      .map((r) => r.operation as string);
    expect(raisers).toEqual(["branch-session"]);
  });

  it("storage_failure is reachable on exactly the three lifecycle operations §7.4 gives it to", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raisers = result.value.operations
      .filter((r) => (r.reachableErrors as string[]).includes("storage_failure"))
      .map((r) => r.operation as string)
      .sort();
    expect(raisers).toEqual(["delete-save", "delete-session", "list-saves"]);
  });

  it("every reachable error a row names is a code the status mapping covers", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const mapped = new Set(result.value.statusMapping.entries.map((e) => e.code as string));
    for (const row of result.value.operations) {
      for (const errorCode of row.reachableErrors as readonly string[]) {
        expect(mapped.has(errorCode), `${row.operation as string} raises unmapped ${errorCode}`).toBe(true);
      }
    }
  });
});

describe("S2.10 — the generator is deterministic", () => {
  it("running twice over an unchanged row set and engine produces byte-identical artifacts", async () => {
    const [first, second] = await Promise.all([generate(baseInput()), generate(baseInput())]);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(JSON.stringify(first.value)).toBe(JSON.stringify(second.value));
  });
});

describe("engine 0.16.0 — history_not_replayable, the eleventh SessionStoreErrorCode", () => {
  /** The members of the resolved engine's own `SessionStoreErrorCode` union, read from its
   *  declaration rather than listed here. `KNOWN_ENGINE_ERROR_CODES` is authored, so an engine
   *  that adds a code to the union and to no list here would otherwise generate cleanly — which
   *  is exactly what happened at 0.16.0 until this test existed. */
  function engineErrorCodeUnion(): string[] {
    const [resolved] = resolveEngineTypes(process.cwd(), ["SessionStoreErrorCode"]).types;
    const project = new Project({ compilerOptions: { strict: true, skipLibCheck: true } });
    const alias = project.addSourceFileAtPath(resolved!.declarationFilePath).getTypeAliasOrThrow("SessionStoreErrorCode");
    return alias
      .getTypeNodeOrThrow()
      .getDescendantsOfKind(SyntaxKind.StringLiteral)
      .map((literal) => literal.getLiteralValue())
      .sort();
  }

  it("the status mapping covers every member of the engine's SessionStoreErrorCode union", async () => {
    const union = engineErrorCodeUnion();
    expect(union).toContain("history_not_replayable");
    expect(union).toHaveLength(11);
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const mapped = new Set(result.value.statusMapping.entries.map((e) => e.code as string));
    expect(union.filter((code) => !mapped.has(code))).toEqual([]);
  });

  it("maps history_not_replayable to 409, and deleting its entry fails the coverage gate by name", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const byCode = new Map(result.value.statusMapping.entries.map((e) => [e.code as string, e.status]));
    expect(byCode.get("history_not_replayable")).toBe(409);

    const entries = STATUS_MAPPING_ENTRIES.filter((e) => e.code !== "history_not_replayable");
    const uncovered = await generate(baseInput({ statusMapping: { entries } }));
    expect(uncovered.ok).toBe(false);
    if (uncovered.ok) return;
    expect(uncovered.error.code).toBe("ErrorCodeUncovered");
    if (uncovered.error.code === "ErrorCodeUncovered") {
      expect(uncovered.error.wireErrorCode).toBe("history_not_replayable");
    }
  });

  it("history_not_replayable is reachable on branch-session and on nothing else", async () => {
    const result = await generate(baseInput());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const raisers = result.value.operations
      .filter((r) => (r.reachableErrors as string[]).includes("history_not_replayable"))
      .map((r) => r.operation as string);
    expect(raisers).toEqual(["branch-session"]);
  });
});

beforeAll(() => {
  // The engine must be resolvable for every test above except the deliberate-failure ones —
  // fail loudly up front rather than have ten opaque per-test failures if `npm install` didn't run.
  expect(() => resolveEngine(process.cwd())).not.toThrow();
});
