# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.19.3.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`004d7dd`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/004d7dd279188914c4475088c1ed35dcf0b4a569)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `10b50f8e095acb2829cadb78f728dd41841b010ea1eeefe50c72b61e38a91f79`, 418 entries.

**This one is a release candidate, vendored before it is published.** As at `0.19.2`, it was not
fetched from GitHub Packages: the engine's release workflow runs this repository against the exact
archive it is about to publish, so the archive has to be here first. The workflow's validation run
[`49784994351`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/49784994351)
packed the candidate's `src/engine` tree and recorded this same sha256. Publishing `0.19.3` re-packs
the tagged commit and refuses unless the digest matches, so once it is published this file is the
published archive byte for byte. Same footing as before otherwise: a CI-credential workaround only.

**What changed at `0.19.3`, for this contract's purposes: no shape.** It is a patch: a simulation
`end_week` refusal now carries `details` naming the planned action that caused it, when one did.
No `SessionStore` operation, error code or document shape changes, and `formatVersion` is still
`2`. The RPC contract differs from `0.17.0` only in `engineVersion`; its `contractVersion` moves
`0.17.0` → `0.18.0`, as at every engine bump.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.19.3` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0`, `0.18.0`, `0.19.0`, `0.19.1` and `0.19.2`; `0.19.3` joins them when
it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
