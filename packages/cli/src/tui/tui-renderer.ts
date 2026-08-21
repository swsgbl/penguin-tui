/**
 * TUI renderer: a StreamRenderer whose output stream is the transcript buffer.
 *
 * All protocol handling — streaming segments, the screen lock, call/output pairing,
 * approval de-duplication, collapsing, stats — is inherited unchanged; the TUI only
 * provides a different sink. Two small adaptations:
 *
 * - `setInputHold` is a no-op: the REPL uses it to keep streamed output from scribbling
 *   over a half-typed readline line; the TUI's input box is a separate screen region, so
 *   streaming and typing never share a row.
 * - `endTask`'s stats line and every other write land in the transcript, which notifies
 *   the app to repaint.
 */
import { StreamRenderer, type RenderOptions } from "../render.js";
import type { Messages } from "../i18n.js";
import type { TranscriptBuffer } from "./transcript.js";

export class TuiRenderer extends StreamRenderer {
  constructor(transcript: TranscriptBuffer, t: Messages, opts: RenderOptions = {}) {
    super(transcript.writable, t, { collapseToolOutput: opts.collapseToolOutput ?? true });
  }

  /** See the file header: no typing hold in the TUI. */
  override setInputHold(_hold: boolean): void {
    // Intentionally empty.
  }
}
