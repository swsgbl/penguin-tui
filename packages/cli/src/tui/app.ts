/**
 * TUI application: wires the screen, transcript, editor and keymap to a server Session.
 *
 * The conversation logic mirrors `penguin chat` (commands/chat.ts) — same slash commands,
 * the same Ctrl-C state machine (decideSigint), the same subscribe-POST-watch loop — with
 * the readline REPL replaced by a full-screen layout in the modern agent-CLI style: a
 * scrollable transcript, an animated status line (spinner + elapsed time while a task
 * runs), and a rounded accent-colored input box with a placeholder and a dim footer.
 *
 * Extra commands over chat: `/lang <en|zh>` switches the interface language live (the
 * process env var is updated and the renderer is rebuilt with the new message set;
 * `penguin config lang` persists the choice across terminals), and `/help` prints the
 * localized command/key reference into the transcript.
 */
import { emitKeypressEvents } from "node:readline";
import { readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { VERSION } from "@prismshadow/penguin-core";
import {
  buildHandoffMessage,
  buildModelSwitchMessage,
  buildSkillsMessage,
} from "@prismshadow/amsp/markers";
import type {
  ApprovalDecision,
  ThinkingLevelName,
  AmspRecord,
  ToolCallPayload,
} from "@prismshadow/penguin-core";
import type {
  SessionInfo,
  SkillMetadataItem,
} from "@prismshadow/penguin-server/api";
import {
  ApiError,
  applyLanguageToRc,
  getMessages,
  listAgentSessions,
  listAgents,
  parseApprovalAnswer,
  resolveAgentId,
  resolveApprovalMode,
  resolveConnection,
  resolveLanguage,
  resolveProjectId,
  resolveSessionRef,
  ServerClient,
  type Language,
  type Messages,
} from "@prismshadow/penguin-server/cli";
import { dim, renderHistory } from "../render.js";
import { parseGoalCommand } from "../goal-command.js";
import {
  parseThinkingCommand,
  resolveThinkingLevel,
} from "../thinking-command.js";
import { PasteFilter } from "../input.js";
import { decideSigint, type ChatState } from "../commands/chat.js";
import {
  callerSessionContext,
  createServerSession,
  getSessionInfo,
  getSessionMessages,
  resolveWorkspace,
} from "../server-session.js";
import { SessionStream, watchTask } from "../server-task.js";
import { withTuiGroup } from "./messages.js";
import { TranscriptBuffer } from "./transcript.js";
import { InputEditor, wrapEditorView } from "./editor.js";
import { mapKey } from "./keymap.js";
import { pickModel } from "./model-picker.js";
import { MAX_MENU_ROWS, SlashMenu, type SlashCommand } from "./slash-menu.js";
import { SgrMouseFilter } from "./sgr-mouse.js";
import {
  ACCENT,
  DIM,
  MAX_INPUT_ROWS,
  RESET,
  Screen,
  SPINNER_FRAMES,
} from "./screen.js";
import { TuiRenderer } from "./tui-renderer.js";
import { displayWidth } from "./width.js";

export interface TuiOptions {
  modelId?: string;
  provider?: string;
  server?: string;
  projectId?: string;
  agentId?: string;
  workspace?: string;
  approve?: string;
  thinking?: string;
  verbose?: boolean;
  resume?: string | boolean;
}

/** Run the full-screen TUI; resolves when the user exits. */
export async function runTui(opts: TuiOptions, t0: Messages): Promise<void> {
  const out = process.stdout;
  // The Messages object arrives without the TUI group (it comes from the server package);
  // merge ours in for the whole run — the same pattern a shipped plugin's CLI module
  // uses to bring its own groups. Every rebuild (switchLanguage) re-merges.
  const lang0 = resolveLanguage();
  const tui0 = withTuiGroup(t0, lang0);
  if (!process.stdin.isTTY || !out.isTTY) {
    process.stderr.write(`${tui0.error(tui0.tui.requiresTty())}\n`);
    process.exitCode = 1;
    return;
  }

  const mode = resolveApprovalMode(opts.approve, t0);
  const flagThinking = resolveThinkingLevel(opts.thinking, t0);
  let verbose = opts.verbose === true;
  let t = tui0;
  let currentLang: Language = lang0;

  const client = new ServerClient(
    await resolveConnection({ server: opts.server }, t0),
    t0,
  );
  const projectId = resolveProjectId(opts.projectId);
  const agentId = resolveAgentId(opts.agentId);

  let session: SessionInfo;
  let resumedMessages: AmspRecord[] | null = null;
  if (opts.resume !== undefined) {
    if (opts.workspace || opts.modelId || opts.provider) {
      process.stderr.write(`${t0.error(t0.resumeNoOverride())}\n`);
      process.exitCode = 1;
      return;
    }
    let sessionId: string | undefined;
    if (typeof opts.resume === "string") {
      sessionId = await resolveSessionRef(client, projectId, opts.resume, t0);
    } else {
      // Most recent Session of the agent (the list is newest-first).
      sessionId = (await listAgentSessions(client, projectId, agentId))[0]
        ?.sessionId;
    }
    if (!sessionId) {
      process.stderr.write(`${t0.error(t0.resumeNoSession())}\n`);
      process.exitCode = 1;
      return;
    }
    session = await getSessionInfo(client, sessionId);
    resumedMessages = await getSessionMessages(client, sessionId);
    if (opts.approve !== undefined) {
      await client.request("PATCH", `/api/sessions/${session.sessionId}`, {
        approvalMode: mode,
      });
    }
  } else {
    const caller = await callerSessionContext(client, t0);
    session = await createServerSession(client, {
      projectId,
      agentId,
      workspace: resolveWorkspace(opts.workspace, caller?.workspace),
      ...(opts.modelId
        ? { modelId: opts.modelId, provider: opts.provider }
        : caller
          ? { modelId: caller.modelId, provider: caller.provider }
          : {}),
      ...(opts.approve !== undefined
        ? { approvalMode: mode }
        : caller
          ? { approvalMode: caller.approvalMode }
          : {}),
    });
    const pin = flagThinking ?? caller?.thinkingLevel;
    if (pin) {
      await client.request("PATCH", `/api/sessions/${session.sessionId}`, {
        thinkingLevel: pin,
      });
      session = { ...session, thinkingLevel: pin };
    }
  }

  let thinkingOverride: ThinkingLevelName | undefined =
    opts.resume !== undefined ? flagThinking : undefined;
  const sessionThinkingDefault = (): string =>
    session.thinkingLevel ?? t.chatThinkingConfigured();

  // --- UI state ---
  const screen = new Screen(out);
  const transcript = new TranscriptBuffer();
  const editor = new InputEditor();
  const menu = new SlashMenu();
  let commands: SlashCommand[] = t.tui.slashCommands();
  let renderer = new TuiRenderer(transcript, t, {
    collapseToolOutput: !verbose,
  });
  let state: ChatState = "idle";
  let scrollBack = 0; // wrapped lines above the bottom edge; 0 = pinned to latest
  /** Set while a turn runs; Ctrl-C POSTs /abort through it exactly once per turn. */
  let abortTurn: (() => void) | null = null;
  let taskStartedAt = 0;
  let spinnerTimer: NodeJS.Timeout | null = null;
  let spinnerTick = 0;
  let pendingApproval: ((decision: ApprovalDecision) => void) | null = null;
  let queuedPrompt: string | null = null;
  let resumable = opts.resume !== undefined;
  let closed = false;
  /**
   * Origin block (core marker) staged for the next prompt after an `/agent` handoff or a
   * `/model` switch: the marker must be the new conversation's first message, so it rides
   * along with the user's next text (the Web composer stages the same blocks at send time).
   */
  let stagedOrigin: string | null = null;
  /** Skills selected with `/skills`; every prompt is wrapped in a [use_skills] block while set. */
  const selectedSkills = new Set<string>();
  /**
   * Open interactive picker (bare /model, /agent, /skills, /thinking): the slash-menu
   * popup lists the candidates, the editor buffer is the filter; ↑/↓ move the
   * highlight, Enter picks, Esc cancels (see the keypress handler). Declared here —
   * repaint reads it before the opener closures below are defined.
   */
  let picker: { items: SlashCommand[]; onPick: (name: string) => void } | null =
    null;

  const inputContentRows = (): number => {
    const inner = Math.max(4, screen.columns - 4);
    const { rows } = wrapEditorView(editor.lines(), editor.cursor(), inner);
    return Math.min(Math.max(1, rows.length), MAX_INPUT_ROWS);
  };

  /**
   * Visible input window over the soft-wrapped display rows (a long logical line wraps
   * at the box width instead of being clipped), centered on the cursor's display row,
   * capped at MAX_INPUT_ROWS.
   */
  const inputWindow = (): {
    rows: string[];
    top: number;
    cursorRow: number;
    cursorCol: number;
  } => {
    const inner = Math.max(4, screen.columns - 4);
    const view = wrapEditorView(editor.lines(), editor.cursor(), inner);
    const cap = MAX_INPUT_ROWS;
    let top = Math.min(
      Math.max(0, view.cursorRow - cap + 1),
      Math.max(0, view.rows.length - cap),
    );
    if (view.cursorRow < top) top = view.cursorRow;
    return {
      rows: view.rows.slice(top, top + cap) as string[],
      top,
      cursorRow: view.cursorRow,
      cursorCol: view.cursorCol,
    };
  };

  const elapsedSeconds = (): string =>
    `${Math.max(0, Math.round((Date.now() - taskStartedAt) / 1000))}s`;

  const statusLine = (): string => {
    if (state === "running") {
      const frame = SPINNER_FRAMES[spinnerTick % SPINNER_FRAMES.length]!;
      const label = renderer.isThinking()
        ? t.tui.spinnerThinking(elapsedSeconds())
        : t.tui.spinnerRunning(elapsedSeconds());
      return `${ACCENT}${frame}${RESET} ${label}`;
    }
    if (state === "approving") {
      return `${ACCENT}?${RESET} ${t.approvePrompt().trim()}`;
    }
    if (state === "confirming-exit") {
      return `${ACCENT}?${RESET} ${t.confirmExit().trim()}`;
    }
    if (scrollBack > 0)
      return `${DIM}${t.tui.statusScrolled(scrollBack)}${RESET}`;
    return "";
  };

  const footer = (): string =>
    `${session.modelId} · ${session.workspace} · ${t.tui.keyHints()}`;

  /** Slash-menu rows for the painter: aligned "name args  description", highlight relative to the window. */
  /** Rows the popup may take: never more than the screen has room for above the chrome. */
  const menuCapRows = (): number =>
    Math.max(1, Math.min(MAX_MENU_ROWS, screen.rows - inputContentRows() - 5));

  const menuModel = (): { rows: string[]; selected: number } => {
    if (!menu.isOpen()) return { rows: [], selected: 0 };
    const win = menu.window(menuCapRows());
    const label = (c: SlashCommand): string =>
      `${c.name}${c.argHint ? ` ${c.argHint}` : ""}`;
    const labelWidth = Math.max(...win.rows.map((c) => displayWidth(label(c))));
    return {
      rows: win.rows.map((c) => {
        const l = label(c);
        return `${l}${" ".repeat(Math.max(0, labelWidth - displayWidth(l)))}  ${c.description}`;
      }),
      selected: menu.selected() - win.top,
    };
  };
  const menuRows = (): number =>
    menu.isOpen() ? menu.window(menuCapRows()).rows.length : 0;

  const repaint = (): void => {
    if (closed) return;
    if (picker !== null) menu.update(editor.value(), picker.items, "substring");
    else menu.update(editor.value(), commands);
    const width = screen.columns;
    const vpRows = screen.viewportRows(inputContentRows(), menuRows());
    const total = transcript.wrappedLength(width);
    scrollBack = Math.max(0, Math.min(scrollBack, Math.max(0, total - vpRows)));
    const all = transcript.wrapped(width);
    const end = total - scrollBack;
    const viewport = all.slice(Math.max(0, end - vpRows), end);
    // Pad at the bottom (push), not the top (unshift): when the transcript is
    // shorter than the viewport (startup), content sits at the TOP of the screen
    // with blank space below — the banner is the first visible row, Claude Code's
    // startup layout. When the transcript grows past the viewport, no padding is
    // needed and natural bottom-pinned scrolling takes over.
    while (viewport.length < vpRows) viewport.push("");
    const win = inputWindow();
    screen.paint({
      statusLine: statusLine(),
      viewport,
      inputLines: win.rows,
      inputCursor: {
        row: win.cursorRow - win.top,
        col: win.cursorCol,
      },
      placeholder:
        picker !== null
          ? t.tui.pickerHint()
          : editor.isEmpty() && (state === "idle" || state === "running")
            ? t.tui.placeholder()
            : "",
      footer: footer(),
      menu: menuModel(),
      focused: true,
    });
  };

  // Coalesce bursts of streamed output into one paint per tick.
  let paintScheduled = false;
  const schedulePaint = (): void => {
    if (paintScheduled) return;
    paintScheduled = true;
    setImmediate(() => {
      paintScheduled = false;
      repaint();
    });
  };
  transcript.onChange(schedulePaint);

  const startSpinner = (): void => {
    taskStartedAt = Date.now();
    spinnerTick = 0;
    spinnerTimer = setInterval(() => {
      spinnerTick++;
      schedulePaint();
    }, 120);
    spinnerTimer.unref?.();
  };
  const stopSpinner = (): void => {
    if (spinnerTimer) {
      clearInterval(spinnerTimer);
      spinnerTimer = null;
    }
  };

  // --- Terminal setup ---
  screen.enter();
  process.stdin.setRawMode(true);
  // SgrMouseFilter scrubs stray SGR mouse sequences before readline and reports a bare
  // ESC directly (readline would hold it for its own 500 ms escape timeout otherwise).
  const sgrMouse = new SgrMouseFilter();
  const pasteFilter = new PasteFilter();
  process.stdin.pipe(sgrMouse).pipe(pasteFilter);
  emitKeypressEvents(pasteFilter);

  const cleanup = (): void => {
    stopSpinner();
    try {
      process.stdin.setRawMode(false);
    } catch {
      /* ignore */
    }
    try {
      process.stdin.unpipe(sgrMouse);
    } catch {
      /* ignore */
    }
    try {
      sgrMouse.unpipe(pasteFilter);
    } catch {
      /* ignore */
    }
    try {
      process.stdin.pause();
    } catch {
      /* ignore */
    }
    screen.exit();
  };

  const onResize = (): void => schedulePaint();
  out.on("resize", onResize);

  // --- Input dispatch ---
  const submit = (text: string): void => {
    editor.commitHistory(text);
    editor.clear();
    pendingSubmit?.(text);
  };
  let pendingSubmit: ((text: string) => void) | null = null;

  /** Put the highlighted slash command into the editor (Tab, or Enter on a partial name). */
  const acceptMenu = (): void => {
    const text = menu.acceptText();
    if (text === null) return;
    editor.clear();
    editor.insertText(text);
    menu.update(editor.value(), commands);
  };

  /**
   * Escape: decline the exit confirmation, or close the slash menu until the buffer
   * changes. Reached both as a keypress and as the mouse filter's bare-ESC event.
   */
  const handleEscape = (): void => {
    if (closed) return;
    if (state === "confirming-exit") {
      state = "idle";
    } else if (picker !== null) {
      closePicker();
    } else if (state === "idle" && menu.isOpen()) {
      menu.dismiss(editor.value());
    }
    schedulePaint();
  };
  sgrMouse.on("escape", handleEscape);

  pasteFilter.on("paste", (text: string) => {
    if (state !== "idle" && state !== "running") return;
    editor.insertText(text);
    schedulePaint();
  });

  pasteFilter.on("keypress", (str: string | undefined, key: unknown) => {
    const action = mapKey(str, (key ?? {}) as Parameters<typeof mapKey>[1]);

    // Approval Q&A is answered with single keys, not an edited line.
    if (state === "approving" && pendingApproval) {
      if (
        action.type === "ctrlC" ||
        (action.type === "text" && /^(n|no)$/i.test(action.text))
      ) {
        const resolve = pendingApproval;
        pendingApproval = null;
        state = "running";
        resolve("deny");
      } else if (
        action.type === "submit" ||
        (action.type === "text" && /^(y|yes)$/i.test(action.text))
      ) {
        const resolve = pendingApproval;
        pendingApproval = null;
        state = "running";
        resolve("allow");
      }
      schedulePaint();
      return;
    }

    if (state === "confirming-exit") {
      if (action.type === "text" && /^(y|yes)$/i.test(action.text)) {
        closed = true;
      } else {
        state = "idle";
      }
      schedulePaint();
      if (closed) finish();
      return;
    }

    if (action.type === "escape") {
      handleEscape();
      return;
    }

    // Interactive picker (bare /model, /agent, /skills, /thinking): the popup lists the
    // candidates, the editor buffer is the filter — Up/Down highlight, Enter picks,
    // Esc cancels; every other key just edits the filter.
    if (state === "idle" && picker !== null) {
      menu.update(editor.value(), picker.items, "substring");
      if (action.type === "up" || action.type === "down") {
        if (action.type === "up") menu.moveUp();
        else menu.moveDown();
        schedulePaint();
        return;
      }
      if (action.type === "submit" || action.type === "tab") {
        const current = menu.current();
        const text = editor.value().trim();
        const run = picker.onPick;
        closePicker();
        if (current) {
          run(current.name);
        } else if (text.startsWith("/") && text.length > 1) {
          // Nothing matched the filter but the text looks like a command — e.g. a
          // second Enter raced the picker open and later keystrokes landed in its
          // filter. Re-submit it instead of silently dropping it.
          submit(text);
        }
        schedulePaint();
        return;
      }
    }

    // Slash-command menu: refresh the filter on every keystroke; while open it owns
    // Up/Down (move the highlight), Tab (complete) and Enter (complete a partial name;
    // a complete command name submits).
    if (state === "idle" && picker === null) {
      menu.update(editor.value(), commands);
      if (menu.isOpen()) {
        if (action.type === "up" || action.type === "down") {
          if (action.type === "up") menu.moveUp();
          else menu.moveDown();
          schedulePaint();
          return;
        }
        if (action.type === "tab") {
          acceptMenu();
          schedulePaint();
          return;
        }
        if (
          action.type === "submit" &&
          !menu.isCompleteCommand(editor.value().trim())
        ) {
          acceptMenu();
          schedulePaint();
          return;
        }
      }
    }

    switch (action.type) {
      case "ctrlC": {
        const sigint = decideSigint(state, !editor.isEmpty());
        if (sigint === "abort") {
          if (abortTurn) {
            transcript.printLine(dim(t.taskInterrupted()));
            abortTurn();
            abortTurn = null;
          }
        } else if (sigint === "clear") {
          editor.clear();
        } else if (sigint === "confirm-exit") {
          state = "confirming-exit";
        } else if (sigint === "exit") {
          closed = true;
          finish();
          return;
        }
        break;
      }
      case "submit": {
        if (state !== "idle") {
          // Slash commands stay commands even mid-run; anything else a user submits
          // while a task runs is steering for that Task (POST /steer). /lang and
          // /help are pure UI; /exit and /quit close the TUI (the running Task
          // continues server-side and stays resumable).
          const text = editor.value().trim();
          if (text.length > 0) {
            editor.commitHistory(text);
            editor.clear();
            if (text === "/exit" || text === "/quit") {
              closed = true;
              finish();
              break;
            }
            if (text === "/help") {
              for (const helpLine of t.tui.helpLines())
                transcript.printLine(helpLine);
              break;
            }
            if (text === "/lang" || text.startsWith("/lang ")) {
              const value = text.slice("/lang".length).trim();
              if (value === "") {
                switchLanguage(currentLang === "en" ? "zh" : "en");
              } else if (value === "en" || value === "zh") {
                switchLanguage(value);
              } else {
                transcript.printLine(t.error(t.langInvalid(value)));
              }
              break;
            }
            // A 409 (the task just finished — the running->idle race) must not drop
            // the line, so it becomes the next prompt.
            void client
              .request("POST", `/api/sessions/${session.sessionId}/steer`, {
                text,
              })
              .then(() => {
                transcript.printLine(dim(t.steerQueued(text)));
              })
              .catch(() => {
                queuedPrompt = text;
              });
          }
          break;
        }
        const text = editor.value();
        if (text.trim().length > 0) submit(text);
        else editor.clear();
        break;
      }
      case "newline":
        editor.insertNewline();
        break;
      case "text":
        // Also while a task runs: the buffer is the steering draft, sent by Enter
        // (same as typing into the chat REPL mid-run).
        editor.insertText(action.text);
        break;
      case "backspace":
        editor.backspace();
        break;
      case "delete":
        editor.deleteForward();
        break;
      case "deleteToStart":
        editor.deleteToLineStart();
        break;
      case "deleteToEnd":
        editor.deleteToLineEnd();
        break;
      case "deleteWord":
        editor.deleteWordBackward();
        break;
      case "left":
        editor.moveLeft();
        break;
      case "right":
        editor.moveRight();
        break;
      // Up/Down scroll the transcript — that is also what the mouse wheel drives (the
      // terminal's alternate-scroll translation sends ↑/↓), and the wheel must never
      // touch the input box. Inside a multi-line buffer the keys move the cursor instead
      // (clearly editing); input history lives on Ctrl-P / Ctrl-N.
      case "up":
        if (editor.lines().length > 1 && editor.cursor().row > 0)
          editor.moveUp();
        else scrollBack += 3;
        break;
      case "down":
        if (
          editor.lines().length > 1 &&
          editor.cursor().row < editor.lines().length - 1
        ) {
          editor.moveDown();
        } else {
          scrollBack = Math.max(0, scrollBack - 3);
        }
        break;
      case "historyPrev":
        editor.historyPrev();
        break;
      case "historyNext":
        editor.historyNext();
        break;
      case "home":
        editor.moveHome();
        break;
      case "end":
        editor.moveEnd();
        break;
      case "pageUp":
        scrollBack += Math.max(
          1,
          screen.viewportRows(inputContentRows(), menuRows()) - 1,
        );
        break;
      case "pageDown":
        scrollBack = Math.max(
          0,
          scrollBack -
            Math.max(
              1,
              screen.viewportRows(inputContentRows(), menuRows()) - 1,
            ),
        );
        break;
      case "ignored":
        break;
    }
    schedulePaint();
  });

  // --- Teardown ---
  let resolveDone: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const finish = (): void => {
    out.off("resize", onResize);
    cleanup();
    resolveDone();
    // The server client's keep-alive connections and any open SSE stream keep the
    // Node event loop alive after the UI is gone; exiting explicitly is the same
    // contract `penguin chat` achieves by closing its readline interface.
    process.exit(0);
  };

  // --- Welcome banner: the FIRST transcript content on each startup, scrolling
  // naturally as interaction pushes it up (Claude Code's behavior) ---
  for (const line of t.tui.banner(
    VERSION,
    session.agentId,
    session.modelId,
    session.workspace,
  )) {
    transcript.printLine(line);
  }
  if (resumedMessages !== null) {
    transcript.printLine(
      dim(t.resumedBanner(session.sessionId, resumedMessages.length)),
    );
    renderHistory(resumedMessages, transcript.writable, t, {
      collapseToolOutput: !verbose,
      hideThinking: true,
    });
  }
  repaint();

  // The copy-pastable resume command for one Session (same shape as chat's exit hint).
  const resumeCommand = (sessionId: string): string =>
    `penguin chat --resume ${sessionId}` +
    (opts.projectId ? ` --project-id ${opts.projectId}` : "") +
    (opts.agentId ? ` --agent-id ${opts.agentId}` : "");

  /**
   * One server-driven turn: subscribe, POST via `post`, watch to idle. Returns once the
   * turn (or compaction/goal) has fully settled. Wires this turn's Ctrl-C to POST
   * /abort exactly once.
   */
  const runTurn = async (
    post: () => Promise<unknown>,
    watch: { goal?: boolean } = {},
  ): Promise<void> => {
    const stream = new SessionStream(client, session.sessionId, t);
    let aborted = false;
    abortTurn = () => {
      if (aborted) return;
      aborted = true;
      void client
        .request("POST", `/api/sessions/${session.sessionId}/abort`)
        .catch(() => undefined);
    };
    try {
      await stream.waitReady();
      await post();
      await watchTask(stream, {
        client,
        sessionId: session.sessionId,
        t,
        renderer,
        approvalPrompt: interactivePrompt,
        ...(watch.goal ? { goal: { out: transcript.writable } } : {}),
      });
    } finally {
      abortTurn = null;
      stream.close();
    }
  };

  const interactivePrompt = (
    _tc: AmspRecord<ToolCallPayload>,
  ): Promise<ApprovalDecision> =>
    new Promise((resolve) => {
      state = "approving";
      pendingApproval = (decision) => {
        state = "running";
        resolve(decision);
      };
      schedulePaint();
    });

  /** Switch the interface language live; persistence trails asynchronously. */
  const switchLanguage = (lang: Language): void => {
    process.env.PENGUIN_LANG = lang;
    currentLang = lang;
    t = withTuiGroup(getMessages(lang), lang);
    commands = t.tui.slashCommands();
    renderer = new TuiRenderer(transcript, t, { collapseToolOutput: !verbose });
    transcript.printLine(dim(t.tui.langSwitched(lang)));
    // Persist for future terminals, without ever blocking the switch: on Windows the
    // shell startup file is a bash-ism no PowerShell ever reads — setx writes the user
    // environment instead (it can stall for many seconds inside a penguin process, so
    // the outcome line trails the switch rather than gating it). Elsewhere the startup
    // file gets the same write `penguin config lang` performs (minus its shell restart).
    void (async () => {
      try {
        if (process.platform === "win32") {
          await promisify(exec)(`setx PENGUIN_LANG ${lang}`, {
            windowsHide: true,
            timeout: 10_000,
          });
          transcript.printLine(
            dim(t.tui.langPersisted(t.tui.langPersistWhereEnv())),
          );
        } else {
          const { rcPath } = await applyLanguageToRc(lang, {
            shell: process.env.SHELL,
            home: homedir(),
          });
          transcript.printLine(dim(t.tui.langPersisted(rcPath)));
        }
      } catch {
        transcript.printLine(dim(t.tui.langPersistFailed()));
      }
    })();
  };

  const openPicker = (
    items: SlashCommand[],
    onPick: (name: string) => void,
  ): void => {
    picker = { items, onPick };
    editor.clear();
    schedulePaint();
  };
  const closePicker = (): void => {
    picker = null;
    editor.clear();
    menu.update("", []);
  };

  /** Fetched model list (DTO shape), cached for the picker and /model <ref>. */
  const fetchModels = async (): Promise<
    {
      provider: string;
      model_id: string;
      isDefault: boolean;
    }[]
  > => {
    const res = await client.request<
      { models?: Array<{ provider: string; modelId: string }> } & {
        defaultModel?: { provider: string; modelId: string };
      }
    >("GET", `/api/projects/${projectId}/models`);
    return (res.models ?? []).map((m) => ({
      provider: m.provider,
      model_id: m.modelId,
      isDefault:
        res.defaultModel?.provider === m.provider &&
        res.defaultModel?.modelId === m.modelId,
    }));
  };

  let modelsCache: Awaited<ReturnType<typeof fetchModels>> | null = null;
  const currentModels = async () => {
    modelsCache ??= await fetchModels();
    return modelsCache;
  };

  const openModelPicker = (): void => {
    void currentModels().then((entries) => {
      const items: SlashCommand[] = entries.map((entry) => {
        const isCurrent =
          entry.provider === session.provider &&
          entry.model_id === session.modelId;
        const marks = [
          entry.isDefault ? `* ${t.tui.modelDefault()}` : "",
          isCurrent ? t.tui.modelCurrent() : "",
        ]
          .filter(Boolean)
          .join(" · ");
        return {
          name: `${entry.provider}/${entry.model_id}`,
          argHint: "",
          description: marks,
        };
      });
      openPicker(items, (name) => void switchModel(name));
    });
  };

  const switchModel = async (ref: string): Promise<void> => {
    const pick = pickModel(await currentModels(), ref);
    if (!pick.ok) {
      transcript.printLine(
        t.error(
          pick.reason === "ambiguous"
            ? t.tui.modelAmbiguous(ref)
            : t.tui.modelNotFound(ref),
        ),
      );
      return;
    }
    if (
      pick.entry.provider === session.provider &&
      pick.entry.model_id === session.modelId
    ) {
      transcript.printLine(
        dim(t.tui.modelSame(`${pick.entry.provider}/${pick.entry.model_id}`)),
      );
      return;
    }
    // Models bind at Session creation, so switching starts a new Session (the /clear
    // flow); the transcript stays, the old Session stays resumable.
    try {
      const origin = buildModelSwitchMessage({
        sessionId: session.sessionId,
        workspace: session.workspace,
        prevModelId: session.modelId,
        prevProvider: session.provider,
      });
      const next = await createServerSession(client, {
        projectId,
        agentId,
        workspace: session.workspace,
        modelId: pick.entry.model_id,
        provider: pick.entry.provider,
        approvalMode: session.approvalMode,
      });
      const pin = session.thinkingLevel;
      if (pin) {
        await client.request("PATCH", `/api/sessions/${next.sessionId}`, {
          thinkingLevel: pin,
        });
      }
      if (resumable) {
        transcript.printLine(
          dim(t.resumeHint(resumeCommand(session.sessionId))),
        );
      }
      session = pin ? { ...next, thinkingLevel: pin } : next;
      renderer = new TuiRenderer(transcript, t, {
        collapseToolOutput: !verbose,
      });
      resumable = false;
      stagedOrigin = origin;
      transcript.printLine(
        t.tui.modelSwitched(`${pick.entry.provider}/${pick.entry.model_id}`),
      );
      // Persist the choice as the Project's default: a CLI "switch model" that resets on
      // the next launch is a trap (the Web app keeps per-conversation forks instead).
      try {
        await client.request(
          "PUT",
          `/api/projects/${projectId}/models/default`,
          {
            provider: pick.entry.provider,
            modelId: pick.entry.model_id,
          },
        );
        transcript.printLine(dim(t.tui.modelSavedDefault()));
      } catch (err) {
        transcript.printLine(
          dim(
            t.tui.modelDefaultSaveFailed(
              err instanceof Error ? err.message : String(err),
            ),
          ),
        );
      }
      modelsCache = null;
    } catch (err) {
      // e.g. the picked provider has no API key — keep the current Session.
      transcript.printLine(
        t.error(err instanceof Error ? err.message : String(err)),
      );
    }
  };

  const openAgentPicker = (): void => {
    void listAgents(client, projectId)
      .then((agents) => {
        const items: SlashCommand[] = agents
          .map((a) => a.agentId)
          .sort()
          .map((id) => ({
            name: id,
            argHint: "",
            description: id === session.agentId ? t.tui.modelCurrent() : "",
          }));
        openPicker(items, (id) => void handoffTo(id));
      })
      .catch((err: unknown) => {
        transcript.printLine(
          t.error(err instanceof Error ? err.message : String(err)),
        );
      });
  };

  const handoffTo = async (id: string): Promise<void> => {
    if (id === session.agentId) {
      transcript.printLine(dim(t.tui.agentSame(id)));
      return;
    }
    // Handoff (the Web composer's /agent): a new Session under the target Agent,
    // whose first message is a [handoff_from] origin block naming this one.
    try {
      const origin = buildHandoffMessage({
        agentId: session.agentId,
        sessionId: session.sessionId,
        workspace: session.workspace,
      });
      const next = await createServerSession(client, {
        projectId,
        agentId: id,
        workspace: session.workspace,
        modelId: session.modelId,
        provider: session.provider,
        approvalMode: session.approvalMode,
      });
      const pin = session.thinkingLevel;
      if (pin) {
        await client.request("PATCH", `/api/sessions/${next.sessionId}`, {
          thinkingLevel: pin,
        });
      }
      if (resumable) {
        transcript.printLine(
          dim(t.resumeHint(resumeCommand(session.sessionId))),
        );
      }
      session = pin ? { ...next, thinkingLevel: pin } : next;
      renderer = new TuiRenderer(transcript, t, {
        collapseToolOutput: !verbose,
      });
      resumable = false;
      selectedSkills.clear();
      stagedOrigin = origin;
      transcript.printLine(t.tui.agentHanded(id));
    } catch (err) {
      transcript.printLine(
        t.error(err instanceof Error ? err.message : String(err)),
      );
    }
  };

  const fetchSkills = async (): Promise<SkillMetadataItem[]> => {
    const res = await client.request<{ skills?: SkillMetadataItem[] }>(
      "GET",
      `/api/projects/${projectId}/agents/${session.agentId}/skills`,
    );
    return res.skills ?? [];
  };

  const openSkillsPicker = (): void => {
    void fetchSkills()
      .then((installed) => {
        if (installed.length === 0) {
          transcript.printLine(dim(t.tui.skillsNone()));
          return;
        }
        const items: SlashCommand[] = installed.map((skill) => {
          const desc =
            currentLang === "zh"
              ? (skill.shortDescriptionZh ??
                skill.shortDescription ??
                skill.description)
              : (skill.shortDescription ?? skill.description);
          return {
            name: skill.name,
            argHint: "",
            description: `${selectedSkills.has(skill.name) ? "* " : ""}${desc}`,
          };
        });
        openPicker(items, (name) => {
          // Toggle and reopen, so one visit can pick several skills; Esc closes.
          if (selectedSkills.has(name)) {
            selectedSkills.delete(name);
            transcript.printLine(dim(t.tui.skillsDeselected(name)));
          } else {
            selectedSkills.add(name);
            transcript.printLine(t.tui.skillsSelected(name));
          }
          openSkillsPicker();
        });
      })
      .catch((err: unknown) => {
        transcript.printLine(
          t.error(err instanceof Error ? err.message : String(err)),
        );
      });
  };

  const openThinkingPicker = (): void => {
    const current = thinkingOverride ?? sessionThinkingDefault();
    const items: SlashCommand[] = (
      ["low", "medium", "high", "xhigh", "max"] as const
    ).map((level) => ({
      name: level,
      argHint: "",
      description: level === current ? t.tui.modelCurrent() : "",
    }));
    openPicker(items, (level) => {
      thinkingOverride = level as ThinkingLevelName;
      transcript.printLine(t.thinkingSet(level));
    });
  };

  // --- Main loop (mirrors chat.ts) ---
  const askPrompt = (): Promise<string | null> =>
    new Promise((resolve) => {
      if (closed) {
        resolve(null);
        return;
      }
      if (queuedPrompt !== null) {
        const line = queuedPrompt;
        queuedPrompt = null;
        state = "idle";
        resolve(line);
        return;
      }
      state = "idle";
      pendingSubmit = (text) => {
        pendingSubmit = null;
        resolve(text);
      };
      schedulePaint();
    });

  void (async () => {
    try {
      for (;;) {
        const line = await askPrompt();
        if (line === null) break;
        const text = line.trim();
        if (text === "/exit" || text === "/quit") break;
        if (text.length === 0) continue;

        if (text === "/help") {
          for (const helpLine of t.tui.helpLines())
            transcript.printLine(helpLine);
          continue;
        }
        if (text === "/lang" || text.startsWith("/lang ")) {
          const value = text.slice("/lang".length).trim();
          if (value === "") {
            // No argument toggles — with exactly two languages, that is what a bare
            // "/lang" + Enter means to the person typing it.
            switchLanguage(currentLang === "en" ? "zh" : "en");
          } else if (value === "en" || value === "zh") {
            switchLanguage(value);
          } else {
            transcript.printLine(t.error(t.langInvalid(value)));
          }
          continue;
        }
        if (text === "/model") {
          openModelPicker();
          continue;
        }
        if (text.startsWith("/model ")) {
          await switchModel(text.slice("/model".length).trim());
          continue;
        }
        if (text === "/agent") {
          openAgentPicker();
          continue;
        }
        if (text.startsWith("/agent ")) {
          const arg = text.slice("/agent".length).trim();
          const ids = (await listAgents(client, projectId)).map(
            (a) => a.agentId,
          );
          if (!ids.includes(arg)) {
            transcript.printLine(t.error(t.tui.agentNotFound(arg)));
          } else {
            await handoffTo(arg);
          }
          continue;
        }
        if (text === "/skills") {
          openSkillsPicker();
          continue;
        }
        if (text.startsWith("/skills ")) {
          const args = text
            .slice("/skills".length)
            .trim()
            .split(/\s+/)
            .filter(Boolean);
          if (args[0] === "off") {
            selectedSkills.clear();
            transcript.printLine(dim(t.tui.skillsCleared()));
          } else {
            const installed = await fetchSkills();
            for (const name of args) {
              if (!installed.some((skill) => skill.name === name)) {
                transcript.printLine(t.error(t.tui.skillNotFound(name)));
              } else if (selectedSkills.has(name)) {
                selectedSkills.delete(name);
                transcript.printLine(dim(t.tui.skillsDeselected(name)));
              } else {
                selectedSkills.add(name);
                transcript.printLine(t.tui.skillsSelected(name));
              }
            }
          }
          continue;
        }
        if (text === "/thinking") {
          openThinkingPicker();
          continue;
        }
        if (text.startsWith("/thinking ")) {
          const parsed = parseThinkingCommand(text);
          if (!parsed.ok) {
            transcript.printLine(t.error(t.thinkingInvalid(parsed.value)));
          } else if (parsed.level === null) {
            const sessionDefault = sessionThinkingDefault();
            transcript.printLine(
              thinkingOverride
                ? t.tui.thinkingCurrentOverride(thinkingOverride, sessionDefault)
                : t.tui.thinkingCurrentDefault(sessionDefault),
            );
          } else {
            thinkingOverride = parsed.level;
            transcript.printLine(t.thinkingSet(parsed.level));
          }
          continue;
        }
        if (text === "/verbose") {
          verbose = !verbose;
          renderer.setCollapseToolOutput(!verbose);
          transcript.printLine(verbose ? t.verboseOn() : t.verboseOff());
          continue;
        }

        state = "running";
        startSpinner();
        schedulePaint();
        try {
          if (text === "/compact") {
            // Proactive compaction: POST /compact, render its paired events from the
            // stream; a 409 (nothing to compact) prints one line of feedback.
            const startedAt = Date.now();
            try {
              await runTurn(() =>
                client.request(
                  "POST",
                  `/api/sessions/${session.sessionId}/compact`,
                ),
              );
              resumable = true;
            } catch (err) {
              if (err instanceof ApiError && err.status === 409) {
                transcript.printLine(t.compactNothing());
              } else {
                throw err;
              }
            } finally {
              renderer.endCompact(Date.now() - startedAt);
            }
          } else if (text === "/clear") {
            // Start over with a brand-new blank Session on the same Workspace and model;
            // the old Session stays on the server (resumable).
            const next = await createServerSession(client, {
              projectId,
              agentId,
              workspace: session.workspace,
              modelId: session.modelId,
              provider: session.provider,
              approvalMode: session.approvalMode,
            });
            const pin = session.thinkingLevel;
            if (pin) {
              await client.request("PATCH", `/api/sessions/${next.sessionId}`, {
                thinkingLevel: pin,
              });
            }
            if (resumable) {
              transcript.printLine(
                dim(t.resumeHint(resumeCommand(session.sessionId))),
              );
            }
            session = pin ? { ...next, thinkingLevel: pin } : next;
            renderer = new TuiRenderer(transcript, t, {
              collapseToolOutput: !verbose,
            });
            resumable = false;
            transcript.printLine(t.clearDone());
          } else if (
            text === "/goal" ||
            text.startsWith("/goal:") ||
            text.startsWith("/goal ")
          ) {
            const parsed = parseGoalCommand(text);
            if (!parsed.ok) {
              transcript.printLine(
                t.error(
                  parsed.reason === "budget"
                    ? t.goalBudgetInvalid(parsed.value)
                    : t.goalUsage(),
                ),
              );
            } else {
              resumable = true;
              await runTurn(
                () =>
                  client.request(
                    "POST",
                    `/api/sessions/${session.sessionId}/tasks`,
                    {
                      input: [{ type: "text", text: parsed.objective }],
                      ...(thinkingOverride
                        ? { thinkingLevel: thinkingOverride }
                        : {}),
                      goal: { budget: parsed.budget },
                    },
                  ),
                { goal: true },
              );
            }
          } else {
            // Echo the submitted prompt into the transcript (history renders it as `> text`).
            transcript.printLine(`\n${ACCENT}>${RESET} ${text}`);
            resumable = true;
            // A staged origin block (handoff / model switch) leads the conversation; selected
            // Skills wrap the text in a [use_skills] block (same marker blocks the Web sends).
            const body =
              selectedSkills.size > 0
                ? buildSkillsMessage([...selectedSkills], text)
                : text;
            const input =
              stagedOrigin !== null
                ? [
                    { type: "text", text: stagedOrigin },
                    { type: "text", text: body },
                  ]
                : [{ type: "text", text: body }];
            stagedOrigin = null;
            await runTurn(() =>
              client.request(
                "POST",
                `/api/sessions/${session.sessionId}/tasks`,
                {
                  input,
                  ...(thinkingOverride
                    ? { thinkingLevel: thinkingOverride }
                    : {}),
                },
              ),
            );
          }
        } catch (err) {
          transcript.printLine(
            t.error(err instanceof Error ? err.message : String(err)),
          );
        } finally {
          stopSpinner();
          abortTurn = null;
          state = "idle";
          scrollBack = 0;
          schedulePaint();
        }
      }
    } finally {
      closed = true;
      finish();
      // After leaving the alternate screen, the resume hint goes to the normal scrollback.
      if (resumable) {
        out.write(`${dim(t.resumeHint(resumeCommand(session.sessionId)))}\n`);
      }
    }
  })();

  await done;
}
