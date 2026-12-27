# Upstream contribution

The same TUI work is offered to [Prism-Shadow/penguin-harness](https://github.com/Prism-Shadow/penguin-harness)
as a patch. This branch (`open-source`) exists for the standalone derivative; the
upstream contribution uses the clean `feat/tui` branch plus these artifacts:

- `penguin-tui-feature.patch` — the TUI overlay against upstream **v0.2.23**
  (3760 lines, 16 files: 11 `src/tui/` modules incl. the CLI-side `messages.ts`,
  `commands/tui.ts` as a `@Component`, `test/tui.test.ts`, plus the
  `render.ts` / `package.json` integration hunks); generated with
  `git diff 548102bc9..feat/tui --output=<file> -- packages/cli` (the upstream
  v0.2.23 tag; locally materialized as a synthetic commit whose tree SHA matches
  the tag's bit-for-bit) and verified with `git apply --check` in a scratch
  worktree of that baseline.
- `penguin-tui-pr-description.md` — the PR description: what, why this shape (zero new
  dependencies; renderer inheritance; chat-identical semantics), files, verification
  evidence, reviewer notes.

Since upstream v0.2.8 the CLI itself talks to the local server (`ServerClient` + SSE +
`watchTask`), which the TUI rides — the patch adds no transport code of its own, which
keeps the "no protocol duplication" claim even stronger.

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
