/**
 * TUI input guard between stdin and readline (next to PasteFilter). The TUI does not
 * enable mouse tracking (that would hand every drag to the app and break native text
 * selection), but this filter still scrubs any SGR mouse sequences a terminal leaks
 * through, so readline never sees their fragmentary keypresses. Wheel rows (button 64 =
 * up, 65 = down) would be re-emitted as a typed `wheel` event; clicks are dropped.
 *
 * A lone ESC is held briefly (ESC_HOLD_TIMEOUT_MS) in case `[<…` arrives in the next chunk;
 * if nothing follows, it is reported as an `escape` event instead of being forwarded —
 * readline would buffer a forwarded lone ESC for its own 500 ms escape timeout before
 * reporting it as the Escape key, which would make closing the slash menu feel sluggish.
 * Sequences are matched with regular expressions on the decoded string, so a sequence split
 * across raw chunks is reassembled in `hold` before a verdict.
 */
import { Transform, type TransformCallback } from "node:stream";
import { StringDecoder } from "node:string_decoder";

/** How long to hold a bare ESC before flushing it as the Escape key (ms). */
export const ESC_HOLD_TIMEOUT_MS = 60;

export interface WheelEvent {
  /** +1 = wheel up (scroll back), -1 = wheel down (scroll forward). */
  direction: 1 | -1;
  /** Report column (1-based; 0 when the terminal omitted it). */
  column: number;
  /** Report row (1-based; 0 when the terminal omitted it). */
  row: number;
}

/** SGR button codes that mean "wheel" (press events only; wheels have no release). */
const WHEEL_UP = 64;
const WHEEL_DOWN = 65;

/** A full SGR mouse sequence: `\x1b[<button;col;row` + M (press) or m (release). */
const SGR_RE = /^\x1b\[<([0-9]+)(?:;([0-9]+))?(?:;([0-9]+))?[Mm]/;
/** A tail that might still grow into an SGR sequence (hold across chunk boundaries). */
const SGR_PREFIX_RE = /^\x1b(?:\[(?:<[0-9;]*)?)?$/;

export class SgrMouseFilter extends Transform {
  private decoder = new StringDecoder("utf8");
  private hold = "";
  private escTimer: NodeJS.Timeout | null = null;

  private clearEscTimer(): void {
    if (this.escTimer) {
      clearTimeout(this.escTimer);
      this.escTimer = null;
    }
  }

  override _transform(chunk: Buffer | string, _enc: BufferEncoding, cb: TransformCallback): void {
    this.clearEscTimer();
    let data = this.hold + (typeof chunk === "string" ? chunk : this.decoder.write(chunk));
    this.hold = "";
    let out = "";
    let i = 0;

    for (;;) {
      const esc = data.indexOf("\x1b", i);
      if (esc === -1) {
        out += data.slice(i);
        break;
      }
      out += data.slice(i, esc);
      const rest = data.slice(esc);
      const full = SGR_RE.exec(rest);
      if (full) {
        const button = Number(full[1]);
        if (button === WHEEL_UP || button === WHEEL_DOWN) {
          this.emit("wheel", {
            direction: button === WHEEL_UP ? 1 : -1,
            column: full[2] === undefined ? 0 : Number(full[2]),
            row: full[3] === undefined ? 0 : Number(full[3]),
          });
        }
        i = esc + full[0].length;
        continue;
      }
      if (SGR_PREFIX_RE.test(rest)) {
        // Possibly a sequence split across chunks — hold until more arrives.
        this.hold = rest;
        if (rest === "\x1b") {
          // A bare ESC: it is either the Escape key or the start of an SGR sequence. Give
          // the next chunk a moment to arrive; otherwise report it as the Escape key.
          this.escTimer = setTimeout(() => {
            this.escTimer = null;
            if (this.hold === "\x1b") {
              this.hold = "";
              this.emit("escape");
            }
          }, ESC_HOLD_TIMEOUT_MS);
          this.escTimer.unref?.();
        }
        break;
      }
      // Ordinary escape sequence (arrows, Alt chords, F-keys...): pass the whole tail through.
      out += rest;
      break;
    }

    if (out) this.push(out);
    cb();
  }

  override _final(cb: (error?: Error | null) => void): void {
    // A held partial that never completed is ordinary input after all — flush it.
    this.clearEscTimer();
    if (this.hold) {
      const held = this.hold;
      this.hold = "";
      this.push(held);
    }
    cb();
  }

  override _destroy(err: Error | null, cb: (error?: Error | null) => void): void {
    this.clearEscTimer();
    cb(err);
  }
}
