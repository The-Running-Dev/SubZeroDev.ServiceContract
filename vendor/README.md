# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.16.0.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`68b8acb`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/68b8acb5e047b778bae3054805a23d2c3b9958ab)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `6ae69e3e522161602fb3d84f6da469710d66775a17d19c2cfe49e4671cebda79` (sha1
`c3943d1f9984accca5304640bc9b56d56b0713ef`), 385 entries.

**This one is a release candidate, vendored before it is published.** Unlike `0.14.0` and
`0.15.0`, it was not fetched from GitHub Packages: the engine's release workflow runs this
repository against the exact archive it is about to publish, so the archive has to be here first.
The workflow's validation run
[`47341563423`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/47341563423)
packed that commit and recorded this same sha256. Publishing `0.16.0` re-packs the tagged commit
and refuses unless the digest matches, so once it is published this file is the published archive
byte for byte. Same footing as before otherwise: a CI-credential workaround only.

**What changed at `0.16.0`, for this contract's purposes:**

- **`SessionStore` operations — one new error code.** `SessionStoreErrorCode` gains an eleventh
  member, `history_not_replayable` (the engine's S170): a stored session whose log no longer
  replays cannot be branched. The thirteen operations and their argument shapes are unchanged.
  - `branch-session` now lists it among its reachable errors. The engine's contract also names
    `captureSession`, which is not a `SessionStore` method and has no row here.
  - The status mapping maps it to `409`: the stored resource's state refuses the request, which
    retrying will not change. It is not a server fault, so not `500`.
  - The generator's `KNOWN_ENGINE_ERROR_CODES` is authored, so the new code generated cleanly
    without a mapping entry. `tests/generate.test.ts` now reads the engine's own
    `SessionStoreErrorCode` union and fails on any member the mapping does not cover.

  The RPC `contractVersion` moves `0.10.0` → `0.11.0`.
- **The content-document contract — additive, optional story-graph shapes.**
  - A choice gains `params?`: declared `int` (bounds may name a variable), `bool` or `enum`
    parameters a submission supplies.
  - A new `set_param` consequence writes a submitted parameter into a variable.
  - A choice node gains `awaits?`: a `ResultAwait` naming the host-reported `result`, its declared
    `values`, `effects?` and `goto`.
  - A new `branch` node: ordered `branches` (`when`, `effects?`, `goto`) and a required
    `otherwise`.

  All are optional or new variants, so every document valid at `0.2.0` is still valid; the content
  contract's own `contractVersion` moves `0.2.0` → `0.3.0`. The document list is unchanged and
  `formatVersion` is still `2`, so `contentRoot` still ends in `v2`. Definition names carrying a
  generator structure hash moved with the engine's source, as at every bump.
- **What else `0.16.0` adds** is not a document shape or a `SessionStore` operation, so nothing
  here projects it: session checkpoints, the session event tap, the engine's `reportResult`
  host-result channel and its `getStrings` keys, and the `campaigns/hollow-moon.campaign.json`
  package subpath.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.16.0` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0` and `0.15.0`; `0.16.0` joins them when it is published. There is no
published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
