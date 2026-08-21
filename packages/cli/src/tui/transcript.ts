/**
 * TUI transcript: the scrollback buffer behind the conversation viewport.
 *
 * A TuiRenderer (StreamRenderer subclass) writes its styled byte stream into `writable`;
 * this buffer splits that stream into logical lines. The last line is "open" while a
 * streaming segment is in progress (text arrives token by token without a trailing
 * newline) and is rewritten in place — the viewport always renders the current content of
 * the open line, so streaming appears live. Wrapping to the terminal width happens lazily
 * in `wrapped()` and is cached per width.
 */
import { Writable } from "node:stream";
import { wrapLine } from "./width.js";

export class TranscriptBuffer {
  /** Closed logical lines (newline-terminated), oldest first. */
  private closed: string[] = [];
  /** The line currently being streamed into ("" when the stream sits at a line start). */
  private open = "";
  /** Wrap cache: keyed by width, invalidated on every write. */
  private wrapCache: { width: number; lines: string[] } | null = null;
  /** Subscribers notified after each write (the app repaints, throttled). */
  private readonly listeners = new Set<() => void>();

  /**
   * The stream the renderer writes to. `isTTY` is forced true so StreamRenderer's palette
   * resolves to ANSI colors — the transcript stores styled text and the viewport repaints
   * it verbatim; color is wanted regardless of the outer redirect state.
   */
  readonly writable: NodeJS.WritableStream;

  constructor() {
    this.writable = Object.assign(
      new Writable({
        write: (chunk: Buffer | string, _enc, cb) => {
          this.accept(typeof chunk === "string" ? chunk : chunk.toString("utf8"));
          cb();
        },
      }),
      { isTTY: true },
    ) as NodeJS.WritableStream;
  }

  /** Append one output chunk; `\n` closes the current line. Carriage returns are dropped. */
  private accept(data: string): void {
    const parts = data.replace(/\r/g, "").split("\n");
    this.open += parts[0];
    for (let i = 1; i < parts.length; i++) {
      this.closed.push(this.open);
      this.open = parts[i]!;
    }
    this.wrapCache = null;
    for (const fn of this.listeners) fn();
  }

  /** Convenience for the host: append one already-complete line (hints, errors, banners). */
  printLine(line: string): void {
    this.accept(`${line}\n`);
  }

  onChange(fn: () => void): void {
    this.listeners.add(fn);
  }

  /** All logical lines, including the open one when it has content. */
  lines(): string[] {
    return this.open === "" ? this.closed : [...this.closed, this.open];
  }

  /** Every logical line wrapped to `width` display columns (cached per width). */
  wrapped(width: number): string[] {
    if (this.wrapCache && this.wrapCache.width === width) return this.wrapCache.lines;
    const out: string[] = [];
    for (const line of this.lines()) {
      for (const fragment of wrapLine(line, width)) out.push(fragment);
    }
    this.wrapCache = { width, lines: out };
    return out;
  }

  /** Number of wrapped lines at `width` (viewport math). */
  wrappedLength(width: number): number {
    return this.wrapped(width).length;
  }

  clear(): void {
    this.closed = [];
    this.open = "";
    this.wrapCache = null;
    for (const fn of this.listeners) fn();
  }
}
