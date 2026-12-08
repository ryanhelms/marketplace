# Playbooks

Fixes for MCP Apps that misbehave. Each playbook starts from what you see,
ranks the likely causes, gives a concrete check for each (a command or a
browser devtools step), and then the fix.

- [The app's iframe is blank](/playbooks/blank-iframe.md): a resource or
  sandbox page that never loaded, scripts the CSP blocked, a handshake that
  never finished, or content with no height or no contrast.
- [The console reports a CSP violation](/playbooks/csp-violation.md): an
  undeclared or misplaced domain, a host that narrowed it, a redirect, or the
  page's own `frame-src`.
- [Reading the UI resource returns 401](/playbooks/resource-401.md): which
  layer refused, usually a host renderer calling through an agent with no
  token.
- [Clicking in the app makes the assistant answer again](/playbooks/app-reasks-question.md):
  proxied calls sent through the chat agent, a chat message where a context update
  belongs, or the model doing the paging.
- [The app's frame is stuck at the wrong size](/playbooks/size-stuck.md):
  `size-changed` not sent or not handled, auto-resize switched off by an
  options object, a fixed `containerDimensions`, or a `100vh` feedback loop.
- [The app's colours or fonts do not match the host](/playbooks/theme-mismatch.md):
  no style variables, a style key the SDK rejects, values that do not resolve
  in the frame, or variables not mapped onto the view's own tokens.
- [Nothing happens when I click in the app](/playbooks/click-does-nothing.md):
  a `<form>` submit the frame's sandbox blocks before any handler runs, a failed
  call the view ignores, a write waiting for confirmation, or a view that opens a
  window itself. Test it in a frame sandboxed with `allow-scripts`; jsdom
  cannot.
- [Opening a link fails, or reports a failure when it worked](/playbooks/open-link-fails.md):
  a host that reads the `null` a `noopener` `window.open` always returns as a
  failure, a view that opens the window itself with no `allow-popups`, a host
  that refused the URL, or no `openLinks` capability.
