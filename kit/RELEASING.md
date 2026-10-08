## Commits and releases
Every repo in the lab workspace (`lab`, `lab-infrastructure`, `marketplace` and each
`<plugin>-plugin`) uses the same release kit, synced from `marketplace/kit` by
`marketplace/scripts/sync-kit.sh`. Edit the kit there, never a copy.

- **Commits** follow [Conventional Commits](https://www.conventionalcommits.org), enforced by
  `.githooks/commit-msg` (`core.hooksPath=.githooks`; `scripts/bump.mjs` sets it if a clone lacks it).
- **Versions** follow [Semantic Versioning](https://semver.org): `feat` is minor, `fix`/`perf`/`revert`
  is patch, `feat!:` or a `BREAKING CHANGE:` footer is major. Other types do not release on their
  own but are listed in the next release.
- **Release**: `scripts/bump.mjs` (`--dry-run` to preview). [git-cliff](https://git-cliff.org)
  (`cliff.toml`, run through `npx`, nothing to install) picks the version and renders every commit
  since the last `vX.Y.Z` tag as a new `CHANGELOG.md` section, led by any hand-written `[Unreleased]`
  notes. The script then sets the version file (`VERSION`, `package.json` or `marketplace.json`)
  and every publishable `package.json` in the repo (such as `lab-infrastructure/infra-cli`),
  commits, tags and pushes.
- **Plugins**: `scripts/build.sh` rebuilds from `../lab-infrastructure` (an MCP bundle and/or the
  files in `build.map`) and commits with the highest type among the source commits. A commit in
  `lab-infrastructure` that touches a plugin's sources deploys it automatically (`post-commit` hook
  → `marketplace/scripts/deploy.sh --affected HEAD`): build, plugin release, vendor, and a marketplace
  release whose changelog includes the plugin's. `LAB_AUTODEPLOY=0` skips it once.
