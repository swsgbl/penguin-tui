# Development log

Reverse-chronological. Each entry lists the commits it produced (`git show` for detail);
the honest account, including mistakes that user testing caught.

## 2026-12-30 — open-source repo: upstream CI removed (workflow failure emails)

- The v0.2.19/v0.2.23 pushes carried upstream's `.github/workflows/` (14 files) into
  the standalone repo, so GitHub Actions began running upstream's CI on it —
  Nightly and Deploy Site on schedule, CI/Docker/Computer-Use-smoke on every push.
  All 41 runs failed (the standalone repo has none of upstream's runner context),
  and GitHub emailed a failure notice per run. Fix: this branch (`open-source`) now
  deletes `.github/workflows/` entirely — the standalone repo runs no CI.
  `feat/tui` keeps the workflows untouched (upstream-clean); every future merge
  from it must re-apply this deletion (same as the README/docs resolution).

## 2026-12-26 — rebased onto upstream v0.2.23 (unreleased; tui-v0.4.1 candidate)

- Four upstream releases in one hop (v0.2.20–23: fix release, browser relay +
  rsi-workbench plugin, plugin-market one-run installs + `penguin plugin
  build/link` + `agent plugin add`, agent-browser control + download resume).
  None of the three v0.2.19 architecture breaks repeated — the port was an
  overlay replay:
  - Trees-API sync v0.2.19→v0.2.23: 1420 changed + 2787 added files fetched from
    raw.githubusercontent (blob-SHA-verified, 0 failures), 1473 upstream-removed
    files deleted (no TUI file touched — `fix-snap-s2s5.py` was the only root-level
    removal). The overlay integration files arrived upstream-pristine and were
    re-edited by hand: `render.ts` (4 spots — RenderOptions docs + history
    thinking guard + StreamRenderer field/init + endTask stats guard),
    `package.json` (`@prismshadow/amsp` direct dep re-added; upstream dropped it
    from their own cli deps since their code no longer imports it), and the
    `builtin-commands.test.ts` KEYS list (`tui` between `session` and `update`;
    the new v0.2.22 commands are subcommands, the top-level set is unchanged).
  - Upstream's render additions (image placeholders deduping `[image]` echoes,
    in-place model-switch handoff lines, sessionId-aware history) coexist with
    the overlay without conflicts — the thinking guard and stats guard were the
    only overlaps.
  - New upstream `src/messages/index.ts` is a re-export facade; `Messages` still
    lives in `@prismshadow/penguin-server/cli`, so the CLI-side `withTuiGroup`
    approach stands unchanged.
- **Lockfile discipline (new lesson)**: a plain `pnpm install` after the sync
  re-resolved `@types/hast` to a second copy (3.0.4 + 3.0.5), and
  `packages/ui`'s declaration-closure check fails on any duplicated name —
  the build died there. Fix: restore the pristine upstream lockfile, hand-add
  the single `@prismshadow/amsp` importer entry for `packages/cli`, and install
  with `--frozen-lockfile`. That reproduces upstream's layout exactly.
- `packages/desktop`'s build fetches from github.com (blocked transport) —
  excluded alongside `agent-state-git`; neither is needed for the CLI/TUI.
- Baseline materialization: the Trees-API sync carries file content but no git
  objects, so the patch kit's base commit was synthesized — every upstream blob
  was already in the object store (0 fetched), `update-index --index-info` +
  `write-tree` reproduced the tag's tree SHA bit-for-bit
  (`2d430477`), and the patch was `git apply --check`-verified in a worktree of
  that baseline.
- Deploy note: the desktop app had self-updated to 0.2.23 in the interim and
  rebuilt `~/.penguin` under its own layout (`bin/penguin.cmd` entry, flat
  `lib/node_modules`) — the manual TUI dist overlay rides on top again
  (copy `packages/cli/dist/*` over `lib/dist`, keep the runtime `hmr/` dir;
  `@prismshadow/amsp@0.2.23` is already among the desktop's server deps, so no
  node_modules edit). The desktop's own server was holding the data root
  (port 57073); the scheduled web task correctly yields, and the TUI rides
  that live server.
