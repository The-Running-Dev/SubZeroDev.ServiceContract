# Vendored engine tarball — a stand-in, not the real resolution path

`the-running-dev-game-engine-0.22.0-dev.995de0e.tgz` is the
[`SubZeroDev.GameEngine`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine) package at
commit
[`995de0e`](https://github.com/The-Running-Dev/SubZeroDev.GameEngine/commit/995de0e2d83463198edd96b658325b7506432203).
Its sha256 is `d1d470f9a995ce4349d6e5db8a36f3a71a401a4e4f33ddfb0b5f64d6d1e81d67`, 472 entries.

**This is a development build, not a release candidate.** That commit still declares `0.21.0`, a
version already published with other contents, so the version was changed before packing. Nothing
else was. To rebuild the same bytes, with Node 24:

```sh
git checkout 995de0e2d83463198edd96b658325b7506432203 && cd src/engine && npm ci
npm version --no-git-tag-version 0.22.0-dev.995de0e
npm pack
```

**What changed, for this contract's purposes.** The operations contract changes only in
`engineVersion`. The campaign schema gains optional simulation fields for two pieces of the engine's
work, taken in one round:

- **Rivals** (S216): `rivalRules`, `difficultyId`, `locationUnlocks` and a rival's `planningDepth`.
- **Savings, raises and performance** (S217 to S219): the `withdraw_savings` action, `raises`,
  `performanceRules`, the `attendance` factor source, and a job's `warningsBeforeTermination` and
  `warningMessageKey`.

Nothing is removed and nothing becomes required, so every document valid before is valid now.
`formatVersion` stays `2`. `contractVersion` moves `0.25.0` → `0.26.0`, and the content contract
`0.5.0` → `0.6.0`.

The schema states types. That a number must be whole, positive or in range is a rule about values,
which the engine checks when it loads a campaign.

## Adoption order

The engine vendors this repository's campaign schema, and this repository generates that schema from
the engine. Neither depends on the other at run time. The generator reads the engine's type
declarations, never its vendored schema, so each step below uses only what the one before produced:

1. This repository merges the schema generated from the development build.
2. The engine vendors that schema, recording the commit here and the file's sha256 in
   `campaign.pin.json`, and merges.
3. The engine cuts its `0.22.0` candidate. This repository vendors that archive in place of this
   one and regenerates, as for every release; only the version named in `$comment` should change.
4. The engine's release workflow runs this repository against the candidate, then publishes.

**Still a stand-in for GitHub Packages.** What is missing is a GitHub Packages read token in this
repository's CI, so the `file:` devDependency continues to stand in for the registry reference.
Vendoring buys the property it always did: arity, schema projection, and `EngineResolutionFailed`
all run against real package resolution rather than a mock.

**Follow-up, not this PR's to close:** configure a GitHub Packages read token for CI, then replace
this `devDependency` with the plain registry reference and delete this file.

**Note on the registry's version list:** GitHub Packages holds `0.4.0`, `0.5.0`, `0.8.0`,
`0.12.0`, `0.13.0`, `0.14.0`, `0.15.0`, `0.16.0`, `0.17.0`, `0.18.0`, `0.19.0`, `0.19.1`, `0.19.2`,
`0.19.3`, `0.19.4`, `0.19.5`, `0.19.6`, `0.20.0` and `0.21.0`.
There is no published `0.6.x`, `0.7.x`, `0.9.x`, `0.10.x` or `0.11.x`.
