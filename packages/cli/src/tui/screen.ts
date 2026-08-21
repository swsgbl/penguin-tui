/**
 * TUI screen: owns the terminal (alternate buffer, raw output) and paints the layout.
 *
 * Visual style follows the modern agent-CLI convention (Claude Code et al.): no permanent
 * chrome on top — the transcript viewport owns the screen; below it a one-row status
 * line (an animated spinner with elapsed time while a task runs, a scroll-back note when
 * scrolled up), then a rounded, accent-colored input box (╭─╮ │ ╰─╯) with a dim
 * placeholder when empty, and a dim footer line (model · workspace · key hints).
 *
 * Painting is a full repaint with absolute cursor addressing — at terminal sizes this is
 * a few KB per frame and avoids every partial-line edge case; the app throttles repaints
 * to one per tick and drives the spinner with a timer. Transcript content comes from
 * StreamRenderer and carries only SGR color sequences (never cursor addressing), so
 * writing it into absolute-positioned rows is safe.
 */
import { clipToWidth, displayWidth } from "./width.js";

/** Input content height cap (rows); the editor scrolls inside the box beyond this. */
export const MAX_INPUT_ROWS = 6;

const DIM = "\x1b[2m";
const RESET = "\x1b[0m";
const REVERSE = "\x1b[7m";
const CLEAR_LINE = "\x1b[K";
/** Coral accent (Claude Code's signature hue), 256-color foreground. */
const ACCENT = "\x1b[38;5;209m";

export { ACCENT, DIM, RESET };

/** Braille spinner frames (10-step cycle). */
export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export interface ScreenModel {
  /** Status line content ("" when idle and pinned to the bottom). Styled already. */
  statusLine: string;
  /** Wrapped transcript rows visible in the viewport (exactly viewportRows entries). */
  viewport: string[];
  /** Editor lines visible in the input box window. */
  inputLines: string[];
  /** Cursor position within the visible input window (row/col in display columns). */
  inputCursor: { row: number; col: number };
  /** Placeholder shown dimmed when the buffer is empty ("" = no placeholder). */
  placeholder: string;
  /** Footer line under the box (model · workspace · hints), dimmed by the painter. */
  footer: string;
  /**
   * Slash-command popup above the input box: plain-text rows (already aligned) and the
   * highlighted index within them; the painter clips, pads and reverse-videos the bar.
   * Empty rows = no popup.
   */
  menu: { rows: string[]; selected: number };
  /** Whether the input box shows the cursor (typing is possible). */
  focused: boolean;
}

export class Screen {
  private readonly out: NodeJS.WritableStream;
  private active = false;

  constructor(out: NodeJS.WritableStream) {
    this.out = out;
  }

  get columns(): number {
    return (this.out as { columns?: number }).columns ?? 80;
  }

  get rows(): number {
    return (this.out as { rows?: number }).rows ?? 24;
  }

  /**
   * Fixed chrome below the transcript: 1 status row + slash-menu rows + (input rows +
   * 2 border rows) + 1 footer row. The viewport gets everything above it.
   */
  viewportRows(inputContentRows: number, menuRows = 0): number {
    return Math.max(1, this.rows - inputContentRows - menuRows - 4);
  }

  enter(): void {
    if (this.active) return;
    this.active = true;
    // Alternate screen + clear, hide cursor, enable bracketed paste. Mouse tracking is
    // deliberately NOT enabled: with it on, the terminal hands every drag and click to
    // the app and native text selection / clipboard paste stop working (they need a
    // Shift modifier most users do not know about). Alternate scroll mode (?1007h)
    // instead lets the terminal translate the mouse wheel into ↑/↓ keys.
    this.out.write("\x1b[?1049h\x1b[2J\x1b[H\x1b[?25l\x1b[?2004h\x1b[?1007h");
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;
    this.out.write("\x1b[?1007l\x1b[?2004l\x1b[?25h\x1b[?1049l");
  }

  /** Repaint the whole layout and park the cursor in the input box. */
  paint(model: ScreenModel): void {
    const width = this.columns;
    const inner = Math.max(4, width - 4); // box interior: "│ " + content + " │"
    const chunks: string[] = [];
    let row = 1;

    // Transcript viewport.
    for (const line of model.viewport) {
      chunks.push(`\x1b[${row};1H${clipToWidth(line, width)}${CLEAR_LINE}`);
      row++;
    }

    // Status line (spinner / scroll note / blank).
    chunks.push(`\x1b[${row};1H${clipToWidth(model.statusLine, width)}${CLEAR_LINE}`);
    row++;

    // Slash-command popup: the highlighted row is a full-width reverse-video bar.
    for (let i = 0; i < model.menu.rows.length; i++) {
      const text = clipToWidth(model.menu.rows[i] ?? "", width - 1);
      const line =
        i === model.menu.selected
          ? `${REVERSE} ${text}${padTo(` ${text}`, width - 1)}${RESET}`
          : ` ${DIM}${text}${RESET}`;
      chunks.push(`\x1b[${row};1H${line}${CLEAR_LINE}`);
      row++;
    }

    // Input box. The border shares the interface's dim text color — a bright accent
    // here reads as shouting next to the neutral transcript and footer.
    const border = DIM;
    const contentRows = Math.max(1, model.inputLines.length);
    chunks.push(`\x1b[${row};1H${border}╭${"─".repeat(width - 2)}╮${RESET}${CLEAR_LINE}`);
    row++;
    for (let i = 0; i < contentRows; i++) {
      const content =
        model.placeholder !== "" && i === 0
          ? `${DIM}${model.placeholder}${RESET}`
          : (model.inputLines[i] ?? "");
      chunks.push(
        `\x1b[${row};1H${border}│${RESET} ${clipToWidth(content, inner)}${padTo(content, inner)} ${border}│${RESET}${CLEAR_LINE}`,
      );
      row++;
    }
    chunks.push(`\x1b[${row};1H${border}╰${"─".repeat(width - 2)}╯${RESET}${CLEAR_LINE}`);
    row++;

    // Footer.
    chunks.push(`\x1b[${row};1H${DIM}${clipToWidth(model.footer, width)}${RESET}${CLEAR_LINE}`);

    // Cursor: inside the box (row of the box's first content line + cursor row).
    if (model.focused) {
      const firstContentRow = row - contentRows - 1; // after top border
      const cursorRow = firstContentRow + model.inputCursor.row;
      const cursorCol = 3 + model.inputCursor.col;
      chunks.push(`\x1b[${cursorRow};${cursorCol}H\x1b[?25h`);
    } else {
      chunks.push("\x1b[?25l");
    }

    this.out.write(chunks.join(""));
  }
}

/** Right-pads a (possibly styled) string to `width` display columns with spaces. */
function padTo(s: string, width: number): string {
  const missing = width - displayWidth(s);
  return missing > 0 ? " ".repeat(missing) : "";
}