- Verification: frozen install green; topological build green (minus the two
  excluded packages); `typecheck` green; CLI suite **776 passed / 8 skipped
  (784)** in `PENGUIN_LANG=en`; PTY e2e **8/8** on the deployed CLI (`penguin
  version` → `v0.2.23-gtui-…`), including a real model round trip through the
  desktop-held server.
- Commits: `feat/tui` `0c1076b` (sync + overlay), open-source merge `9cedb5c`;
  patch kit regenerated (3760 lines, 16 files) + apply-check verified.

## 2026-11-26/27 — rebased onto upstream v0.2.19 (unreleased; tui-v0.4.0 candidate)

- Eight upstream releases in one hop (914 commits: App Center, plugin market, theme
  packs, the amsp marker package, the kernel/component CLI). Three architecture
  changes each forced a real port decision:
  - **Component commands**: commander registration is gone; each command is a
    `@Component` class collected by a generated table. `commands/tui.ts` became one
    (`cli.tui`), and the register function now configures **the host-provided node**
    (`node(command)` then `.option/.action`) — the first PTY run died showing the
    command's own help because the old body still called `.command("tui")`, mounting
    `penguin tui tui`.
  - **i18n moved into the server package**, which the bundle keeps **external**: at
    runtime the Messages object comes from npm's `@prismshadow/penguin-server`, which
    has no TUI group — `t.tui.desc` crashed at registration. The group now lives on
    the CLI side (`tui/messages.ts`) and `runTui` merges it (`withTuiGroup`), the same
    pattern a shipped plugin's CLI module uses. The upstream server file stays
    pristine (zero-diff).
  - **Markers moved to `@prismshadow/amsp`** — all three builders the TUI uses
    survived (`buildHandoffMessage`/`buildModelSwitchMessage`/`buildSkillsMessage` in
    `@prismshadow/amsp/markers`); amsp had to become a direct cli dependency (pnpm
    isolation makes transitive imports unresolvable).
- Sync method when the tarball download keeps dying mid-stream (~15MB over a flaky
  link): the **Trees API** — diff the v0.2.11 and v0.2.19 trees by blob SHA, fetch
  only the 7195 changed files from raw.githubusercontent (CDN, resumable), verify
  each file's git blob SHA1, delete the 339 upstream-removed files. Faster and
  stronger-checked than a tarball.
- Ops traps this round: pnpm 11 ignores `package.json`'s `pnpm` field — build
  allowlists live in `pnpm-workspace.yaml` (`allowBuilds:` map, the upstream shape);
  `corepack pnpm` in scripts needs corepack shims first on PATH (`corepack enable
  --install-directory`); node-pty 1.1.0 ships **prebuilds** (no node-gyp). A stray
  `.git/logs` with a broken ACL (files owned Administrators-only) blocked commits —
  the reflog tree can be deleted and recreated with reflog off
  (`core.logAllUpdates false`).
