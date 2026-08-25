/**
 * TUI input editor: a small multiline line-buffer with cursor movement and history.
 *
 * Pure state machine — no terminal I/O — so it is fully unit-testable. The screen painter
 * renders `lines()` inside the input box and places the cursor at `cursor`; keypresses
 * arrive from keymap.ts as editing actions. Text is kept as JS strings indexed by UTF-16
 * code units (same indexing readline uses); surrogate pairs stay intact because edits only
 * ever happen at user-typed boundaries.
 */
import { displayWidth, wrapLine } from "./width.js";

export interface EditorCursor {
  row: number;
  col: number;
}

/**
 * Display view of the buffer for the input box: each logical line soft-wrapped to
 * `width` display columns, plus the cursor's position in that display grid (row over
 * the wrapped rows, col in display columns). Pure — unit-testable; the painter renders
 * `rows` verbatim and places the cursor from `cursorRow`/`cursorCol`.
 */
export function wrapEditorView(
  lines: readonly string[],
  cursor: EditorCursor,
  width: number,
): { rows: string[]; cursorRow: number; cursorCol: number } {
  const rows: string[] = [];
  let cursorRow = -1;
  let cursorCol = 0;
  lines.forEach((line, i) => {
    const frags = width > 0 ? wrapLine(line, width) : [line];
    const rowStart = rows.length;
    rows.push(...frags);
    if (i === cursor.row) {
      // The cursor sits at UTF-16 index `col`; its display column is the width of the
      // prefix. Locate the wrapped fragment containing that column via cumulative
      // widths (input text is plain — no escapes — so widths are additive).
      const prefixW = displayWidth(line.slice(0, cursor.col));
      let acc = 0;
      for (let f = 0; f < frags.length; f++) {
        const fw = displayWidth(frags[f] ?? "");
        if (acc + fw >= prefixW) {
          cursorRow = rowStart + f;
          cursorCol = prefixW - acc;
          break;
        }
        acc += fw;
      }
      if (cursorRow < rowStart) {
        // Degenerate empty-line wrap: clamp to the (single) fragment's end.
        cursorRow = rowStart;
        cursorCol = 0;
      }
    }
  });
  if (cursorRow < 0) cursorRow = Math.max(0, rows.length - 1);
  return { rows, cursorRow, cursorCol };
}

export class InputEditor {
  private buf: string[] = [""];
  private cur: EditorCursor = { row: 0, col: 0 };
  /** Submitted messages, oldest first; `histPos === history.length` means "editing a new line". */
  private history: string[] = [];
  private histPos = 0;
  /** The in-progress draft, stashed when the user browses history and restored on return. */
  private draft = "";

  lines(): readonly string[] {
    return this.buf;
  }

  cursor(): EditorCursor {
    return { ...this.cur };
  }

  isEmpty(): boolean {
    return this.buf.length === 1 && this.buf[0] === "";
  }

  /** The whole buffer as one message (lines joined by \n). */
  value(): string {
    return this.buf.join("\n");
  }

  clear(): void {
    this.buf = [""];
    this.cur = { row: 0, col: 0 };
    this.histPos = this.history.length;
    this.draft = "";
  }

  /** Insert printable text at the cursor (may contain newlines, e.g. a bracketed paste). */
  insertText(text: string): void {
    const normalized = text.replace(/\r\n?/g, "\n");
    const parts = normalized.split("\n");
    const line = this.buf[this.cur.row]!;
    const before = line.slice(0, this.cur.col);
    const after = line.slice(this.cur.col);
    if (parts.length === 1) {
      this.buf[this.cur.row] = before + parts[0] + after;
      this.cur.col += parts[0]!.length;
      return;
    }
    const inserted: string[] = [before + parts[0]!, ...parts.slice(1, -1), parts.at(-1)! + after];
    this.buf.splice(this.cur.row, 1, ...inserted);
    this.cur = { row: this.cur.row + parts.length - 1, col: parts.at(-1)!.length };
  }

  /** Enter with the newline modifier: split the line at the cursor (never submits). */
  insertNewline(): void {
    this.insertText("\n");
  }

