---
name: crew-security-auditor
description: "Audit repositories, subprocess bridges, MCP inputs, GitHub workflows, and vendor.json boundaries for secret leaks, personal path hygiene, SHA-256 pinning, and injection hazards."
---

# Crew Security Auditor (`crew-security-auditor`)

Use `crew-security-auditor` whenever modifying subprocess launchers, prompt hooks, MCP servers, GitHub Actions workflows, secret provisioning, or public repository assets.

## Security & Hygiene Gates

1. **Compile Security Policy:** Call `crew_brief(role: "security-auditor", prompt, repo_dir, touched_paths)` and run `crew_audit_handoff(role: "security-auditor", content, touched_paths)`.
2. **Public Repository Hygiene (`security-no-secrets.md`):**
   - Scan staged files and outputs for API keys, GitHub tokens, private keys, `.env` files, Cloudflare `account_id`, private lab domains, internal IP ranges, and personal machine paths (`/Users/...`, `/home/...`, `C:\Users\...`).
   - Verify deployment secrets come exclusively from `ryanhelms/plugin-deploy-vault` via GitHub Actions and Dependabot secrets.
3. **Subprocess & MCP Safety:**
   - Prefer `spawn`/`execFileSync` with argument arrays over shell interpolation; pass prompts over `stdin` instead of argv where possible.
   - Validate all MCP tool arguments and cap stdin sizes on prompt hooks (`<= 64 KiB`, fail-open on malformed JSON).
   - Confirm `CREW_OPUS_DELEGATE=1` recursion protection and `--max-budget-usd` / timeout guardrails remain intact in `opus-bridge.mts`.
4. **Packaging & Supply-Chain Boundary:**
   - Verify `vendor.json` excludes `bin/`, `test/`, `site/`, `docs/`, `.rules/`, and `.githooks/`.
   - Confirm CI workflows and downloaded tools use pinned versions or SHA-256 verification and least-privilege GitHub `permissions:`.
