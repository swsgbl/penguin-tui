# Testing

How `penguin tui` is verified. Principle: every claim is backed by a command that was
actually run against the artifact that ships (the deployed `penguin` binary, not just
the source tree).

## Unit tests

```sh
corepack pnpm --filter @prismshadow/penguin-cli test     # 31 files / 436 tests
```

**Locale quirk:** upstream tests assert English `t.*` strings, and `defaultMessages()`
resolves from the environment — on a zh-CN machine run with `PENGUIN_LANG=en` or 13
`server-commands.test.ts` cases fail on translated output. Not a code path difference.

Pure modules are tested directly (`width`, `transcript`, `editor`, `keymap`,
`slash-menu`, `model-picker`, `sgr-mouse`, `Screen.enter/exit` byte contract). Two
rules learned the hard way:

- **Keymap tests use Node's real event shapes.** A probe
  (`emitKeypressEvents` on a `PassThrough`) captured what Node actually emits — e.g. a
  literal LF (Ctrl+J) arrives as `name: "enter"` — and the tests assert against those
  shapes, not invented ones. Trusting invented shapes once shipped a Ctrl+J that
  submitted instead of newline.
- **Terminal-mode bytes are asserted on `Screen` output**, not through a PTY: ConPTY
  swallows DECSET sequences, so `?1007h`-present / `?1000h`-absent can only be verified
  at the source.

## Full monorepo chain (CI parity)

```sh
corepack pnpm -r typecheck && corepack pnpm format:check && corepack pnpm -r test && corepack pnpm -r build
```

`sh scripts/test-installer.sh` is intentionally skipped: the TUI diff touches no
installer or release workflow.

## PTY end-to-end

Two suites drive the **deployed global `penguin` binary** through a real pseudo-terminal
(`pywinpty`), typing keystrokes and asserting on the painted screen:

| Suite | Checks | Covers |
| --- | --- | --- |
| `tui-e2e-global.py` | 8 | boot (banner, rounded box, placeholder, footer), spinner during a real run, real model round trip, `/lang zh` live switch, clean exit |
| `tui-e2e-full.py` | 38 | boot, `/` menu, pickers (open/filter/Enter/reopen), `/model` full matrix, `/agent`, `/skills`, `/lang` toggle+persist, steering, real model round trip, history, paste, scroll, restart persistence (fresh boot model + registry `PENGUIN_LANG`), clean exit |
| `tui-e2e-extra.py` | 24 | Ctrl+J newline, Ctrl-C clear/interrupt/exit-confirm, PgUp/PgDn, `/thinking` picker, `/verbose`, `/clear`, zh cold boot, 12-row terminal menu capping, non-TTY refusal + exit code |

Run (needs the `pywinpty` venv — rebuilt 2026-09-14 at `G:\KimiData\kimi\workspace\.e2e-venv`;
pass a `.cmd` or `.js` entry point):

```sh
"G:\KimiData\kimi\workspace\.e2e-venv\Scripts\python.exe" tui-e2e-global.py
```

E2E authoring rules (each one cost a debugging session):

- Never assert `^`-anchored line patterns against a painted screen — full-repaint rows
  are separated by cursor-addressing sequences that vanish under ANSI stripping.
- Never assert on the head of a long list (model/skills catalogs) — one coalesced paint
  scrolls it out of the viewport before the first poll; assert on the tail.
- The bare-Escape hold is 60 ms: sleep after sending Esc before typing more.
- Two Enters in one write race the async command loop; write them separately.
- The transcript is quiet (no `[stats]` line since tui-v0.2.1), and the last spinner
  frame stays painted after the task ends: detect "run finished" by the reply text
  arriving, then WAIT (~4 s) before sending commands — the reply streams before the
  task settles, and a command typed mid-run is (correctly) steering or an intercepted
  slash command, not an immediate action.

## Manual smoke

`penguin tui` → `/help` → `/model` (picker) → a real prompt → wheel/`↑` scroll →
drag-select text (native) → `/exit`.
