# Architecture

How `penguin tui` is put together, why each decision was made, and which prior art each
piece borrows from. All paths relative to `packages/cli/src/tui/`.

## Module map

```
stdin ──> SgrMouseFilter ──> PasteFilter ──> readline keypress events
             (sgr-mouse.ts)   (../input.js)       │
                                                   v
                                             mapKey (keymap.ts)
                                                   │  KeyAction
                                                   v
 InputEditor (editor.ts) ──value──> SlashMenu (slash-menu.ts)  <── picker items
       │                                │
       v                                v
    repaint (app.ts) ──ScreenModel──> Screen.paint (screen.ts) ──> stdout (raw ANSI)
       ^
 TranscriptBuffer (transcript.ts) <── TuiRenderer (tui-renderer.ts)
       ^                                     │ extends
       └────────── runTurn <── StreamRenderer (../render.ts)
                    │
                    v
       server transport (upstream v0.2.8+, shared with penguin chat):
       ServerClient · SessionStream (SSE) · POST /tasks · watchTask · POST /steer
```

| Module | Responsibility | Pure logic (unit-tested) |
| --- | --- | --- |
| `width.ts` | ANSI-aware display width / clip / wrap, CJK-correct | yes |
| `transcript.ts` | scrollback buffer + writable stream, per-width wrap cache | yes |
| `editor.ts` | multiline input state machine (cursor, history, kill ring moves) | yes |
| `keymap.ts` | keypress event → action, using Node's real event shapes | yes |
| `slash-menu.ts` | `/` command popup **and** generic picker state machine | yes |
| `model-picker.ts` | `/model` argument resolution (number / provider-id / fragment) | yes |
| `sgr-mouse.ts` | stray-SGR guard + fast bare-Escape report | yes |
| `screen.ts` | terminal ownership (alt screen, modes) + full-repaint painter | enter/exit bytes unit-tested |
| `tui-renderer.ts` | `StreamRenderer` subclass writing into the transcript | — |
| `app.ts` | wiring, pickers, command handling, server-transport engine, main loop | covered by PTY e2e |

## Key decisions

**Renderer inheritance, not duplication.** `TuiRenderer extends StreamRenderer`; only
the output stream differs (a buffer instead of stdout) and `setInputHold` is a no-op
(the input box is a separate screen region, so nothing can scribble over a half-typed
line). Streaming segments, tool call/output pairing, collapsing, approvals and
`[stats]` behave exactly as in `penguin chat` because it is the same code. This is also
what makes the change easy to accept upstream.

**Zero new dependencies.** The whole UI is raw ANSI on `node:readline` keypress events
plus the existing `PasteFilter`. No Ink, no blessed, no chalk. Consistent with the CLI's
existing no-color-library approach and removes an entire class of supply-chain risk.

**Full repaint with absolute cursor addressing.** At terminal sizes each frame is a few
KB; partial-line editing state machines are replaced by "recompute everything, paint
everything", coalesced to one paint per tick. Transcript content only ever carries SGR
color sequences (never cursor addressing), so it can be placed at absolute rows safely.

**The mouse is never captured.** Enabling mouse tracking (`?1000`/`?1006`) hands every
drag and click to the app and breaks the terminal's native selection/clipboard (they
need a Shift modifier most users don't know about). Instead the TUI enables alternate
scroll (`?1007`): the terminal translates the wheel into ↑/↓ keys. Consequence: ↑/↓
(and the wheel) scroll the transcript, and input history lives on Ctrl-P/Ctrl-N —
readline's own convention for exactly this situation.

**Pickers reuse the slash-menu state machine.** `SlashMenu.update()` gained a
`"substring"` match mode with a free-text filter; bare `/model`, `/agent`, `/skills`
and `/thinking` feed it their item lists and an `onPick` callback. One popup, one set
of keys, four commands.

**Marker-level Web compatibility.** `/agent` handoffs open the new conversation with
core's `[handoff_from]` block, `/model` switches carry `[model_switch_from]`, selected
skills wrap prompts in `[use_skills]` — the same persisted markers the Web composer
sends, so Traces render identically on both surfaces.

**Persistence matches what a CLI user means.** `/model` writes the Project's default
model through the server REST API (`PUT /api/projects/:p/models/default`); `/lang`
writes the user environment (`setx` on Windows — the shell startup file is a bash-ism
no PowerShell reads) or the shell startup file elsewhere, fire-and-forget with a
timeout because `setx` can stall for many seconds inside the process.

**Mid-run slash commands stay commands.** A task run does not own the keyboard: Enter
while the status line spins posts plain text to `POST /steer`, but `/lang`, `/help`,
`/exit` and `/quit` are intercepted and handled as commands even mid-run (before the
fix they were fed to the model as steering text — caught by the PTY e2e, where the
reply streams before the task settles and the next keystrokes land mid-run).

**Escape latency.** A lone ESC is held 60 ms (in case an SGR sequence follows) and then
reported directly as an event; forwarding it to readline would add readline's own 500 ms
escape timeout to every Escape press.

## Borrowed prior art

| Idea | Source |
| --- | --- |
| Slash-command popup, spinner + elapsed, rounded input box, command pickers | Claude Code (Anthropic) — interaction patterns only, original implementation |
| Alternate screen `?1049`, bracketed paste `?2004`, alternate scroll `?1007`, SGR mouse | [xterm ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html); implemented by Windows Terminal, mintty, iTerm2, kitty |
| Ctrl-A/E/W/U/K/P/N editing | GNU Readline / bash conventions |
| Wide-character column arithmetic | Unicode East Asian Width, per [wcwidth.c](https://www.cl.cam.ac.uk/~mgk25/ucs/wcwidth.c) |
| Marker blocks (`[handoff_from]`, `[use_skills]`, …) | PenguinHarness core marker protocol (unchanged, reused) |
| Full-repaint architecture | common in Ink-era TUIs; chosen here for its elimination of partial-update edge cases |
