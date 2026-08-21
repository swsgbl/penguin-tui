# Upstream contribution

The same TUI work is offered to [Prism-Shadow/penguin-harness](https://github.com/Prism-Shadow/penguin-harness)
as a patch. This branch (`open-source`) exists for the standalone derivative; the
upstream contribution uses the clean `feat/tui` branch plus these artifacts:

- `penguin-tui-feature.patch` — `git diff 206612c..feat/tui` (3223 lines, 17 files);
  verified with `git apply --check` against a pristine baseline checkout.
- `penguin-tui-pr-description.md` — the PR description: what, why this shape (zero new
  dependencies; renderer inheritance; chat-identical semantics), files, verification
  evidence, reviewer notes.

## Design points upstream reviewers care about

1. **No new dependencies** — raw ANSI + `node:readline`, matching the CLI's philosophy.
2. **No protocol duplication** — `TuiRenderer extends StreamRenderer`.
3. **Chat is untouched** — the TUI is purely additive.
4. **Marker-level Web compatibility** — handoff/model-switch/skills use core's own
  marker blocks, so traces render identically.
5. **Mouse tracking never enabled** — native selection/clipboard preserved; the wheel
   arrives as ↑/↓ via alternate scroll (`?1007h`).

## Submitting (from a machine with `gh` authenticated)

```sh
gh repo fork Prism-Shadow/penguin-harness --clone=false
git push <fork> feat/tui
gh pr create --repo Prism-Shadow/penguin-harness \
  --head <fork-owner>:feat/tui --title "feat(cli): add full-screen terminal UI (penguin tui) with live i18n" \
  --body-file penguin-tui-pr-description.md
```
