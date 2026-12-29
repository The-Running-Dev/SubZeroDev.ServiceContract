import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Ajv2020 = require("ajv/dist/2020.js") as new (opts?: { strict?: boolean }) => {
  compile(schema: unknown): (data: unknown) => boolean;
};

import { generateContent } from "../src/generate-content.js";
import { resolveEngine } from "../src/engine-introspect.js";
import { AUTHORED_DOCUMENT_ROWS, KNOWN_KIND_IDS } from "../src/documents.js";
import { writeContentContractArtifact } from "../src/build-artifact.js";
import { mergeKindSchemas, withoutPathHashes } from "../src/content-merge.js";
import { opaqueContentPayload, missingKindCoverage, formatVersionConst, firstMissingManifestEntryField } from "../src/content-gates.js";
import type { AuthoredDocumentRow, ContentGenerationInput } from "../src/types.js";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** Read, not written as a literal — see the same constant in `generate.test.ts` for why. */
const RESOLVED_ENGINE_VERSION = resolveEngine(process.cwd()).version;

function baseInput(overrides: Partial<ContentGenerationInput> = {}): ContentGenerationInput {
  return {
    engineVersion: RESOLVED_ENGINE_VERSION as ContentGenerationInput["engineVersion"],
    contractVersion: "0.1.0" as ContentGenerationInput["contractVersion"],
    contentRoot: "https://the-running-dev.github.io/SubZeroDev.Adventures.Content/v2",
    rows: AUTHORED_DOCUMENT_ROWS,
    ...overrides,
  };
}

// A minimal closed schema shaped exactly like a real per-kind campaign document: the
// document root's `properties.campaign` is a `$ref` into a definition carrying `kindId` and
// `content` — the same two-hop shape `content-gates.ts`'s `campaignEnvelopeOf` resolves.
function fakeClosedKindSchema(kindId: string, content: Record<string, unknown>): Record<string, unknown> {
  return {
    $ref: "#/definitions/Doc",
    definitions: {
      Doc: {
        type: "object",
        additionalProperties: false,
        properties: {
          formatVersion: { type: "number", const: 2 },
          catalog: { $ref: "#/definitions/Catalog" },
          campaign: { $ref: "#/definitions/Envelope" },
          strings: { type: "object", additionalProperties: { type: "string" } },
        },
        required: ["formatVersion", "catalog", "campaign", "strings"],
      },
      Catalog: { type: "object", additionalProperties: false, properties: {} },
      Envelope: {
        type: "object",
        additionalProperties: false,
        properties: {
          id: { type: "string" },
          kindId: { type: "string", const: kindId },
          version: { type: "string" },
          content,
        },
        required: ["id", "kindId", "version", "content"],
      },
    },
  };
}

// This is the whole point: this suite proves the content contract can be made to fail on
// each named invariant, not only that the real engine happens to satisfy all of them today.

