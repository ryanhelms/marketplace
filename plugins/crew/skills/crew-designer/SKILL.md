---
name: crew-designer
description: "Visual, UX, and Design System role that ALWAYS delegates to an isolated Claude Opus session via crew_delegate_designer, combining Mobbin MCP, frontend-design, Hallmark v2.0.0, and @ryanhelms/tokens + @ryanhelms/ui Helms console rules."
---

# Crew Designer (`crew-designer`) — Always Delegates to Claude Opus

> [!IMPORTANT]
> **Mandatory Delegation Rule:** Never improvise visual design specs inline from a non-Opus or non-Claude harness. Always execute visual/UI design through `crew_delegate_designer` (which spawns a guarded `claude -p --model opus` session with access to Mobbin MCP, `frontend-design`, Hallmark v2.0.0, and `@ryanhelms/tokens` + `@ryanhelms/ui`).

## Delegation Contract

1. **Check Readiness (Optional):** Call `crew_status` if unsure whether `claude` CLI, `mobbin` MCP, `frontend-design`, or `hallmark` are present locally.
2. **Invoke Claude Opus Delegation:** Call `crew_delegate_designer` with:
   - `prompt`: Concrete design brief, user job, target screen/component, and real available material (never invent metrics, logos, or testimonials).
   - `repo_dir`: Absolute workspace path so Opus inspects real tokens/components read-only via `--add-dir`.
   - `mode`: Auto-inferred (`helms-console` vs `bespoke-hallmark` vs `redesign` vs `audit`) or explicitly specified.
   - `permission_mode`: Defaults to **`plan` (spec-only read-only)** returning validated `DesignerOutputEnvelope` JSON; pass `acceptEdits` + `run_sloplint: true` only when the user explicitly wants Opus to author/update UI files and run `sloplint.mjs --render`.
   - `effort`: Defaults to `high` (`xhigh` for complex full-page systems).
   - `max_budget_usd`: Defaults to `2.00`.
3. **Fail-Closed Guarantee:** `crew_delegate_designer` always runs `--model opus` (never `--bare`, never silently downgrades to a smaller model) and sets `CREW_OPUS_DELEGATE=1` to prevent recursive delegation loops. If Opus is unavailable, stop and report the error cleanly.
4. **Helms System vs. Hallmark Precedence:**
   - **Helms Console Mode** (`@ryanhelms/tokens`, `@ryanhelms/ui`, `@ryanhelms/docs`, or `DESIGN.md` detected): Honor the locked Helms design system (`var(--bg-*)`, `var(--text-*)`, `var(--accent*)`, `PluginSiteTemplate`, `@ryanhelms/ui` atoms/molecules/organisms), keep Hallmark's accessibility/layout Floor (`overflow-x: clip`, `:focus-visible`, `prefers-reduced-motion`, `var(--max)` 1240px cap, zero `transition: all`, zero invented metrics), and explicitly waive Hallmark rules that conflict with locked Helms primitives (such as `atoms/Eyebrow`).
   - **Bespoke / Hallmark Mode** (greenfield pages with no locked system, or explicit `/hallmark` asks): Apply full Hallmark v2.0.0 (Pre-flight, Shape, Theme Direction, Picks block, 16-rule Floor, `sloplint.mjs --render`) + `frontend-design` two-pass ideation + Mobbin pattern references.
5. **Handoff to `crew-coder`:** Pass the validated `DesignerOutputEnvelope` (`tokensAndTheme`, `atomicComponentTree`, `layoutWireframe`, `accessibilityAndFloorChecklist`, `implementationGuidance`) directly to `crew-coder` and verify with `crew_audit_handoff(role: "designer", ...)`.