- v0.2.19 also runs a **data-root layout migration** at server start (projects move
  one level down); a held-open workspace directory (an elevated shell's CWD) blocks
  it with EPERM — released when that shell closed, service then came up clean.
- Verification: workspace typecheck green; CLI suite 706/716 (the two fails: a
  hardcoded command list needing `tui` added — fixed; a desktop-app prompt test
  that exercises the deployed binary — green after deploy); PTY e2e 8/8 on the
  deployed v0.2.19 including a real model round trip; upstream patch regenerated
  from git (`git diff dfb44e819..feat/tui -- packages/cli`, 3757 lines, 16 files)
  and `git apply --check`-verified in a scratch worktree of the upstream tag.

## 2026-09-13/14 — rebased onto upstream v0.2.11 (unreleased; tui-v0.3.1 candidate)

- Upstream v0.2.10 was a landmark release (hooks, goal mode as a plugin, machines,
  per-rotation context assembly, DeepSeek V4.1 Flash as the default `deepseek-flash`);
  v0.2.11 repacked it. Ported by wholesale tree copy from the GitHub tarball (git
  transport is blocked on this network; api.github.com is not) plus a mirror sweep
  removing the 84 files upstream deleted, then the TUI overlay re-applied by hand:
  `index.ts` (2 lines), `render.ts` (hideThinking/quietTaskStats), `i18n.ts` (the tui
  block ×3 + the two `thinkingCurrent*` strings). Two i18n merge traps cost a
  typecheck round-trip each: upstream's `thinkingCurrent: (level) =>` is a MULTILINE
  statement (insert after its template-comma line, not the arrow line), and PowerShell
  `Set-Content -Encoding UTF8` writes a BOM that breaks pnpm's JSON parse.
- Found by the PTY e2e and fixed: any Enter mid-run was posted to /steer verbatim, so
  `/lang`, `/help`, `/exit` typed while a task ran were fed to the model as steering
  text. The submit path now keeps those four as commands mid-run (/exit quits — the
  task keeps running server-side and stays resumable); everything else still steers.
- Verification: workspace typecheck green; CLI suite 31 files / 436 tests green.
  Upstream tests assert English `t.*` strings, so on this zh-CN machine they need
  `PENGUIN_LANG=en` — an environment quirk, not a regression (43/43 with the var set).
- Deployment lessons: `~/.penguin/lib` needs BOTH new dist and reinstalled node_modules
  (the bundle imports `@prismshadow/penguin-server/machine-status` at runtime; an old
  server package fails with ERR_PACKAGE_PATH_NOT_EXPORTED), and `pnpm -r build` must
  run in topological order first so the injected workspace dists typecheck resolves
  against are fresh.

## 2026-08-28/29 — ported to upstream v0.2.8 server transport (tui-v0.3.0)

- Upstream v0.2.8 replaced the CLI's direct core-SDK calls with a server transport
  (`ServerClient` + SSE `SessionStream` + `POST /tasks` + `watchTask`). The TUI engine
  was rewritten in five phases (setup, pickers via REST, runTurn, steering via
  POST /steer, abort via POST /abort); the UI layer was untouched. v0.2.9 landed as a
  minimal direct sync (pricing label renames + token humanization).
- Model/agent/skills data now comes from the server REST API; `/model` persists via
  `PUT /api/projects/:p/models/default`; `finish()` needs `process.exit(0)` because the
  server client's keep-alive sockets hold the event loop after the UI is gone.

## 2026-08-23 — tui-v0.2.1: input soft-wrap, quiet transcript

- User reports: long input lines were clipped instead of wrapping, and the transcript
  showed machine-facing run state. Fixed both: `wrapEditorView` (pure, unit-tested)
  soft-wraps display rows with cursor mapping; `RenderOptions.quietTaskStats` plus a
  TuiRenderer event filter hide the `[stats]` line, MCP handshakes and tool-list events
  (chat/run untouched — opt-in flags). E2E lesson: with the stats line gone, "run
  finished" must be detected differentially (no new spinner frames in a 1 s window) —
  the last running frame's spinner text stays in the accumulated buffer forever.

## 2026-08-23 — rebased onto upstream v0.2.4 (tui-v0.2.0)

- Imported upstream tag v0.2.4 (commit 7018e86) as a new baseline; all eleven TUI
  commits rebased with zero conflicts. Full chain green on the new base (8-package
  typecheck/build, 334 CLI tests, 62 e2e assertions); deployed CLI now reports 0.2.4,
  matching the desktop app. One upstream server test (memory scope export/import) fails
  identically on the pristine upstream tree — documented as upstream/Windows, not ours.
- Upstream patch regenerated against the v0.2.4 baseline.

## 2026-08-22 — quiet thinking

- Hid the model's reasoning stream from the transcript: `TuiRenderer.handle` drops
  `partial_thinking` (display-only, Trace intact) and reports the phase so the status
  line shows "thinking… + elapsed"; resumed history skips thinking via a new
  `hideThinking` render option (chat/run unchanged).

## 2026-08-21 (night) — interaction depth & persistence

Commits `37fe49e`, `e038027` (plus `1587aa5`, `8b5550d`, `02b450d` earlier the same day).

- **Pickers everywhere** (`37fe49e`): bare `/model`, `/agent`, `/skills`, `/thinking`
  now open an interactive picker (free-text filter, ↑/↓, Enter, Esc). `SlashMenu`
  gained a substring match mode; one popup implementation serves all four commands.
  Found and fixed a double-Enter race while e2e-ing it: a second Enter swallowed before
  the picker opens leaves it stuck, silently eating later commands as filter text —
  Enter with a command-looking filter now re-submits it as a command.
- **Persistence across restarts** (`e038027`): user testing showed `/model` and `/lang`
  reset on reopen. `/model` now writes the Project's default model (core
  `setDefaultModel`); `/lang` on Windows now uses `setx` (the startup-file write was a
  bash-ism PowerShell never reads) and is fire-and-forget — awaiting `setx` froze the
  switch for 15+ s inside the process. Verified by e2e: fresh boot shows the switched
  model; registry holds `PENGUIN_LANG=zh`.
