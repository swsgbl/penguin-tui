# Releases & versioning

## Scheme

- The monorepo keeps upstream's package versions (`0.2.3` at the baseline). TUI work is
  versioned with lightweight tags `tui-vX.Y.Z` on this repository's default branch.
- `X` breaks user-visible behavior or keys; `Y` adds features; `Z` fixes.
- Every release: changelog entries under `changelog/unreleased/` are dated bilingual
  pairs (upstream convention), the tag points at the commit, and `tui-project/DEVLOG.md`
  records the narrative.

## History

| Tag | Date | Base | Highlights |
| --- | --- | --- | --- |
| `tui-v0.2.1` | 2026-08-23 | upstream v0.2.4 | Input box soft-wraps long lines; quiet transcript (stats / MCP / tool-list run-state hidden, chat/run unchanged). |
| `tui-v0.2.0` | 2026-08-23 | upstream v0.2.4 (`7018e86`) | Rebased onto upstream v0.2.4 — zero-conflict replay of all eleven TUI commits; CLI now reports 0.2.4 alongside the desktop app. |
| `tui-v0.1.0` | 2026-08-21 | upstream v0.2.3 (`206612c`) | Initial tagged release: full-screen TUI with chat-identical semantics; `/` menu; pickers for `/model` `/agent` `/skills` `/thinking`; marker-level Web compatibility; restart-persistent `/model` and `/lang`; native clipboard; steering; bilingual UI; 329 unit tests + 62 PTY e2e assertions. Commits `e3a8cd3..e038027` (10 commits). |

## Producing the next release

1. Land changes on `feat/tui` (upstream-clean; no management docs there).
2. Regenerate the upstream patch: `git diff 206612c..feat/tui > penguin-tui-feature.patch`
   and verify `git apply --check` against a pristine `206612c` checkout.
3. Merge/fast-forward `open-source` from `feat/tui`, update DEVLOG/ROADMAP/RELEASES,
   tag `tui-vX.Y.Z`, push.
