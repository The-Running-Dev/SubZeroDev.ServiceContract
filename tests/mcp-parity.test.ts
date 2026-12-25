/**
 * MCP parity: one verdict per case from two schemas that must agree.
 *
 * The engine ships its own MCP tool descriptors (`@the-running-dev/game-engine/mcp/tools.json`,
 * since `0.19.0`): fourteen inline, object-rooted input schemas. This repository projects its own
 * request schemas from `SessionStore`'s declarations, root `$ref` and all, because Platform's
 * `createSession` binding depends on that shape. The engine's local MCP server design (decision
 * M6) keeps both and makes parity a test here rather than a shared file — this one.
 *
 * Every case below is authored, not derived from either schema: a corpus generated from one side
 * could only ever agree with it. Each states the verdict it expects, and both sides must return
 * that verdict. A case where they disagree with each other fails whichever side is wrong, so the
 * corpus names the drift rather than only detecting it.
 */
import { describe, expect, it, beforeAll } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { generate } from "../src/generate.js";
import { resolveEngine } from "../src/engine-introspect.js";
import { AUTHORED_ROWS, STATUS_MAPPING_ENTRIES } from "../src/rows.js";
import type { GenerationInput } from "../src/types.js";

const require = createRequire(import.meta.url);
type Validator = ((data: unknown) => boolean) & { errors?: unknown };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: { strict?: boolean }) => {
  addSchema(schema: unknown, key: string): void;
  getSchema(key: string): Validator | undefined;
  compile(schema: unknown): Validator;
};

interface ToolDescriptor {
  readonly name: string;
  readonly inputSchema: unknown;
}

/** The engine package's own export, resolved the way a consumer resolves it — through the
 *  `exports` map, so a package that stopped exporting the file fails here, not later. */
function readEngineDescriptors(): readonly ToolDescriptor[] {
  const path = require.resolve("@the-running-dev/game-engine/mcp/tools.json");
  const parsed = JSON.parse(readFileSync(path, "utf8")) as { tools: readonly ToolDescriptor[] };
  return parsed.tools;
}

type Verdict = "accept" | "reject";

interface Case {
  readonly tool: string;
  readonly name: string;
  readonly args: unknown;
  readonly expected: Verdict;
}

/** One tool's authored shape: a valid value for every field, and a wrong-typed value for each.
 *  This is `mcp-tool-contract.md`'s table written as data, which is what the corpus tests both
 *  schemas against. */
interface ToolShape {
  readonly required: Readonly<Record<string, unknown>>;
  readonly optional: Readonly<Record<string, unknown>>;
  readonly wrongTypes: Readonly<Record<string, unknown>>;
}

const SESSION: ToolShape = {
  required: { sessionId: "s-1" },
  optional: {},
  wrongTypes: { sessionId: 7 },
};

const ACTION: ToolShape = {
  required: { sessionId: "s-1", actionId: "travel-road" },
  optional: { params: { target: "gate", count: 2, confirm: true } },
  wrongTypes: { sessionId: null, actionId: 3, params: "gate" },
};

const SHAPES: Readonly<Record<string, ToolShape>> = {
  list_campaigns: { required: {}, optional: { profileId: "p-1" }, wrongTypes: { profileId: 1 } },
  start_game: {
    required: { campaignId: "hollow-moon" },
    optional: { seed: "seed-1", profileId: "p-1" },
    wrongTypes: { campaignId: 1, seed: 42, profileId: false },
  },
  continue_game: SESSION,
  get_scene: SESSION,
  get_state: SESSION,
  get_strings: SESSION,
  choose: ACTION,
  save_game: SESSION,
  load_game: { required: { saveId: "save-1" }, optional: {}, wrongTypes: { saveId: ["save-1"] } },
  preview_action: ACTION,
  list_saves: { required: { profileId: "p-1" }, optional: {}, wrongTypes: { profileId: {} } },
  branch_session: {
    required: { sessionId: "s-1", atActionCount: 2 },
    optional: {},
    wrongTypes: { sessionId: 1, atActionCount: "2" },
  },
  delete_save: {
    required: { profileId: "p-1", saveId: "save-1", expectedSavedAt: "2026-12-12T00:00:00.000Z" },
    optional: {},
    wrongTypes: { profileId: 1, saveId: true, expectedSavedAt: 1765497600000 },
  },
  delete_session: {
    required: { sessionId: "s-1" },
    optional: { profileId: "p-1" },
    wrongTypes: { sessionId: 1, profileId: 1 },
  },
};

