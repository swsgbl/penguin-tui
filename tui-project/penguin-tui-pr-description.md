# feat(cli): add full-screen terminal UI (`penguin tui`) with live i18n

## What

Adds `penguin tui`, a full-screen terminal interface for chatting with an Agent in the
modern agent-CLI style, and its own `tui` section in both i18n catalogs (en/zh),
switchable live with `/lang <en|zh>`.

Layout, top to bottom:

- welcome banner (version, Agent, model, workspace) and a scrollable transcript viewport
- one-row status line — animated spinner with elapsed time while a task runs (a
  distinct "thinking…" phase while the model reasons — the reasoning stream itself
  stays out of the transcript), or a scroll-back note (PageUp/PageDown scroll)
- slash-command popup (opens on `/`): filters as you type, ↑/↓ move the highlight,
  Tab completes the highlighted name, Enter runs a complete command name directly (a
  bare /lang toggles between the two languages and persists the choice — user
  environment via setx on Windows, shell startup file elsewhere; /model switches are
  saved as the Project's default model so the next launch starts on them), Esc closes
  until the next keystroke; descriptions are localized
  descriptions are localized
- rounded accent-colored input box with a dim placeholder — Enter sends, Shift+Enter /
  Ctrl+J inserts a newline, Up/Down scroll the transcript (the
  mouse wheel arrives as these keys and must never touch the input box), Ctrl-P/N
  browse input history, Ctrl-A/E/W/U/K do readline-style line editing, bracketed paste inserts whole
  blocks; while a task runs the box stays editable and Enter queues the text as steering
- dim footer — model · workspace · key hints

Extras over the layout:

- Every enumerable command opens an interactive picker (the slash-menu popup with a
  free-text filter, ↑/↓, Enter, Esc): bare `/model`, `/agent`, `/skills` and
  `/thinking`. `/model [<n|provider/id|id>]` still switches directly — a new Session keeps the transcript while the old one
  stays resumable; a provider without credentials errors and keeps the current Session.
- `/agent [<id>]` hands the conversation to another Agent and `/skills [<name>…|off]`
  toggles Skills attached to every message — aligned with the Web composer's commands
  down to the markers: handoffs lead with core's `[handoff_from]` origin block, model
  switches with `[model_switch_from]`, and selected Skills wrap prompts in
  `[use_skills]`, so Traces render identically across the TUI and the Web app.
- Mouse tracking is deliberately never enabled: with it on, the terminal hands every
  drag to the app and native selection / clipboard paste stop working. The wheel arrives
  as ↑/↓ keys through the terminal's alternate-scroll mode (?1007h) instead; a stray
  SGR-sequence guard (`SgrMouseFilter`) still sits ahead of readline and reports a bare
  Escape directly (60 ms) rather than letting readline sit on it for its 500 ms escape
  timeout.

## Why this shape

- **Zero new dependencies.** The TUI is built on `node:readline` keypress events, the
  existing `PasteFilter`, and raw ANSI output — consistent with the CLI's existing
  no-color-library approach and the project's minimal-dependency philosophy. A small
  `SgrMouseFilter` Transform (same position in the pipeline as `PasteFilter`) decodes
  SGR mouse-wheel sequences before readline can misparse them, and reports a bare Escape
  directly after a 60 ms hold instead of letting readline sit on it for its 500 ms escape
  timeout.
- **No protocol duplication.** `TuiRenderer` *extends* `StreamRenderer`; its output stream
  is a transcript buffer instead of stdout. Streaming segments, the screen lock,
  call/output pairing, collapsing, approval de-duplication, and `[stats]` behave exactly
  as in `chat` because it is the same code. The only override is `setInputHold` (a no-op):
  the REPL uses it to keep streamed output from scribbling over a half-typed readline
  line, while the TUI's input box is a separate screen region.
- **Same conversation semantics.** The main loop mirrors `commands/chat.ts`: same slash
  commands (`/goal`, `/compact`, `/clear`, `/thinking`, `/verbose`, `/exit`), the same
  `decideSigint` Ctrl-C state machine, the same `runTask` consumption loop, same
  `--resume` handling. Approval is answered with single keys (`y`/`n`/Enter) instead of a
  typed answer. Typing mid-run steers the running Task, exactly like the REPL.
- **Menu, editor, keymap and width math are pure modules.** `slash-menu.ts`, `editor.ts`,
  `keymap.ts` and `width.ts` hold no terminal I/O, so the autocomplete state machine,
  multiline editing, key translation and ANSI-aware wcwidth/clip/wrap (CJK-correct) are
  all unit-tested directly. The popup also caps its height to the terminal so it can
  never push the layout off-screen.
- **i18n follows the existing convention.** The new `tui` message section lives in
  `i18n.ts` next to the others, resolved from `PENGUIN_LANG`. `/lang` updates the env var
  in-process and rebuilds the renderer with the new message set (the same recreate-pattern
  `/clear` already uses); persistence stays with `penguin config lang`.

## Files

- `packages/cli/src/tui/` — `width.ts` (ANSI-aware wcwidth/clip/wrap, CJK-correct),
  `transcript.ts` (scrollback buffer + writable), `editor.ts` (multiline input state
  machine), `keymap.ts` (keypress → action mapping), `slash-menu.ts` (command popup
  state machine), `model-picker.ts` (`/model` argument resolution), `sgr-mouse.ts`
  (stray-SGR guard + fast Escape), `screen.ts` (layout painter), `tui-renderer.ts`,
  `app.ts` (wiring + main loop)
- `packages/cli/src/commands/tui.ts`, `index.ts` — command registration
- `packages/cli/src/i18n.ts` — `tui` message section incl. menu descriptions (en/zh)
- `packages/cli/test/tui.test.ts` — 47 unit tests (width math, transcript, editor,
  keymap, slash menu, model picker, screen byte contract, mouse guard, i18n parity)
- `packages/docs/content/cli.{en,zh}.md` — `penguin tui` section
- `changelog/unreleased/2026-08-20-tui.{md,zh.md}` — bilingual entry

## Verification

- `pnpm typecheck` (all packages) — clean; `pnpm build` (all packages) — clean;
  `pnpm format:check` — clean
- `pnpm test` (all 9 packages) — pass; the CLI's 323 include 42 TUI unit tests
  (width math, transcript, editor, keymap, slash menu, mouse filter, i18n parity).
  The keymap tests use the exact event shapes Node's keypress decoder emits
  (verified with a probe: a literal LF arrives as `name: "enter"`, which is why
  Ctrl+J is matched by the decoded character, not the key name).
- PTY end-to-end (Windows), 46 assertions across two suites, run against the
  installed global `penguin` binary: boot renders banner/box/placeholder/footer; the
  `/` menu opens, filters by prefix, Tab-completes `/lang ` and submits; a bare `/lang`
  runs directly and prints its usage without an error; Enter accepts a partial name and
  runs a complete `/help`; Esc closes the menu and it reopens on the next keystroke;
  `/model` lists, switches by `provider/id`, reports unknown ids, survives a switch to
  a credential-less provider, and no-ops on the current model; Ctrl+J inserts a newline;
  PageUp/PageDown drive the scroll indicator; Up recalls input history; bracketed paste
  inserts as a block; Ctrl-C clears input, interrupts a running Task, and drives the
  exit confirmation (`y` exits); `/thinking` and `/verbose` work; a zh cold boot renders
  the Chinese UI; a 12-row terminal caps the menu to the available height; a real model
  round-trip streams the reply with `[stats]`; typing mid-run queues steering; non-TTY
  invocation refuses with exit code 1.

## Notes for reviewers

- `penguin chat` is untouched; users who prefer the REPL keep it. The TUI is additive.
- `decideSigint` is imported from `commands/chat.ts` (already exported) rather than
  duplicated.
- Mouse clicks are decoded but dropped (wheel only) — there is no click target yet; the
  filter keeps the door open for click-to-focus/place later.
