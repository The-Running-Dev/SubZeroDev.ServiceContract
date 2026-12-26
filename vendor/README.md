# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.21.0.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`bdb47ae`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/bdb47aeef01e576d601f906a39ebfd1062a8a1c5)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `ebbfacd40eac19de4d71e048eb3404dce8963f31abe8e8471d0c0867190af327`, 451 entries.

**This one is a release candidate, vendored before it is published.** The engine's release workflow
runs this repository against the exact archive it is about to publish, so the archive has to be here
first. Publishing `0.21.0` re-packs the tagged commit and refuses unless the digest matches the
release record, so once it is published this file is the published archive byte for byte.

**What changed at `0.21.0`, for this contract's purposes: only `engineVersion`.** The release adds
the engine's `check` and `check-mcp` commands, which are not part of this wire contract.
`formatVersion` is still `2`. `contractVersion` moves `0.22.0` → `0.23.0`.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.21.0` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0`, `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`, `0.19.3`, `0.19.4`, `0.19.5`, `0.19.6` and `0.20.0`; `0.21.0`
joins them when it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