/** The systematic half: for every tool, the minimal and full argument sets are accepted; each
 *  optional field is accepted alone; dropping any required field, adding an undeclared one, or
 *  giving any field a wrong type is refused; and a non-object root is refused. */
function systematicCases(): Case[] {
  const cases: Case[] = [];
  for (const [tool, shape] of Object.entries(SHAPES)) {
    const add = (name: string, args: unknown, expected: Verdict) => cases.push({ tool, name, args, expected });
    add("minimal arguments", { ...shape.required }, "accept");
    add("every optional field present", { ...shape.required, ...shape.optional }, "accept");
    for (const [field, value] of Object.entries(shape.optional)) {
      add(`optional ${field} alone`, { ...shape.required, [field]: value }, "accept");
    }
    for (const field of Object.keys(shape.required)) {
      const { [field]: _dropped, ...rest } = shape.required;
      add(`missing required ${field}`, rest, "reject");
    }
    add("an undeclared field", { ...shape.required, unexpected: "x" }, "reject");
    for (const [field, value] of Object.entries(shape.wrongTypes)) {
      add(`wrong type for ${field}`, { ...shape.required, ...shape.optional, [field]: value }, "reject");
    }
    add("a null root", null, "reject");
    add("an array root", [], "reject");
    add("a string root", "s-1", "reject");
  }
  return cases;
}

/** The targeted half: the shapes the issue names that a systematic sweep would not reach. */
function targetedCases(): Case[] {
  const cases: Case[] = [];
  const add = (tool: string, name: string, args: unknown, expected: Verdict) =>
    cases.push({ tool, name, args, expected });

  // `start_game`'s exact allowed keys. `audience` would let an MCP caller widen its own projection
  // through every later `get_state`; `kindProfileData` is the second `CreateSessionConfig` member
  // the tool does not expose. Both are refused whatever their value.
  const start = { campaignId: "hollow-moon", seed: "seed-1", profileId: "p-1" };
  add("start_game", "exactly campaignId, seed and profileId", start, "accept");
  add("start_game", "audience: player", { ...start, audience: "player" }, "reject");
  add("start_game", "audience: ai", { ...start, audience: "ai" }, "reject");
  add("start_game", "kindProfileData: an object", { ...start, kindProfileData: { pace: 1 } }, "reject");
  add("start_game", "kindProfileData: null", { ...start, kindProfileData: null }, "reject");
  add("start_game", "audience and kindProfileData with only campaignId", {
    campaignId: "hollow-moon",
    audience: "player",
    kindProfileData: {},
  }, "reject");

  // Explicit profile ids are used as given, `""` included (M2): a string is a string.
  add("list_campaigns", "profileId: empty string", { profileId: "" }, "accept");
  add("start_game", "profileId: empty string", { campaignId: "hollow-moon", profileId: "" }, "accept");
  add("list_saves", "profileId: empty string", { profileId: "" }, "accept");
  add("delete_save", "profileId: empty string", {
    profileId: "",
    saveId: "save-1",
    expectedSavedAt: "2026-12-12T00:00:00.000Z",
  }, "accept");
  add("list_campaigns", "profileId: null", { profileId: null }, "reject");

  // Nested action parameters: a flat map of string, number or boolean, on both action tools.
  for (const tool of ["choose", "preview_action"]) {
    const base = { sessionId: "s-1", actionId: "travel-road" };
    add(tool, "params: empty map", { ...base, params: {} }, "accept");
    add(tool, "params: string, number and boolean values", { ...base, params: { a: "x", b: 0, c: false } }, "accept");
    add(tool, "params: a null value", { ...base, params: { a: null } }, "reject");
    add(tool, "params: a nested object value", { ...base, params: { a: { b: 1 } } }, "reject");
    add(tool, "params: an array value", { ...base, params: { a: [1] } }, "reject");
    add(tool, "params: an array", { ...base, params: ["a"] }, "reject");
    add(tool, "params: null", { ...base, params: null }, "reject");
  }

  // `atActionCount` is a number on both sides and nothing narrower: `-1` and `0.5` reach the store,
  // which refuses them with `invalid_fork_point`, as Platform does.
  add("branch_session", "atActionCount: -1", { sessionId: "s-1", atActionCount: -1 }, "accept");
  add("branch_session", "atActionCount: 0.5", { sessionId: "s-1", atActionCount: 0.5 }, "accept");

  return cases;
}

const CORPUS: readonly Case[] = [...systematicCases(), ...targetedCases()];

const RESOLVED_ENGINE_VERSION = resolveEngine(process.cwd()).version;

