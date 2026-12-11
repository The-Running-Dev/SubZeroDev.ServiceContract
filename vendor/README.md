# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.19.0.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`0716ae7`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/0716ae79def527d009c5993dad1d0edace1d4e5a)
(`src/engine`, `npm pack`, which runs the package's own `prepack` → `tsc -p tsconfig.build.json`).
Its sha256 is `614a5e276495420ff72133c4d5447736c93c33cca1363391c27fe6d01dffadbf` (sha1
`e4b7b3237b8cb777f70cd6a6749ed3144c93e969`), 418 entries.

**This one is a release candidate, vendored before it is published.** As at `0.18.0`, it was not
fetched from GitHub Packages: the engine's release workflow runs this repository against the exact
archive it is about to publish, so the archive has to be here first. The workflow's run
[`48862745622`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/actions/runs/48862745622)
packed the candidate's `src/engine` tree and recorded this same sha256. Publishing `0.19.0` re-packs
the tagged commit and refuses unless the digest matches, so once it is published this file is the
published archive byte for byte. Same footing as before otherwise: a CI-credential workaround only.

**What changed at `0.19.0`, for this contract's purposes: nothing but the version.**

- **`SessionStore` operations — unchanged.** The thirteen operations, their argument shapes and
  the eleven `SessionStoreErrorCode` members are those of `0.18.0`. The RPC contract differs from
  `0.13.0` only in `engineVersion`; its `contractVersion` moves `0.13.0` → `0.14.0`, as at every
  engine bump.
- **The content-document contract — unchanged shapes.** No document shape was added or changed,
  `formatVersion` is still `2`, and `contentRoot` still ends in `v2`; its own `contractVersion`
  stays `0.3.0`.
- **What `0.19.0` adds** is not a document shape or a `SessionStore` operation, so nothing here
  projects it: a `game-engine` command whose `mcp` subcommand serves the thirteen tools over stdio
  against a local data directory, and the tools' input schemas as the `./mcp/tools.json` package
  subpath. The command brings two runtime dependencies (`@modelcontextprotocol/server` and `ajv`),
  which the root import graph does not reach.

**Still a stand-in for GitHub Packages, and for the same narrow reason as before.** What is
missing is a GitHub Packages read token in this repository's CI, so the `file:` devDependency
continues to stand in for the registry reference. Vendoring buys the property it always did:
arity, schema projection, and `EngineResolutionFailed` all run against real package resolution
rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference `@the-running-dev/game-engine@0.19.0` and
delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0` and `0.18.0`; `0.19.0` joins them when
it is published.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