  backspace(): void {
    if (this.cur.col > 0) {
      const line = this.buf[this.cur.row]!;
      this.buf[this.cur.row] = line.slice(0, this.cur.col - 1) + line.slice(this.cur.col);
      this.cur.col--;
    } else if (this.cur.row > 0) {
      const line = this.buf[this.cur.row]!;
      const prev = this.buf[this.cur.row - 1]!;
      this.buf.splice(this.cur.row - 1, 2, prev + line);
      this.cur = { row: this.cur.row - 1, col: prev.length };
    }
  }

  deleteForward(): void {
    const line = this.buf[this.cur.row]!;
    if (this.cur.col < line.length) {
      this.buf[this.cur.row] = line.slice(0, this.cur.col) + line.slice(this.cur.col + 1);
    } else if (this.cur.row < this.buf.length - 1) {
      const next = this.buf[this.cur.row + 1]!;
      this.buf.splice(this.cur.row, 2, line + next);
    }
  }

  moveLeft(): void {
    if (this.cur.col > 0) this.cur.col--;
    else if (this.cur.row > 0) {
      this.cur.row--;
      this.cur.col = this.buf[this.cur.row]!.length;
    }
  }

  moveRight(): void {
    const line = this.buf[this.cur.row]!;
    if (this.cur.col < line.length) this.cur.col++;
    else if (this.cur.row < this.buf.length - 1) {
      this.cur.row++;
      this.cur.col = 0;
    }
  }

  moveUp(): void {
    if (this.cur.row > 0) {
      this.cur.row--;
      this.cur.col = Math.min(this.cur.col, this.buf[this.cur.row]!.length);
    }
  }

  moveDown(): void {
    if (this.cur.row < this.buf.length - 1) {
      this.cur.row++;
      this.cur.col = Math.min(this.cur.col, this.buf[this.cur.row]!.length);
    }
  }

  moveHome(): void {
    this.cur.col = 0;
  }

  moveEnd(): void {
    this.cur.col = this.buf[this.cur.row]!.length;
  }

  /** Ctrl+U: delete from the cursor back to the start of the current line. */
  deleteToLineStart(): void {
    const line = this.buf[this.cur.row]!;
    if (this.cur.col === 0) return;
    this.buf[this.cur.row] = line.slice(this.cur.col);
    this.cur.col = 0;
  }

  /** Ctrl+K: delete from the cursor to the end of the current line. */
  deleteToLineEnd(): void {
    const line = this.buf[this.cur.row]!;
    this.buf[this.cur.row] = line.slice(0, this.cur.col);
  }

  /** Ctrl+W: delete the word immediately before the cursor. */
  deleteWordBackward(): void {
    const line = this.buf[this.cur.row]!;
    if (this.cur.col === 0) return;
    const head = line.slice(0, this.cur.col);
    // Strip trailing separators (space / punctuation / symbols), then the word itself.
    const stripped = head.replace(/[\s\p{P}\p{S}]+$/u, "");
    const m = stripped.match(/(^|[^\s\p{P}\p{S}])[^\s\p{P}\p{S}]*$/u);
    const start = m ? (m.index ?? 0) : 0;
    this.buf[this.cur.row] = line.slice(0, start) + line.slice(this.cur.col);
    this.cur.col = start;
  }

  /** Previous history entry (Up on the first line); returns false when none. */
  historyPrev(): boolean {
    if (this.histPos === 0) return false;
    if (this.histPos === this.history.length) this.draft = this.value();
    this.histPos--;
    this.setBuffer(this.history[this.histPos]!);
    return true;
  }

  /** Next history entry (Down on the last line); restores the draft past the newest entry. */
  historyNext(): boolean {
    if (this.histPos >= this.history.length) return false;
    this.histPos++;
    this.setBuffer(this.histPos === this.history.length ? this.draft : this.history[this.histPos]!);
    return true;
  }

  /** Record a submitted message in history (empty messages are not recorded). */
  commitHistory(message: string): void {
    if (message.trim() === "") return;
    this.history.push(message);
    this.histPos = this.history.length;
    this.draft = "";
  }

  private setBuffer(text: string): void {
    this.buf = text.split("\n");
    this.cur = { row: this.buf.length - 1, col: this.buf.at(-1)!.length };
  }
}
