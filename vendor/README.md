# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.19.5.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`708121d`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/708121d9f0f8d0b1e8bbd82b4b742eb78decbf85)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `58b793d25ac3efcf6704f3d8247bb5898c87fde5a5891e0a3502565e872a7064`, 424 entries.

**This one is a release candidate, vendored before it is published.** As at `0.19.4`, it was not
fetched from GitHub Packages: the engine's release workflow runs this repository against the exact
archive it is about to publish, so the archive has to be here first. The workflow's validation run
[`49882495261`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49882495261)
packed the candidate's `src/engine` tree and recorded this same sha256. Publishing `0.19.5` re-packs
the tagged commit and refuses unless the digest matches, so once it is published this file is the
published archive byte for byte. Same footing as before otherwise: a CI-credential workaround only.

**What changed at `0.19.5`, for this contract's purposes: no shape.** It adds the
`@the-running-dev/game-engine/conformance` subpath, a test-only persistence conformance suite. No
`SessionStore` operation, error code or document shape changes, and `formatVersion` is still `2`.
The RPC contract differs from `0.19.0` only in `engineVersion`; its `contractVersion` moves
`0.19.0` → `0.20.0`, as at every engine bump.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.19.5` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0`, `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`, `0.19.3` and `0.19.4`; `0.19.5`
joins them when it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