describe("S? — generateContent produces a ContentContractPackage from the real engine", () => {
  it(
    "emits formatVersion 2, two documents, and schemas that validate real published campaign JSON",
    async () => {
      const result = await generateContent(baseInput());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.contractKind).toBe("content-document");
      expect(result.value.formatVersion).toBe(2);
      expect(result.value.documents.map((d) => d.documentId)).toEqual(["manifest", "campaign"]);
      expect(result.value.schemas).toHaveLength(2);

      const manifestSchema = result.value.schemas.find((s) => (s.$id as string).endsWith("/manifest.json"));
      const campaignSchema = result.value.schemas.find((s) => (s.$id as string).endsWith("/campaign.json"));
      expect(manifestSchema).toBeDefined();
      expect(campaignSchema).toBeDefined();

      const ajv = new Ajv2020({ strict: false });
      const validateManifest = ajv.compile(manifestSchema);
      const validateCampaign = ajv.compile(campaignSchema);

      // Real published output — the actual thing this contract governs.
      const manifest = {
        formatVersion: 2,
        campaigns: [{ file: "x.json", id: "x", version: "1.0.0", digest: "sha-256:abc" }],
        resolution: "sha-256:def",
      };
      expect(validateManifest(manifest)).toBe(true);

      const storyGraphCampaign = {
        formatVersion: 2,
        catalog: { title: "T", description: "D", duration: "1h", contentNotice: "N", featured: false },
        campaign: {
          id: "x",
          kindId: "story-graph",
          version: "1.0.0",
          titleKey: "x.title",
          content: { descriptionKey: "x.desc", variables: {}, nodes: {}, startNodeId: "start", achievements: [] },
        },
        strings: { "x.title": "X" },
      };
      expect(validateCampaign(storyGraphCampaign)).toBe(true);

      // A world-graph-shaped content payload under a story-graph kindId must be refused —
      // this is the property OpaqueContentPayload exists to guarantee is even checkable.
      const wrongShape = {
        ...storyGraphCampaign,
        campaign: { ...storyGraphCampaign.campaign, content: { totally: "not a story graph" } },
      };
      expect(validateCampaign(wrongShape)).toBe(false);
    },
    30_000,
  );

  it(
    "projects the engine's published attachments: manifest `attachments` and story-graph `includes`, accepted and refused",
    async () => {
      const result = await generateContent(baseInput());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const ajv = new Ajv2020({ strict: false });
      const validateManifest = ajv.compile(
        result.value.schemas.find((s) => (s.$id as string).endsWith("/manifest.json")),
      );
      const validateCampaign = ajv.compile(
        result.value.schemas.find((s) => (s.$id as string).endsWith("/campaign.json")),
      );

      const include = { alias: "side", ref: { id: "side", version: "1.0.0" }, binding: { exits: { done: "host_end" } } };
      const attachment = {
        kindId: "story-graph",
        hostCampaignId: "host",
        include,
        payload: { hostNodeId: "intro", choice: { id: "what_was_that", labelKey: "host.what_was_that" } },
      };
      const manifest = {
        formatVersion: 2,
        campaigns: [{ file: "host.json", id: "host", version: "1.0.0", digest: "sha-256:abc" }],
        resolution: "sha-256:def",
        attachments: [attachment],
      };
      expect(validateManifest(manifest)).toBe(true);

      // Each refusal is a shape the engine's own types rule out.
      const refusedManifests = [
        { ...manifest, attachments: [{ ...attachment, kindId: "world-graph" }] },
        { ...manifest, attachments: [{ ...attachment, include: { ...include, binding: {} } }] },
        { ...manifest, attachments: [{ ...attachment, payload: { ...attachment.payload, choice: { ...attachment.payload.choice, goto: "x" } } }] },
        { ...manifest, attachments: [{ ...attachment, unexpected: true }] },
      ];
      expect(refusedManifests.map((m) => validateManifest(m))).toEqual([false, false, false, false]);

      const campaign = {
        formatVersion: 2,
        catalog: { title: "T", description: "D", duration: "1h", contentNotice: "N", featured: false },
        campaign: {
          id: "host",
          kindId: "story-graph",
          version: "1.0.0",
          titleKey: "host.title",
          includes: [include],
          content: { descriptionKey: "host.desc", variables: {}, nodes: {}, startNodeId: "start", achievements: [] },
        },
        strings: { "host.title": "Host" },
      };
      expect(validateCampaign(campaign)).toBe(true);
      expect(
        validateCampaign({ ...campaign, campaign: { ...campaign.campaign, includes: [{ alias: "side", ref: include.ref }] } }),
      ).toBe(false);
    },
    30_000,
  );

  it(
    "projects engine 0.16.0's story-graph shapes: branch nodes, result awaits, choice params and set_param, accepted and refused",
    async () => {
      const result = await generateContent(baseInput());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const ajv = new Ajv2020({ strict: false });
      const validateCampaign = ajv.compile(
        result.value.schemas.find((s) => (s.$id as string).endsWith("/campaign.json")),
      );

      const wager = { type: "int", min: 1, max: { var: "gold" } };
      const choice = {
        id: "bet",
        labelKey: "x.bet",
        params: { stake: wager },
        effects: [{ op: "set_param", var: "stake", param: "stake" }],
        goto: "wave",
      };
      const awaits = {
        result: "wave",
        values: { hp: { type: "int", min: 0, max: 100 }, won: { type: "bool" } },
        effects: [{ op: "set_param", var: "hp", param: "hp" }],
        goto: "after",
      };
      const branch = {
        id: "after",
        textKey: "x.after",
        kind: "branch",
        branches: [{ when: { field: "won", operator: "equals", value: true }, goto: "win" }],
        otherwise: { goto: "loss" },
      };
      const nodes = {
        start: { id: "start", textKey: "x.start", kind: "choice", choices: [choice] },
        wave: { id: "wave", textKey: "x.wave", kind: "choice", choices: [], awaits },
        after: branch,
        win: { id: "win", textKey: "x.win", kind: "ending", endingId: "win", outcome: "win" },
        loss: { id: "loss", textKey: "x.loss", kind: "ending", endingId: "loss", outcome: "loss" },
      };
      const campaign = {
        formatVersion: 2,
        catalog: { title: "T", description: "D", duration: "1h", contentNotice: "N", featured: false },
        campaign: {
          id: "x",
          kindId: "story-graph",
          version: "1.0.0",
          titleKey: "x.title",
          content: { descriptionKey: "x.desc", variables: {}, nodes, startNodeId: "start", achievements: [] },
        },
        strings: { "x.title": "X" },
      };
      const withNodes = (patch: Record<string, unknown>) => ({
        ...campaign,
        campaign: { ...campaign.campaign, content: { ...campaign.campaign.content, nodes: { ...nodes, ...patch } } },
      });
      expect(validateCampaign(campaign)).toBe(true);

      // Each refusal is a shape the engine's own types rule out.
      const refused = [
        withNodes({ after: { ...branch, otherwise: undefined } }),
        withNodes({ after: { ...branch, branches: [{ goto: "win" }] } }),
        withNodes({ wave: { ...nodes.wave, awaits: { ...awaits, result: undefined } } }),
        withNodes({ wave: { ...nodes.wave, awaits: { ...awaits, values: { hp: { type: "float" } } } } }),
        withNodes({ start: { ...nodes.start, choices: [{ ...choice, params: { stake: { type: "int", min: 1 } } }] } }),
        withNodes({ start: { ...nodes.start, choices: [{ ...choice, effects: [{ op: "set_param", var: "stake" }] }] } }),
      ].map((document) => JSON.parse(JSON.stringify(document)));
      expect(refused.map((document) => validateCampaign(document))).toEqual([false, false, false, false, false, false]);
    },
    30_000,
  );

  it(
    "projects engine 0.22's simulation week rules: absent, set, and misspelled or misvalued",
    async () => {
      const result = await generateContent(baseInput());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      const ajv = new Ajv2020({ strict: false });
      const validateCampaign = ajv.compile(
        result.value.schemas.find((s) => (s.$id as string).endsWith("/campaign.json")),
      );

      const item = {
        id: "rice",
        nameKey: "x.rice",
        descriptionKey: "x.rice",
        category: "food",
        purchasePriceCents: 500,
        baseResaleValueCents: 0,
        effects: [],
        stacking: "stack",
        requirements: [],
        tags: [],
      };
      const raises = { waitWeeks: 8, ceilingBasisPoints: 1500, charismaPercent: 50, performancePercent: 50 };
      const job = (patch: Record<string, unknown> = {}) => ({
        id: "clerk",
        titleKey: "x.clerk",
        descriptionKey: "x.clerk",
        employerId: "shop",
        careerPathId: "office",
        tier: "entry",
        schedule: { weeklyTimeCost: 6, flexibility: 50 },
        compensation: { baseWeeklyPayCents: 20_000 },
        requirements: [],
        performance: {
          factors: [
            { source: "attendance", key: "attendanceRatio", weight: 4 },
            { source: "need", key: "stress", weight: -1 },
          ],
          weeklyDriftToward: 50,
          minimumAcceptable: 30,
          warningsBeforeTermination: 2,
        },
        promotionPaths: [],
        terminationRules: [{
          code: "attendance_too_low",
          condition: { field: "player.career.currentEmployment.attendanceRatio", operator: "less_than", value: 60 },
          warningsBeforeTermination: 1,
          messageKey: "x.fired",
          warningMessageKey: "x.warned",
        }],
        contested: false,
        tags: [],
        ...patch,
      });
      const bank = (action: string) => ({
        id: "bank", nameKey: "x.bank", descriptionKey: "x.bank", connections: [], travelTimeUnits: 1, actionTypes: ["deposit_savings", action],
      });
      const lists = [
        "jobs", "courses", "housing", "events", "npcs", "goals", "scenarios", "difficulties", "opportunities",
        "achievements", "headlines", "employers", "locations", "backgrounds", "traits", "skills", "projects", "businesses",
      ];
      const content = {
        ...Object.fromEntries(lists.map((list) => [list, []])),
        items: [item],
        descriptionKey: "x.desc",
        scenarioId: "city",
        goalFailurePrecedence: "goals_win",
        sceneTemplateKey: "x.scene",
        actionLabelKeys: { planAdd: "x.add", planRemove: "x.remove", planClear: "x.clear", endWeek: "x.end" },
      };
      const document = (patch: Record<string, unknown>, body: Record<string, unknown> = {}) => ({
        formatVersion: 2,
        catalog: { title: "T", description: "D", duration: "1h", contentNotice: "N", featured: false },
        campaign: {
          id: "x",
          kindId: "simulation",
          version: "0.2.0",
          titleKey: "x.title",
          content: { ...content, ...patch },
          ...body,
        },
        strings: { "x.title": "X" },
      });
      const drop = (domain: string) => ({
        migration: { fromVersion: "0.1.0", steps: [{ op: "remove", domain, ids: ["wealth"] }] },
      });

      const accepted = [
        // A document written before the week rules existed is still valid.
        document({}),
        document({
          corrections: "apply",
          minimumFreeTimeUnits: 8,
          employmentRules: { commitsTime: true, payRequiresAttendance: true, allowJobChange: true, enforceTermination: true },
          needThresholds: [{ need: "energy", atOrBelow: 20, committedTimeUnits: 4, needDeltas: { health: -2 } }],
          eventEffects: "once",
          rentShortfall: "arrears",
          checks: "roll",
          rewards: "all",
          planValidation: "strict",
          housingEffects: "weekly",
          debtInterestBasisPointsPerWeek: 100,
          borrowing: { payWeeks: 4, percentOfPay: 50, baseCents: 0 },
          raises,
          performanceRules: "factors",
          rivalRules: "full",
          difficultyId: "hard",
          locationUnlocks: "enforced",
          jobs: [job()],
          locations: [bank("withdraw_savings")],
          actionTimeCosts: { withdraw_savings: 1 },
          traitEffects: "apply",
          locationGatedActions: ["eat", "rest"],
          items: [{ ...item, consumable: { group: "food", needDeltas: { energy: 5 } } }],
        }),
        document({ borrowing: { payWeeks: 4, percentOfPay: 50 } }),
        // A job's new members are optional.
        document({ jobs: [job({ performance: { factors: [], weeklyDriftToward: 50, minimumAcceptable: 30 }, terminationRules: [] })] }),
        document({}, drop("goal")),
      ];
      expect(accepted.map((candidate) => validateCampaign(candidate))).toEqual(accepted.map(() => true));

      // Each refusal is a shape the engine's own types rule out.
      const refused = [
        document({ corrections: true }),
        document({ correction: "apply" }),
        document({ minimumFreeTimeUnits: "8" }),
        document({ employmentRules: { commitTime: true } }),
        document({ needThresholds: [{ atOrBelow: 20 }] }),
        document({ rentShortfall: "ignore" }),
        document({ rewards: "some" }),
        document({ planValidation: "loose" }),
        document({ borrowing: 500 }),
        document({ borrowing: { payWeeks: 4 } }),
        document({ borrowing: { payWeeks: 4, percentOfPay: "50" } }),
        document({ borrowing: { payWeeks: 4, percentOfPay: 50, maxCents: 1 } }),
        document({ raises: { ...raises, waitWeeks: "8" } }),
        document({ raises: { waitWeeks: 8 } }),
        document({ raises: { ...raises, maxRaises: 1 } }),
        document({ performanceRules: true }),
        document({ rivalRules: "some" }),
        document({ locationUnlocks: true }),
        document({ jobs: [job({ performance: { ...job().performance, factors: [{ source: "mood", key: "x", weight: 1 }] } })] }),
        document({ locations: [bank("withdraw_saving")] }),
        document({ locationGatedActions: ["sleep"] }),
        document({ items: [{ ...item, consumable: { group: "food" } }] }),
        document({}, drop("npc")),
      ];
      expect(refused.map((candidate) => validateCampaign(candidate))).toEqual(refused.map(() => false));
    },
    30_000,
  );

  it("writes content-contract.json and nothing on failure (mirrors S2.2 for the RPC contract)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "content-contract-artifact-"));
    try {
      const ok = await writeContentContractArtifact(dir, baseInput());
      expect(ok.ok).toBe(true);
      expect(existsSync(join(dir, "content-contract.json"))).toBe(true);

      const badRows: readonly AuthoredDocumentRow[] = [];
      const failed = await writeContentContractArtifact(dir, baseInput({ rows: badRows }));
      expect(failed.ok).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

describe("S? — control-flow gates (fast: fail before or without the expensive per-kind projection)", () => {
  it("DuplicateDocumentId — fails when two rows share a documentId", async () => {
    const rows = [...AUTHORED_DOCUMENT_ROWS, AUTHORED_DOCUMENT_ROWS[0]!];
    const result = await generateContent(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("DuplicateDocumentId");
  });

  it("EngineTypeMissing — fails when the campaign row is absent (contract is incomplete without it)", async () => {
    const manifestOnly = AUTHORED_DOCUMENT_ROWS.filter((r) => (r.documentId as string) === "manifest");
    const result = await generateContent(baseInput({ rows: manifestOnly }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EngineTypeMissing");
    if (result.error.code === "EngineTypeMissing") expect(result.error.typeName).toBe("PortableCampaign");
  });

  it("EngineTypeMissing — fails when a row names a type the engine does not export", async () => {
    const rows = AUTHORED_DOCUMENT_ROWS.map((r) =>
      (r.documentId as string) === "manifest"
        ? { ...r, engineType: "NotARealPortableType" as AuthoredDocumentRow["engineType"] }
        : r,
    );
    const result = await generateContent(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("EngineTypeMissing");
    if (result.error.code === "EngineTypeMissing") expect(result.error.typeName).toBe("NotARealPortableType");
  });

  it("NarrowingUnknownField — fails when a narrowing names a member the manifest doesn't have", async () => {
    const rows = AUTHORED_DOCUMENT_ROWS.map((r) =>
      (r.documentId as string) === "manifest" ? { ...r, narrowings: ["not-a-real-field"] } : r,
    );
    const result = await generateContent(baseInput({ rows }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("NarrowingUnknownField");
  }, 15_000);

  it("ContentRootVersionMismatch — fails when contentRoot's version segment disagrees with formatVersion", async () => {
    const result = await generateContent(baseInput({ contentRoot: "https://example.com/v1" }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("ContentRootVersionMismatch");
  }, 30_000);
});

describe("S? — schema-shape gates (unit level, against synthetic fixtures — same reasoning generate.ts's own S2.4 gives for testing isFullyClosed/reachesEnvelope directly)", () => {
  it("OpaqueContentPayload — fires when an arm's content resolves to the shared JsonValue fallback", () => {
    const perKind = KNOWN_KIND_IDS.map((kindId) =>
      kindId === "world-graph"
        ? { kindId, closed: fakeClosedKindSchema(kindId, {}) } // {} closes to JsonValue via closeSchema; simulated directly here
        : { kindId, closed: fakeClosedKindSchema(kindId, { $ref: "#/definitions/SomeRealShape" }) },
    );
    // Simulate closeSchema's own fold: an empty `content` node becomes the JsonValue ref.
    const withFold = perKind.map((k) =>
      k.kindId === "world-graph"
        ? {
            kindId: k.kindId,
            closed: {
              ...k.closed,
              definitions: {
                ...(k.closed.definitions as Record<string, unknown>),
                Envelope: {
                  ...(k.closed.definitions as any).Envelope,
                  properties: {
                    ...(k.closed.definitions as any).Envelope.properties,
                    content: { $ref: "#/definitions/JsonValue" },
                  },
                },
              },
            },
          }
        : k,
    );
    const merged = mergeKindSchemas(withFold as never);
    expect(opaqueContentPayload(merged)).toBe("world-graph");
  });

  it("OpaqueContentPayload — passes when every arm's content resolves to a real shape", () => {
    const perKind = KNOWN_KIND_IDS.map((kindId) => ({
      kindId,
      closed: fakeClosedKindSchema(kindId, { $ref: "#/definitions/SomeRealShape" }),
    }));
    const merged = mergeKindSchemas(perKind as never);
    expect(opaqueContentPayload(merged)).toBeUndefined();
  });

  it("KindCoverageIncomplete — fires when an anyOf arm is missing for a known kind", () => {
    const perKind = KNOWN_KIND_IDS.filter((k) => k !== "simulation").map((kindId) => ({
      kindId,
      closed: fakeClosedKindSchema(kindId, { $ref: "#/definitions/SomeRealShape" }),
    }));
    const merged = mergeKindSchemas(perKind as never);
    expect(missingKindCoverage(merged, KNOWN_KIND_IDS)).toBe("simulation");
  });

  it("KindCoverageIncomplete — passes when every known kind has an arm", () => {
    const perKind = KNOWN_KIND_IDS.map((kindId) => ({
      kindId,
      closed: fakeClosedKindSchema(kindId, { $ref: "#/definitions/SomeRealShape" }),
    }));
    const merged = mergeKindSchemas(perKind as never);
    expect(missingKindCoverage(merged, KNOWN_KIND_IDS)).toBeUndefined();
  });

  it("FormatVersionNotConst — fires (returns undefined) when formatVersion has no const", () => {
    expect(formatVersionConst({ type: "object", properties: { formatVersion: { type: "number" } } })).toBeUndefined();
  });

  it("FormatVersionNotConst — passes when formatVersion is a numeric const", () => {
    expect(formatVersionConst({ type: "object", properties: { formatVersion: { type: "number", const: 2 } } })).toBe(2);
  });

  it("ManifestEntryUnidentified — fires when a manifest entry item is missing a required field", () => {
    const items = { type: "object", properties: { id: { type: "string" }, version: { type: "string" } } };
    expect(firstMissingManifestEntryField(items)).toBe("digest");
  });

  it("ManifestEntryUnidentified — passes when every required field is present", () => {
    const items = {
      type: "object",
      properties: { id: { type: "string" }, version: { type: "string" }, digest: { type: "string" } },
    };
    expect(firstMissingManifestEntryField(items)).toBeUndefined();
  });
});

describe("engine version gate — the content artifact cannot claim a version the resolved engine does not have", () => {
  it("fails with EngineVersionMismatch when the authored engineVersion is not the resolved one", async () => {
    const result = await generateContent(
      baseInput({ engineVersion: "9.9.9" as ContentGenerationInput["engineVersion"] }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok && result.error.code === "EngineVersionMismatch") {
      expect(result.error.authored).toBe("9.9.9");
      expect(result.error.resolved).toBe(RESOLVED_ENGINE_VERSION);
    } else {
      expect.unreachable("expected EngineVersionMismatch");
    }
  });

  it("writes nothing when the versions disagree", async () => {
    const dir = mkdtempSync(join(tmpdir(), "content-version-gate-"));
    try {
      const result = await writeContentContractArtifact(
        dir,
        baseInput({ engineVersion: "9.9.9" as ContentGenerationInput["engineVersion"] }),
      );
      expect(result.ok).toBe(false);
      expect(existsSync(join(dir, "content-contract.json"))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the content generator is deterministic", () => {
  it(
    "two runs over the same engine produce byte-identical content contracts",
    async () => {
      const first = await generateContent(baseInput());
      const second = await generateContent(baseInput());
      expect(first.ok && second.ok).toBe(true);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    },
    120_000,
  );

  it("drops the path hash from an anonymous type's name and keeps its source positions", () => {
    expect(withoutPathHashes("Extract<B,structure-827271351-212-238-827271351-182-239>")).toBe(
      "Extract<B,structure-212-238-182-239>",
    );
    expect(withoutPathHashes("Extract<B,structure-1273033725-212-238-1273033725-182-239>")).toBe(
      "Extract<B,structure-212-238-182-239>",
    );
    expect(withoutPathHashes("structure-1-2")).toBe("structure-1-2");
    expect(withoutPathHashes("ComparisonOperator")).toBe("ComparisonOperator");
  });

  it("refuses two definitions that would collapse into one name", () => {
    const perKind = [
      {
        kindId: "story-graph",
        closed: {
          $ref: "#/definitions/A",
          definitions: {
            "X<structure-111-1-2>": { type: "string" },
            "X<structure-222-1-2>": { type: "number" },
          },
        },
      },
    ];
    expect(() => mergeKindSchemas(perKind as never)).toThrow(/both rename to/);
  });
});
