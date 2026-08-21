/**
 * TUI slash-command menu: the Claude Code-style "/" autocomplete.
 *
 * Pure state machine — no terminal I/O — so it is fully unit-testable. The app feeds it
 * the current editor buffer on every repaint (`update`); the menu opens while the buffer
 * is a single line that starts with "/" and is still inside the command token (no space
 * yet), filters candidates by prefix, and closes again once the user types a space (the
 * argument zone), a newline, or dismisses it with Escape. Up/Down move the highlight
 * (wrapping around), Tab accepts the highlighted candidate into the editor, and Enter
 * accepts the highlight instead of submitting while the typed text is not yet a complete
 * command name.
 */

/** One slash command as offered by the menu (descriptions come from i18n). */
export interface SlashCommand {
  /** Command name including the leading slash, e.g. "/goal". */
  name: string;
  /** Argument synopsis shown after the name ("" for flag-style commands). */
  argHint: string;
  /** One-line localized description. */
  description: string;
}

/** Most rows the popup occupies at once; longer lists scroll around the highlight. */
export const MAX_MENU_ROWS = 8;

export class SlashMenu {
  private items: SlashCommand[] = [];
  private sel = 0;
  private open = false;
  /** Set by Escape; cleared as soon as the buffer changes, so the menu stays hidden
   *  for the text it was dismissed on but reappears on the next keystroke. */
  private dismissedOn: string | null = null;

  isOpen(): boolean {
    return this.open;
  }

  /** The filtered candidates, in display order. */
  list(): readonly SlashCommand[] {
    return this.items;
  }

  /** Index of the highlighted candidate within `list()`. */
  selected(): number {
    return this.sel;
  }

  /** The highlighted candidate (null while closed). */
  current(): SlashCommand | null {
    return this.open ? (this.items[this.sel] ?? null) : null;
  }

  /**
   * Re-evaluate against the current editor buffer. Called on every repaint; preserves
   * the highlight while the filter is unchanged and clamps it when the list shrinks.
   *
   * `match` selects the mode: "prefix" is the slash-command menu (the buffer must be one
   * "/"-token, candidates match by prefix); "substring" is the generic picker opened by
   * bare /model, /agent, /skills and /thinking — the buffer is free filter text and
   * candidates match anywhere in their name.
   */
  update(
    buffer: string,
    commands: readonly SlashCommand[],
    match: "prefix" | "substring" = "prefix",
  ): void {
    if (this.dismissedOn !== null && buffer !== this.dismissedOn) this.dismissedOn = null;
    const token = match === "substring" ? pickerToken(buffer) : slashToken(buffer);
    if (token === null || this.dismissedOn !== null) {
      this.open = false;
      this.items = [];
      this.sel = 0;
      return;
    }
    const needle = token.toLowerCase();
    const next = commands.filter((c) =>
      match === "substring"
        ? c.name.toLowerCase().includes(needle)
        : c.name.toLowerCase().startsWith(needle),
    );
    // An exact, complete command name still shows its one row (the description is
    // useful), but only while it is the sole candidate — typing "/hel" shows several.
    this.items = next;
    this.sel = Math.min(this.sel, Math.max(0, next.length - 1));
    this.open = next.length > 0;
  }

  /** Hide the menu until the buffer changes (Escape). */
  dismiss(buffer: string): void {
    this.dismissedOn = buffer;
    this.open = false;
  }

  /** Highlight the previous candidate, wrapping from the first to the last. */
  moveUp(): void {
    if (this.items.length > 0) this.sel = (this.sel - 1 + this.items.length) % this.items.length;
  }

  /** Highlight the next candidate, wrapping from the last to the first. */
  moveDown(): void {
    if (this.items.length > 0) this.sel = (this.sel + 1) % this.items.length;
  }

  /**
   * The buffer text to put into the editor when the highlight is accepted: the command
   * name, plus a trailing space when the command takes arguments ("/goal ").
   */
  acceptText(): string | null {
    const cmd = this.current();
    if (!cmd) return null;
    return cmd.argHint === "" ? cmd.name : `${cmd.name} `;
  }

  /**
   * True when the buffer is exactly one complete command name — Enter then submits it
   * instead of accepting the highlight. A bare argument-taking command ("/lang",
   * "/thinking") submits too: its handler prints a usage hint for the missing argument,
   * which beats silently expanding the name and swallowing the first Enter.
   */
  isCompleteCommand(buffer: string): boolean {
    const token = slashToken(buffer);
    if (token === null) return false;
    return this.items.some((c) => c.name === token);
  }

  /**
   * Visible window over the candidate list, capped at `cap` rows (the caller lowers it
   * below MAX_MENU_ROWS when the terminal is short) and scrolled so the highlight stays
   * inside — same pattern as the input box window in app.ts.
   */
  window(cap: number = MAX_MENU_ROWS): { rows: SlashCommand[]; top: number } {
    let top = Math.min(Math.max(0, this.sel - cap + 1), Math.max(0, this.items.length - cap));
    if (this.sel < top) top = this.sel;
    return { rows: this.items.slice(top, top + cap), top };
  }
}

/**
 * The command token being typed, or null when the menu must stay closed: buffer not
 * starting with "/", multi-line, or already past the first space (argument zone).
 */
function slashToken(buffer: string): string | null {
  if (!buffer.startsWith("/") || buffer.includes("\n")) return null;
  const firstLine = buffer;
  const space = firstLine.indexOf(" ");
  if (space !== -1) return null;
  return firstLine;
}

/** The free-text filter of a picker: any single-line buffer, trimmed (null = closed). */
function pickerToken(buffer: string): string | null {
  if (buffer.includes("\n")) return null;
  return buffer.trim();
}
