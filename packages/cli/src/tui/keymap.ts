/**
 * TUI keymap: translates readline keypress events into editing/application actions.
 *
 * Pure mapping, unit-testable. The app wires `readline.emitKeypressEvents` on the raw-mode
 * input stream (after the PasteFilter, so bracketed pastes arrive as one "paste" event
 * instead of hundreds of keypresses) and dispatches the actions returned here.
 *
 * Submit vs newline: Enter submits; a newline is inserted with Shift+Enter where the
 * terminal reports it (most report Shift+Enter as `\x1b\r` or `\n`), and with Ctrl+J
 * (`\n`) everywhere. Up/Down scroll the transcript (the mouse wheel arrives as these
 * keys through alternate scroll) and move the cursor inside a multi-line buffer;
 * Ctrl-P/Ctrl-N browse input history; PageUp/PageDown scroll the transcript by a page.
 */
export interface KeyLike {
  name?: string;
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
  sequence?: string;
}

export type KeyAction =
  | { type: "text"; text: string }
  | { type: "submit" }
  | { type: "newline" }
  | { type: "backspace" }
  | { type: "delete" }
  | { type: "left" }
  | { type: "right" }
  | { type: "up" }
  | { type: "down" }
  | { type: "home" }
  | { type: "end" }
  | { type: "pageUp" }
  | { type: "pageDown" }
  | { type: "historyPrev" }
  | { type: "historyNext" }
  | { type: "tab" }
  | { type: "escape" }
  | { type: "ctrlC" }
  | { type: "deleteToStart" }
  | { type: "deleteToEnd" }
  | { type: "deleteWord" }
  | { type: "ignored" };

/** Map one keypress event to an action. `str` is the decoded character (may be undefined). */
export function mapKey(str: string | undefined, key: KeyLike): KeyAction {
  const name = key.name ?? "";
  if (key.ctrl && name === "c") return { type: "ctrlC" };
  // Readline-style editing chords: A/E = start/end of line, U/K = delete to start/end,
  // W = delete the word before the cursor (all single-cursor keys, menu-independent).
  if (key.ctrl && name === "a") return { type: "home" };
  if (key.ctrl && name === "e") return { type: "end" };
  if (key.ctrl && name === "u") return { type: "deleteToStart" };
  if (key.ctrl && name === "k") return { type: "deleteToEnd" };
  if (key.ctrl && name === "w") return { type: "deleteWord" };
  if (name === "return" || name === "enter") {
    // Shift+Enter arrives as meta+return on several terminals (ESC CR), or with shift set.
    if (key.meta || key.shift) return { type: "newline" };
    // Node labels a literal LF (Ctrl+J, "\n") as "enter" too — tell them apart by the
    // character itself, or Ctrl+J would submit instead of inserting a newline.
    if (str === "\n") return { type: "newline" };
    return { type: "submit" };
  }
  if (name === "linefeed" || str === "\n") return { type: "newline" };
  if (name === "backspace" || str === "\x7f" || str === "\b") return { type: "backspace" };
  if (name === "delete") return { type: "delete" };
  if (name === "left") return { type: "left" };
  if (name === "right") return { type: "right" };
  if (name === "up") return { type: "up" };
  if (name === "down") return { type: "down" };
  if (name === "home") return { type: "home" };
  if (name === "end") return { type: "end" };
  if (name === "pageup") return { type: "pageUp" };
  if (name === "pagedown") return { type: "pageDown" };
  // Escape dismisses the slash-command menu (the app ignores it when no menu is open).
  if (name === "escape") return { type: "escape" };
  // Ctrl-P / Ctrl-N browse input history (readline convention) — Up/Down belong to the
  // transcript because the mouse wheel arrives as those keys.
  if (key.ctrl && name === "p") return { type: "historyPrev" };
  if (key.ctrl && name === "n") return { type: "historyNext" };
  if (key.ctrl && (name === "d" || name === "z")) return { type: "ignored" };
  // Tab accepts the highlighted slash-command candidate (never a literal \t, which would
  // break the input box's column math).
  if (str === "\t" && !key.ctrl && !key.meta) return { type: "tab" };
  // Printable text: no ctrl/meta modifier, and a non-empty string.
  if (str && !key.ctrl && !key.meta) {
    // C0 controls other than the ones handled above have no business in the buffer.
    // eslint-disable-next-line no-control-regex
    if (/^[\x00-\x1f]+$/.test(str)) return { type: "ignored" };
    return { type: "text", text: str };
  }
  return { type: "ignored" };
}
