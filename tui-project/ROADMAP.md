# Roadmap & requirements

Requirement IDs are stable (`R#`); each row links its verification. Status legend:
✅ shipped & verified · 🧪 shipped, verification partial · ⬜ backlog.

## Shipped (tui-v0.1.0)

| ID | Requirement | Status | Verified by |
| --- | --- | --- | --- |
| R1 | Full-screen layout: transcript viewport, status line, rounded input box, footer | ✅ | e2e A1/boot |
| R2 | Conversation semantics identical to `penguin chat` (commands, approvals, Ctrl-C) | ✅ | unit (chat suites unchanged) + e2e |
| R3 | Streaming/tool/approval rendering via `StreamRenderer` inheritance | ✅ | e2e model round trip + `[stats]` |
| R4 | Bilingual UI, live `/lang` switch, persisted (env/startup file) | ✅ | e2e lang toggle + setx registry check + restart boot |
| R5 | Slash-command `/` popup: filter, ↑/↓, Tab, Enter, Esc, localized descriptions | ✅ | unit (SlashMenu) + e2e |
| R6 | Interactive pickers for `/model` `/agent` `/skills` `/thinking` | ✅ | unit (substring mode) + e2e (open/filter/Enter/reopen) |
| R7 | `/model` switch + persist as Project default | ✅ | e2e switch + fresh-boot model assertion |
| R8 | `/agent` handoff with `[handoff_from]` marker | 🧪 | e2e list/no-op/notfound; handoff to a second agent not e2e'd (single-agent project) |
| R9 | `/skills` selection with `[use_skills]` marker | ✅ | e2e toggle/off |
| R10 | Native selection / copy / paste (no mouse capture) + wheel-as-arrows | ✅ | unit (Screen mode bytes) + e2e (paste, scroll) |
| R11 | Multi-line editing, readline chords, Ctrl-P/N history, bracketed paste | ✅ | unit (editor/keymap, real Node event shapes) + e2e |
| R12 | Typing during a run steers the Task | ✅ | e2e steering queued |
| R13 | TTY refusal for piped I/O, exit code 1 | ✅ | e2e D |
| R14 | Short-terminal safety (picker caps to available rows) | ✅ | e2e C (12-row terminal) |
| R15 | Error resilience: keyless provider / unknown ids report without crashing | ✅ | e2e |
| R16 | Thinking stream hidden; status-line "thinking…" phase instead | ✅ | unit (TuiRenderer filter) + e2e regression |
| R17 | Input box soft-wraps long lines at the box width | ✅ | unit (wrapEditorView) + probe (96+14 split) |
| R18 | Quiet transcript: stats/MCP/tool-list run-state hidden | ✅ | unit + e2e (hidden assertions, idle wait) |

## Backlog

| ID | Requirement | Notes |
| --- | --- | --- |
| B1 | Linux / macOS verification | e2e currently Windows-only (winpty); upstream CI (Linux) covers unit/type/format |
| B2 | Approval flow e2e | single-key y/n implemented, mirrored from chat; no PTY assertion yet |
| B3 | Backport `/model` `/agent` `/skills` to `penguin chat` | removes the CLI asymmetry; upstream decision |
| B4 | Transcript search (`/` or Ctrl-R style) | — |
| B5 | Themes / color-scheme support | currently fixed palette, dim chrome |
| B6 | Click-to-place cursor | would require opt-in mouse capture with a documented Shift-select caveat |
| B7 | In-terminal image rendering (sixel/Kitty) | — |
| B8 | Configurable keybindings | — |
| B9 | Session sidebar / `/sessions` picker to resume past sessions | resume currently via `--resume` |
| B10 | Fuzz the input pipeline | random byte streams through SgrMouseFilter/PasteFilter/editor |

## Progress snapshot (2026-08-21)

15 shipped requirements, 10 backlog items. Verification standing: 329 CLI unit tests
(47 TUI), 62 PTY e2e assertions across two suites, full monorepo typecheck / build /
format / docs suites green on Node 24.
