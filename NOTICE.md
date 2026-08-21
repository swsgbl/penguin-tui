# NOTICE

This product includes software developed as part of **PenguinHarness**
(https://github.com/Prism-Shadow/penguin-harness), licensed under the Apache License,
Version 2.0 (see [LICENSE](LICENSE)).

This repository is a community derivative prepared by the `penguin tui` contributors.
It is based on the upstream v0.2.3 source tree and adds the `penguin tui` full-screen
terminal interface under `packages/cli/src/tui/` and related files. The complete set of
changes relative to the upstream baseline is reproducible with
`git diff 206612c..HEAD -- packages/cli packages/docs changelog`.

## Attribution & credits

- **PenguinHarness** — the entire platform this work builds on (Agent SDK, server, Web
  app, CLI). All TUI rendering inherits its `StreamRenderer` protocol handling verbatim.
- **Claude Code** (Anthropic) — UI conventions this terminal interface takes inspiration
  from: the slash-command popup, the braille spinner with elapsed time, the rounded
  input box with placeholder, command pickers. No code was copied; only interaction
  patterns are emulated in original code.
- **xterm / VT100 control sequences** — alternate screen (`?1049`), bracketed paste
  (`?2004`), alternate scroll (`?1007`), SGR mouse encoding — as specified by
  [xterm's ctlseqs](https://invisible-island.net/xterm/ctlseqs/ctlseqs.html) and
  implemented by Windows Terminal, mintty, iTerm2 and others.
- **GNU Readline** — the editing key conventions (Ctrl-A/E/W/U/K/P/N) reproduced so
  muscle memory carries over.
- **wcwidth conventions** — East-Asian wide-character column arithmetic follows the
  Unicode East Asian Width property, as popularized by
  [wcwidth.c](https://www.cl.cam.ac.uk/~mgk25/ucs/wcwidth.c).

## Compliance statements

- **License.** Apache-2.0 continues to apply to the whole tree. Derivative work is
  marked above; no additional restrictions are imposed.
- **No affiliation.** This project is not affiliated with, endorsed by, or sponsored by
  the PenguinHarness authors or Anthropic. "PenguinHarness" and product names belong to
  their respective owners; they are used here for identification and interoperability
  only (nominative fair use).
- **No proprietary code.** Every line added by this project is original; no code from
  Claude Code, Ink, or any other product is included or required.
- **Data & privacy.** The TUI runs locally and writes only to the PenguinHarness data
  root (`PENGUIN_HOME` / `~/.penguin/data`): Traces, project config, and — when you
  invoke `/lang` — one user environment variable / one marked block in your shell
  startup file. No telemetry, no network calls beyond the model providers you configure.
- **Trademark disclaimer.** All trademarks referenced are the property of their
  respective owners.