- **Wheel control area** (`02b450d`): wheel-as-↑/↓ had been browsing input history —
  scrolling replaced the draft with old prompts. ↑/↓ now always scroll the transcript
  (cursor movement only inside multi-line buffers); history moved to Ctrl-P/N.
- **Bare `/lang` toggles** (`1587aa5`): usage-hint output replaced by the action the
  user meant.
- **Dim input border** (`8b5550d`): coral border was the only saturated element on a
  neutral screen.

## 2026-08-21 (early) — platform alignment

Commits `760351c`, `5b44cad`.

- **Native selection restored** (`760351c`): mouse capture (added for wheel scrolling)
  broke native selection/copy — removed entirely in favor of alternate scroll `?1007`;
  `SgrMouseFilter` stays as a stray-sequence guard and the 60 ms fast-Escape path.
- **`/model`** shipped (list + switch + credential-error resilience; a keyless provider
  crashed the whole app first — the command ran outside the main loop's try/catch).
- **Web parity** (`5b44cad`): audited every input surface's slash commands (Web
  composer vs chat REPL); added `/agent` handoff and `/skills` selection using core's
  exact marker blocks so Traces render identically across surfaces.

## 2026-08-20/21 (midnight) — audit & hardening

Commits `6b20ce0`, `3ce2af4`.

- Resumed work interrupted mid-feature: slash menu + wheel + editing chords were
  complete on disk but unverified. Full-chain verification (9-package typecheck /
  tests / build, prettier, docs) plus a keypress-event probe against Node itself.
- The probe caught a real bug all unit tests had missed: Node reports Ctrl+J as
  `name: "enter"`, so the "linefeed" branch was dead code and **Ctrl+J submitted
  instead of inserting a newline** (`3ce2af4`). Lesson recorded: never trust invented
  event shapes; tests must use the decoder's real output.
- Also fixed: typing-while-running was silently dropped (the steering promise was a
  lie), Escape took ~0.5 s (readline's escape timeout), the menu could overflow short
  terminals, dead exports removed. Wrote a second e2e suite for the blind spots
  (Ctrl+J, PgUp/PgDn, Ctrl-C paths, zh cold boot, 12-row terminal, non-TTY refusal).

## 2026-08-20 (evening) — Claude Code-style redesign

Commit `6b20ce0` (continuing an interrupted session).

- Visual layer redone to the modern agent-CLI idiom: welcome banner, braille spinner
  with elapsed time, rounded accent input box, dim footer.
- Slash-command `/` menu (pure state machine + popup painter), SGR wheel decoding,
  readline editing chords. Session ended mid-integration; resumed and verified above.

## 2026-08-20 (afternoon) — initial build

Commit `e3a8cd3`.

- Core modules (width/transcript/editor/keymap/screen/renderer), `penguin tui` command
  registration, i18n section with live `/lang` switching, 21 unit tests, first PTY e2e,
  bilingual changelog + docs, upstream patch + PR description.
- Architecture chosen for upstream-acceptability: renderer inheritance, zero new
  dependencies, chat-identical semantics.
