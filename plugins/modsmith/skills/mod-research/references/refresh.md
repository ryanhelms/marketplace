# Refresh modsmith's knowledge and community data

The Mod Studio command `/mod-kb-refresh` runs `api_drift`. It reports the `$` nouns, methods, events and types the installed Claude Code added or removed since the knowledge was written, and refreshes the status line. It changes no files. Call `api_drift` directly for the same answer.

Regenerating the data is for modsmith's maintainers. It works only in a checkout of the modsmith repository, never in the installed plugin:

1. Crawl the community mods. It uses modsmith's GitHub sign-in when one is found (see `github_status`), and writes each mod's hooks sources to the gitignored `community/` folder. The number is how many mods with hooks sources to save (default 45):

```bash
node scripts/crawl.ts 45
```

2. If the Claude Code build changed, rebuild the API manifest (`src/api/manifest.json`) from a local copy of a build's `claude-code.d.ts`:

```bash
node scripts/api-manifest.ts <path/to/claude-code.d.ts> <build>
```

3. Rebuild the capability matrix (`src/api/capabilities.json`) from the crawl:

```bash
npm run capabilities
```

The matrix keeps only names in the current manifest, so rebuild the manifest first.

4. Run `npm run build && npm test` before committing the new data.
