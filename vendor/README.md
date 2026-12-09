# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.17.0.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`0559f78`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/0559f781ca2271a5c61e370f98b366cf72d2f1c0)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `929553bbb0c1e394cbe2b5e3b52b537f4f35532f72e571591c722c49d5f02116` (sha1
`9ecee64a22b4e2e560e83b341132de2f54fa1d12`), 385 entries.

**This one is a release candidate, vendored before it is published.** As at `0.16.0`, it was not
fetched from GitHub Packages: the engine's release workflow runs this repository against the exact
archive it is about to publish, so the archive has to be here first. The workflow's validation run
[`48381054441`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/48381054441)
packed the candidate's `src/engine` tree and recorded this same sha256. Publishing `0.17.0` re-packs
the tagged commit and refuses unless the digest matches, so once it is published this file is the
published archive byte for byte. Same footing as before otherwise: a CI-credential workaround only.

**What changed at `0.17.0`, for this contract's purposes: nothing but the version.**

- **`SessionStore` operations — unchanged.** The thirteen operations, their argument shapes and
  the eleven `SessionStoreErrorCode` members are those of `0.16.0`. The RPC contract differs from
  `0.11.0` only in `engineVersion`; its `contractVersion` moves `0.11.0` → `0.12.0`, as at every
  engine bump.
- **The content-document contract — unchanged shapes.** No document shape was added or changed,
  `formatVersion` is still `2`, and `contentRoot` still ends in `v2`. The document differs in
  `engineVersion` and in definition names carrying a generator structure hash, which moved with
  the engine's source as at every bump; its own `contractVersion` stays `0.3.0`.
- **What `0.17.0` adds** is not a document shape or a `SessionStore` operation, so nothing here
  projects it: the authoring reachability check's wider exploration (named choice parameters and a
  50,000-state cap), and the `hollow-moon` built-in campaign at `1.2.0`, its whole journey now
  engine content, in the `campaigns/hollow-moon.campaign.json` package subpath.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.17.0` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0` and `0.16.0`; `0.17.0` joins them when it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
