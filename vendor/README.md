# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.20.0.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`734f023`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/734f02357274c7ffdb5e948cfbec4a415b0ad505)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `1fae280269557efa913bf262be8531f60d90f0d001ecb7bf78c7c3f36ea4fbdb`, 424 entries.

**This one is a release candidate, vendored before it is published.** The engine's release workflow
runs this repository against the exact archive it is about to publish, so the archive has to be here
first. Publishing `0.20.0` re-packs the tagged commit and refuses unless the digest matches the
release record, so once it is published this file is the published archive byte for byte.

**What changed at `0.20.0`, for this contract's purposes: one operation.** `SessionStore.deleteSession`
(20-contract.md §7.4) adds the `delete-session` row, so the contract has fourteen operations.
`SessionRecordStore.delete` is a new required host port member (GameEngine #819); it is not part of
this wire contract. `formatVersion` is still `2`. `contractVersion` moves `0.21.0` → `0.22.0`.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.20.0` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0`, `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`, `0.19.3`, `0.19.4`, `0.19.5` and `0.19.6`; `0.20.0`
joins them when it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
