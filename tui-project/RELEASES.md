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
| *(unreleased)* tui-v0.4.1 | 2026-12-26 | upstream v0.2.23 | Rebased across four releases (v0.2.20–23). The overlay rode cleanly under upstream's render additions (image placeholders, in-place model-switch handoff rendering); the frozen upstream lockfile is pinned to stop pnpm re-resolution from introducing duplicate `@types/hast` (breaks `packages/ui`'s closure check). Trees-API sync (4202 changed/added, 1473 removed, 0 failures); synthetic v0.2.23 baseline whose tree SHA matches the tag bit-for-bit; CLI suite 776/784 green; PTY e2e 8/8 on the deployed CLI against the live desktop server. |
| *(unreleased)* tui-v0.4.0 | 2026-11-27 | upstream v0.2.19 | Ported across eight releases (914 commits): component-command registration (`@Component` + generated table), the tui message group moved to the CLI side (the server package is an external dependency at runtime), markers via `@prismshadow/amsp`. Synced through the Trees API (blob-SHA-verified incremental fetch). e2e 8/8 on the deployed CLI. |
| *(unreleased)* tui-v0.3.1 | 2026-09-14 | upstream v0.2.11 | Rebased onto v0.2.10/11 (hooks, goal-as-plugin, machines, per-rotation context, `deepseek-flash` default). Mid-run `/lang` `/help` `/exit` stay commands instead of leaking as steering text; upstream patch kit regenerated and `git apply --check`-verified against a pristine v0.2.11 tree (3723 lines, 15 files). |
| `tui-v0.3.0` | 2026-08-29 | upstream v0.2.9 | Ported to the v0.2.8 server-transport architecture (engine rewrite: `ServerClient` + SSE + `watchTask`; pickers via REST; steering/abort via server API). UI layer unchanged. |
| `tui-v0.2.1` | 2026-08-23 | upstream v0.2.4 | Input box soft-wraps long lines; quiet transcript (stats / MCP / tool-list run-state hidden, chat/run unchanged). |
| `tui-v0.2.0` | 2026-08-23 | upstream v0.2.4 (`7018e86`) | Rebased onto upstream v0.2.4 — zero-conflict replay of all eleven TUI commits; CLI now reports 0.2.4 alongside the desktop app. |
| `tui-v0.1.0` | 2026-08-21 | upstream v0.2.3 (`206612c`) | Initial tagged release: full-screen TUI with chat-identical semantics; `/` menu; pickers for `/model` `/agent` `/skills` `/thinking`; marker-level Web compatibility; restart-persistent `/model` and `/lang`; native clipboard; steering; bilingual UI; 329 unit tests + 62 PTY e2e assertions. Commits `e3a8cd3..e038027` (10 commits). |

## Producing the next release

1. Land changes on `feat/tui` (upstream-clean; no management docs there).
2. Rebase onto the new upstream tag: download the source tarball via
   `api.github.com/repos/Prism-Shadow/penguin-harness/tarball/<tag>` (git transport is
   blocked on this network), wholesale-copy over the tree, mirror-sweep files upstream
   deleted (keep the TUI overlay), re-apply the overlay to `index.ts` / `render.ts` /
   `i18n.ts`, `corepack pnpm install`, `corepack pnpm -r build` (topological — refreshes
   the injected workspace dists typecheck resolves against).
3. Regenerate the upstream patch: diff the overlay against the pristine tarball tree
   (`git diff --no-index` per scope, header paths normalized) and verify with
   `git apply --check` inside the tarball tree.
4. Merge `open-source` from `feat/tui` (take `feat/tui` for all `packages/cli` code,
   keep this branch's README/docs/`tui-project/`), update DEVLOG/ROADMAP/RELEASES,
   tag `tui-vX.Y.Z`, push (git push is blocked — use the Git Data API script).
