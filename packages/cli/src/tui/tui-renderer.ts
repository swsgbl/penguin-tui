/**
 * TUI renderer: a StreamRenderer whose output stream is the transcript buffer.
 *
 * All protocol handling — streaming segments, the screen lock, call/output pairing,
 * approval de-duplication, collapsing, stats — is inherited unchanged; the TUI only
 * provides a different sink. Three small adaptations:
 *
 * - `setInputHold` is a no-op: the REPL uses it to keep streamed output from scribbling
 *   over a half-typed readline line; the TUI's input box is a separate screen region, so
 *   streaming and typing never share a row.
 * - `endTask`'s stats line and every other write land in the transcript, which notifies
 *   the app to repaint.
 * - `partial_thinking` segments are dropped before they reach the stream renderer: the
 *   reasoning text never enters the transcript — the status line's "thinking…" state
 *   (`isThinking`) speaks for it instead.
 */
import {
  isEventMessage,
  isModelMessage,
  type AmspRecord,
} from "@prismshadow/penguin-core";
import { StreamRenderer, type RenderOptions } from "../render.js";
import type { Messages } from "@prismshadow/penguin-server/cli";
import type { TranscriptBuffer } from "./transcript.js";

export class TuiRenderer extends StreamRenderer {
  private thinking = false;

  constructor(
    transcript: TranscriptBuffer,
    t: Messages,
    opts: RenderOptions = {},
  ) {
    super(transcript.writable, t, {
      collapseToolOutput: opts.collapseToolOutput ?? true,
      quietTaskStats: true,
    });
  }

  /** See the file header: no typing hold in the TUI. */
  override setInputHold(_hold: boolean): void {
    // Intentionally empty.
  }

  /**
   * True while the model is reasoning: the TUI hides the thinking stream (only the
   * status line shows it), so this flag is what drives the "thinking…" status text.
   */
  isThinking(): boolean {
    return this.thinking;
  }

  /**
   * Drop `partial_thinking` before it reaches the stream renderer; any other model
   * message ends the thinking phase. The Trace keeps the full reasoning — this is
   * display-only, like collapseToolOutput.
   *
   * Machine-facing run-state events (MCP connect handshakes, tool-list readiness) are
   * dropped too: they narrate plumbing, not conversation. Everything user-relevant —
   * errors, aborts, approval outcomes, retries, compaction — keeps rendering.
   */
  override handle(msg: AmspRecord): void {
    if (isModelMessage(msg)) {
      const type = (msg.payload as { type?: string }).type;
      if (type === "partial_thinking") {
        this.thinking = true;
        return;
      }
      this.thinking = false;
    } else if (isEventMessage(msg)) {
      const type = (msg.payload as { type?: string }).type;
      if (
        type === "mcp_connect_begin" ||
        type === "mcp_connect_end" ||
        type === "tool_list_ready"
      ) {
        return;
      }
    }
    super.handle(msg);
  }
}