function inputWith(rows: GenerationInput["rows"]): GenerationInput {
  return {
    engineVersion: RESOLVED_ENGINE_VERSION as GenerationInput["engineVersion"],
    contractVersion: "0.1.0" as GenerationInput["contractVersion"],
    wireVersion: "v1" as GenerationInput["wireVersion"],
    rows,
    statusMapping: { entries: STATUS_MAPPING_ENTRIES },
  };
}

/** `start_game`'s request validator as this repository would project it from `rows`. */
async function startGameValidator(rows: GenerationInput["rows"]): Promise<Validator> {
  const result = await generate(inputWith(rows));
  if (!result.ok) throw new Error(`generate failed: ${JSON.stringify(result.error)}`);
  const ajv = new Ajv2020({ strict: false });
  for (const schema of result.value.schemas) ajv.addSchema(schema, schema.$id);
  const row = result.value.operations.find((r) => r.mcpTool === "start_game")!;
  return ajv.getSchema(row.requestShape)!;
}

describe("MCP parity — this repository's request schemas and the engine's tool descriptors", () => {
  const contractValidators = new Map<string, Validator>();
  const engineValidators = new Map<string, Validator>();
  let descriptorNames: string[] = [];

  beforeAll(async () => {
    const result = await generate(inputWith(AUTHORED_ROWS));
    if (!result.ok) throw new Error(`generate failed: ${JSON.stringify(result.error)}`);

    const ajv = new Ajv2020({ strict: false });
    for (const schema of result.value.schemas) ajv.addSchema(schema, schema.$id);
    for (const row of result.value.operations) {
      contractValidators.set(row.mcpTool as string, ajv.getSchema(row.requestShape)!);
    }

    const descriptors = readEngineDescriptors();
    descriptorNames = descriptors.map((d) => d.name);
    const engineAjv = new Ajv2020({ strict: false });
    for (const descriptor of descriptors) {
      engineValidators.set(descriptor.name, engineAjv.compile(descriptor.inputSchema));
    }
  });

  it("covers the same fourteen tools on both sides, and the corpus covers every one", () => {
    const rowTools = AUTHORED_ROWS.map((r) => r.mcpTool as string).sort();
    expect(rowTools).toHaveLength(14);
    expect([...descriptorNames].sort()).toEqual(rowTools);
    expect(Object.keys(SHAPES).sort()).toEqual(rowTools);
    for (const tool of rowTools) {
      const verdicts = new Set(CORPUS.filter((c) => c.tool === tool).map((c) => c.expected));
      expect(verdicts, tool).toEqual(new Set(["accept", "reject"]));
    }
  });

  it("states its counts: every case is one of the accepted or the refused", () => {
    const accepted = CORPUS.filter((c) => c.expected === "accept").length;
    const refused = CORPUS.filter((c) => c.expected === "reject").length;
    console.log(`MCP parity corpus: ${CORPUS.length} cases over 14 tools, ${accepted} accepted, ${refused} refused`);
    expect(accepted + refused).toBe(CORPUS.length);
    expect(accepted).toBeGreaterThan(0);
    expect(refused).toBeGreaterThan(0);
  });

  it("disagrees with the engine once create-session stops narrowing either field", async () => {
    // The corpus has teeth only if a widened row fails it. Drop each narrowing in turn and the
    // projected `start_game` schema accepts what the engine's descriptor refuses.
    const engine = engineValidators.get("start_game")!;
    for (const field of ["kindProfileData", "audience"] as const) {
      const widened = AUTHORED_ROWS.map((r) =>
        r.mcpTool === "start_game"
          ? { ...r, narrowings: r.narrowings.filter((n) => n.field !== field) }
          : r,
      );
      const contract = await startGameValidator(widened);
      const args = { campaignId: "hollow-moon", [field]: field === "audience" ? "ai" : { pace: 1 } };
      expect({ field, contract: contract(args), engine: engine(args) }).toEqual({
        field,
        contract: true,
        engine: false,
      });
    }
  });

  it.each(CORPUS.map((c) => [`${c.tool}: ${c.name} -> ${c.expected}`, c] as const))("%s", (_label, c) => {
    const contract = contractValidators.get(c.tool)!;
    const engine = engineValidators.get(c.tool)!;
    const accepted = c.expected === "accept";
    expect({ side: "service-contract", accepted: contract(c.args) }).toEqual({ side: "service-contract", accepted });
    expect({ side: "engine mcp/tools.json", accepted: engine(c.args) }).toEqual({
      side: "engine mcp/tools.json",
      accepted,
    });
  });
});

