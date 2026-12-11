---
name: rulebook-dashboard
description: Open the interactive Rulebook Network Dashboard (SEP-1865 MCP App side-pane / full-page Studio in Antigravity, or live local browser dashboard in Claude Code, Codex, and CLI) whenever the user says "show me the rulebook dashboard", "open rulebook studio", or asks to visualize their network of hubs, packs, rules, policies, workspaces, and harness projections.
---

# Rulebook Network Dashboard (`rulebook-dashboard`)

Activate this skill whenever the user asks to open or view the **Rulebook dashboard / studio** or wants a visual graph of their Rulebook hubs, packs, rules, executable policies, workspaces, and harness projections (e.g., *"show me the rulebook dashboard"*).

## Workflow

1. **In Google Antigravity (or any SEP-1865 MCP Apps host)**:
   - Call `rulebook_open_dashboard` (`tab: "network"` by default, or `"hubs"` / `"rules"` / `"workspaces"`, optional `focus_hub` or `search`).
   - Antigravity automatically opens/updates the interactive **Rulebook Network Dashboard** (`ui://rulebook/dashboard.html`) in the side pane (and also registers it under the **Plugins > Rulebook** global sidebar and `"+"` pane menu).
   - If the user explicitly asks to open it in an external browser window as well, pass `open_browser: true`.

2. **In Claude Code, OpenAI Codex, Cursor, or Terminal**:
   - Call `rulebook_open_dashboard(open_browser: true)` (or run `node scripts/rulebook.mjs dashboard` as a background daemon command) so the exact same interactive SVG network graph and inspector opens at `http://127.0.0.1:<port>` in the user's browser.

3. **Keep Your Chat Reply Concise**:
   - Let the interactive dashboard carry the visual detail — briefly confirm the dashboard is open and highlight only key counts or findings from the summary.
