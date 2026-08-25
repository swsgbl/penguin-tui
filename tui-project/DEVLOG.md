# Development log

Reverse-chronological. Each entry lists the commits it produced (`git show` for detail);
the honest account, including mistakes that user testing caught.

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
