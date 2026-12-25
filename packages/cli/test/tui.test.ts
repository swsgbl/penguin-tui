import { describe, expect, it } from "vitest";
import {
  clipToWidth,
  displayWidth,
  stripAnsi,
  wrapLine,
} from "../src/tui/width.js";
import { TranscriptBuffer } from "../src/tui/transcript.js";
import { InputEditor, wrapEditorView } from "../src/tui/editor.js";
import { mapKey } from "../src/tui/keymap.js";
import {
  SlashMenu,
  MAX_MENU_ROWS,
  type SlashCommand,
} from "../src/tui/slash-menu.js";
import { pickModel, type PickerModelEntry } from "../src/tui/model-picker.js";
import { Screen } from "../src/tui/screen.js";
import { TuiRenderer } from "../src/tui/tui-renderer.js";
import { ESC_HOLD_TIMEOUT_MS, SgrMouseFilter } from "../src/tui/sgr-mouse.js";
import { tuiMessages, withTuiGroup } from "../src/tui/messages.js";

const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

describe("tui width (ANSI-aware)", () => {
  it("stripAnsi removes CSI sequences", () => {
    expect(stripAnsi(`${DIM}hello${RESET}`)).toBe("hello");
  });
  it("displayWidth counts ASCII as 1 and CJK as 2, ignoring escapes", () => {
    expect(displayWidth("abc")).toBe(3);
    expect(displayWidth("模型")).toBe(4);
    expect(displayWidth(`${DIM}模型ab${RESET}`)).toBe(6);
    expect(displayWidth("a中b")).toBe(4);
  });
  it("clipToWidth keeps escapes intact and closes an open style", () => {
    const clipped = clipToWidth(`${DIM}abcdef${RESET}`, 3);
    expect(stripAnsi(clipped)).toBe("abc");
    expect(clipped.endsWith(RESET)).toBe(true);
  });
  it("clipToWidth never tears a wide character", () => {
    expect(stripAnsi(clipToWidth("模型", 3))).toBe("模");
    expect(stripAnsi(clipToWidth("模型", 4))).toBe("模型");
  });
  it("wrapLine hard-wraps to width and preserves style across fragments", () => {
    const fragments = wrapLine(`${DIM}abcdefgh${RESET}`, 3);
    expect(fragments.map(stripAnsi)).toEqual(["abc", "def", "gh"]);
    // A fragment cut inside the dim span is closed; the next one reopens it.
    expect(fragments[0]!.endsWith(RESET)).toBe(true);
    expect(fragments[1]!.startsWith(DIM)).toBe(true);
  });
  it("wrapLine wraps CJK on cell boundaries", () => {
    expect(wrapLine("模型测试", 4).map(stripAnsi)).toEqual(["模型", "测试"]);
    expect(wrapLine("ab模型", 4).map(stripAnsi)).toEqual(["ab模", "型"]);
  });
  it("wrapLine edge cases", () => {
    expect(wrapLine("", 10)).toEqual([""]);
    expect(wrapLine("abc", 0)).toEqual([""]);
  });
});

describe("tui TranscriptBuffer", () => {
  it("splits chunks into lines and keeps the open line", async () => {
    const buf = new TranscriptBuffer();
    buf.writable.write("hello");
    expect(buf.lines()).toEqual(["hello"]);
    buf.writable.write(" world\nnext\n");
    expect(buf.lines()).toEqual(["hello world", "next"]);
    buf.writable.write("partial");
    expect(buf.lines()).toEqual(["hello world", "next", "partial"]);
  });
  it("wraps to the viewport width and caches per width", () => {
    const buf = new TranscriptBuffer();
    buf.printLine("abcdef");
    expect(buf.wrapped(3)).toEqual(["abc", "def"]);
    expect(buf.wrapped(6)).toEqual(["abcdef"]);
    expect(buf.wrappedLength(3)).toBe(2);
  });
  it("notifies listeners on write and on clear", () => {
    const buf = new TranscriptBuffer();
    let n = 0;
    buf.onChange(() => n++);
    buf.printLine("x");
    buf.clear();
    expect(n).toBe(2);
    expect(buf.lines()).toEqual([]);
  });
});

describe("tui InputEditor", () => {
  it("inserts text and newlines at the cursor", () => {
    const ed = new InputEditor();
    ed.insertText("hello");
    ed.insertNewline();
    ed.insertText("world");
    expect(ed.lines()).toEqual(["hello", "world"]);
    expect(ed.value()).toBe("hello\nworld");
    expect(ed.cursor()).toEqual({ row: 1, col: 5 });
  });
  it("backspace merges lines at column 0", () => {
    const ed = new InputEditor();
    ed.insertText("ab\ncd");
    ed.moveHome();
    ed.backspace();
    expect(ed.lines()).toEqual(["abcd"]);
    expect(ed.cursor()).toEqual({ row: 0, col: 2 });
  });
  it("inserts a paste (multi-line) in the middle of a line", () => {
    const ed = new InputEditor();
    ed.insertText("startend");
    ed.moveLeft();
    ed.moveLeft();
    ed.moveLeft();
    ed.insertText("X\nY");
    expect(ed.value()).toBe("startX\nYend");
  });
  it("browses history and restores the draft", () => {
    const ed = new InputEditor();
    ed.commitHistory("first");
    ed.commitHistory("second");
    ed.insertText("draft");
    expect(ed.historyPrev()).toBe(true);
    expect(ed.value()).toBe("second");
    expect(ed.historyPrev()).toBe(true);
    expect(ed.value()).toBe("first");
    expect(ed.historyPrev()).toBe(false);
    expect(ed.historyNext()).toBe(true);
    expect(ed.historyNext()).toBe(true);
    expect(ed.value()).toBe("draft");
  });
  it("wrapEditorView soft-wraps display rows and maps the cursor", () => {
    const view = wrapEditorView(["abcdefghij", "xy"], { row: 0, col: 7 }, 5);
    expect(view.rows).toEqual(["abcde", "fghij", "xy"]);
    expect(view.cursorRow).toBe(1);
    expect(view.cursorCol).toBe(2); // prefix "abcdefg": second fragment, column 2
  });
  it("wrapEditorView handles CJK widths and empty lines", () => {
    const view = wrapEditorView(["模型测试", "", "ab"], { row: 1, col: 0 }, 4);
    expect(view.rows).toEqual(["模型", "测试", "", "ab"]);
    expect(view.cursorRow).toBe(2);
    expect(view.cursorCol).toBe(0);
    const end = wrapEditorView(["abc"], { row: 0, col: 3 }, 10);
    expect(end).toEqual({ rows: ["abc"], cursorRow: 0, cursorCol: 3 });
  });

  it("does not record blank history entries", () => {
    const ed = new InputEditor();
    ed.commitHistory("   ");
    expect(ed.historyPrev()).toBe(false);
  });
  it("deletes to the line start / end and kills the previous word", () => {
    const ed = new InputEditor();
    ed.insertText("abc def ghi");
    ed.moveLeft();
    ed.moveLeft();
    ed.moveLeft(); // cursor between "ghi"
    ed.deleteToLineStart();
    expect(ed.value()).toBe("ghi");
    expect(ed.cursor().col).toBe(0);
    ed.insertText("X");
    expect(ed.value()).toBe("Xghi");

    const ed2 = new InputEditor();
    ed2.insertText("abc def");
    ed2.moveLeft();
    ed2.moveLeft();
    ed2.deleteToLineEnd();
    expect(ed2.value()).toBe("abc d");
    expect(ed2.cursor().col).toBe(5);

    const ed3 = new InputEditor();
    ed3.insertText("one two three");
    // cursor sits right after the last word: Ctrl-W kills it (shell semantics).
    ed3.deleteWordBackward();
    expect(ed3.value()).toBe("one two ");
    ed3.deleteWordBackward();
    expect(ed3.value()).toBe("one ");
    ed3.deleteWordBackward();
    expect(ed3.value()).toBe("");
    expect(ed3.deleteWordBackward()).toBeUndefined();
  });
});

describe("tui keymap", () => {
  it("Enter submits; Shift/Meta+Enter and Ctrl+J insert a newline", () => {
    expect(mapKey("\r", { name: "return" }).type).toBe("submit");
    expect(mapKey("\r", { name: "return", shift: true }).type).toBe("newline");
    expect(mapKey("\r", { name: "return", meta: true }).type).toBe("newline");
    // Node reports a literal LF (Ctrl+J) as name "enter" — the real event shape.
    expect(mapKey("\n", { name: "enter" }).type).toBe("newline");
    expect(mapKey("\n", { name: "linefeed" }).type).toBe("newline");
  });
  it("Ctrl-C is its own action, never text", () => {
    expect(mapKey("\x03", { name: "c", ctrl: true }).type).toBe("ctrlC");
  });
  it("navigation and editing keys", () => {
    expect(mapKey(undefined, { name: "up" }).type).toBe("up");
    expect(mapKey(undefined, { name: "pagedown" }).type).toBe("pageDown");
    expect(mapKey("\x7f", { name: "backspace" }).type).toBe("backspace");
    expect(mapKey(undefined, { name: "delete" }).type).toBe("delete");
    expect(mapKey(undefined, { name: "home" }).type).toBe("home");
  });
  it("printable text passes through; tab is a completion action; bare controls are ignored", () => {
    expect(mapKey("a", {})).toEqual({ type: "text", text: "a" });
    expect(mapKey("中", {})).toEqual({ type: "text", text: "中" });
    expect(mapKey("\t", { name: "tab" })).toEqual({ type: "tab" });
    expect(mapKey(undefined, { name: "escape" }).type).toBe("escape");
    expect(mapKey("\x1a", { name: "z", ctrl: true }).type).toBe("ignored");
  });
  it("Ctrl-A/E jump, Ctrl-U/K delete to line edges, Ctrl-W kills a word", () => {
    expect(mapKey("\x01", { name: "a", ctrl: true }).type).toBe("home");
    expect(mapKey("\x05", { name: "e", ctrl: true }).type).toBe("end");
    expect(mapKey("\x15", { name: "u", ctrl: true }).type).toBe(
      "deleteToStart",
    );
    expect(mapKey("\x0b", { name: "k", ctrl: true }).type).toBe("deleteToEnd");
    expect(mapKey("\x17", { name: "w", ctrl: true }).type).toBe("deleteWord");
  });
  it("Ctrl-P/N browse history — Up/Down belong to the transcript (wheel)", () => {
    expect(mapKey("\x10", { name: "p", ctrl: true })).toEqual({
      type: "historyPrev",
    });
    expect(mapKey("\x0e", { name: "n", ctrl: true })).toEqual({
      type: "historyNext",
    });
  });
});

describe("tui i18n strings (en/zh parity)", () => {
  it("both languages provide every TUI string", () => {
    for (const lang of ["en", "zh"] as const) {
      const t = { tui: tuiMessages(lang) };
      expect(t.tui.desc.length).toBeGreaterThan(0);
      expect(t.tui.requiresTty()).toContain("TTY");
      const banner = t.tui.banner("1.0.0", "ag", "m", "/ws");
      expect(banner.join("\n")).toContain("1.0.0");
      expect(banner.join("\n")).toContain("ag");
      expect(banner.join("\n")).toContain("m");
      expect(banner.join("\n")).toContain("/ws");
      expect(t.tui.placeholder().length).toBeGreaterThan(0);
      expect(t.tui.spinnerRunning("3s")).toContain("3s");
      expect(t.tui.statusScrolled(3)).toContain("3");
      expect(t.tui.keyHints()).toContain("/help");
      expect(t.tui.langSwitched(lang)).toContain(lang);
      expect(t.tui.helpLines().length).toBeGreaterThan(5);
    }
  });
  it("help lines teach the TUI-only commands in both languages", () => {
    const en = tuiMessages("en").helpLines().join("\n");
    const zh = tuiMessages("zh").helpLines().join("\n");
    for (const text of [en, zh]) {
      expect(text).toContain("/lang");
      expect(text).toContain("PageUp");
      expect(text).toContain("/goal");
    }
    expect(zh).toContain("命令");
    expect(en).toContain("Commands");
  });
});

describe("tui SlashMenu", () => {
  const cmds: SlashCommand[] = [
    {
      name: "/goal",
      argHint: "[:<budget>] <objective>",
      description: "run a goal to completion",
    },
    { name: "/compact", argHint: "", description: "compact the context now" },
    { name: "/clear", argHint: "", description: "start a fresh session" },
    {
      name: "/thinking",
      argHint: "[<level>]",
      description: "show or set the thinking level",
    },
    {
      name: "/lang",
      argHint: "<en|zh>",
      description: "switch the interface language",
    },
    { name: "/help", argHint: "", description: "command and key reference" },
    { name: "/exit", argHint: "", description: "exit the TUI" },
  ];

  it("opens on a bare slash listing every command", () => {
    const m = new SlashMenu();
    m.update("/", cmds);
    expect(m.isOpen()).toBe(true);
    expect(m.list()).toHaveLength(cmds.length);
    expect(m.selected()).toBe(0);
  });

  it("stays closed on empty or ordinary input", () => {
    const m = new SlashMenu();
    m.update("", cmds);
    expect(m.isOpen()).toBe(false);
    m.update("hello", cmds);
    expect(m.isOpen()).toBe(false);
  });

  it("filters by the typed prefix", () => {
    const m = new SlashMenu();
    m.update("/g", cmds);
    expect(m.list().map((c) => c.name)).toEqual(["/goal"]);
    m.update("/c", cmds);
    expect(m.list().map((c) => c.name)).toEqual(["/compact", "/clear"]);
  });

  it("closes on a space (argument zone) or a newline", () => {
    const m = new SlashMenu();
    m.update("/goal ", cmds);
    expect(m.isOpen()).toBe(false);
    m.update("/goal\nextra", cmds);
    expect(m.isOpen()).toBe(false);
  });

  it("an exact command name submits on Enter, argument-taking or not", () => {
    const m = new SlashMenu();
    m.update("/goal", cmds);
    expect(m.isOpen()).toBe(true);
    expect(m.list().map((c) => c.name)).toEqual(["/goal"]);
    // A complete name submits even when the command takes arguments — its handler
    // prints a usage hint for the missing argument instead of erroring on "".
    expect(m.isCompleteCommand("/goal")).toBe(true);
    m.update("/lang", cmds);
    expect(m.isCompleteCommand("/lang")).toBe(true);
    expect(m.isCompleteCommand("/go")).toBe(false);
    expect(m.isCompleteCommand("hello")).toBe(false);
    m.update("/exit", cmds);
    expect(m.isCompleteCommand("/exit")).toBe(true);
    expect(m.isOpen()).toBe(true);
  });

  it("moves the highlight with wrap-around", () => {
    const m = new SlashMenu();
    m.update("/", cmds);
    m.moveDown();
    expect(m.selected()).toBe(1);
    m.moveUp();
    expect(m.selected()).toBe(0);
    m.moveUp();
    expect(m.selected()).toBe(cmds.length - 1);
    m.moveDown();
    expect(m.selected()).toBe(0);
  });

  it("clamps the highlight when the filter shrinks the list", () => {
    const m = new SlashMenu();
    m.update("/", cmds);
    m.moveDown();
    m.moveDown();
    m.moveDown();
    expect(m.selected()).toBe(3);
    m.update("/c", cmds);
    expect(m.selected()).toBe(1);
  });

  it("acceptText appends a trailing space for argument-taking commands", () => {
    const m = new SlashMenu();
    m.update("/go", cmds);
    expect(m.acceptText()).toBe("/goal ");
    m.update("/ex", cmds);
    expect(m.acceptText()).toBe("/exit");
  });

  it("dismisses on Escape and reopens on the next keystroke", () => {
    const m = new SlashMenu();
    m.update("/", cmds);
    expect(m.isOpen()).toBe(true);
    m.dismiss("/");
    expect(m.isOpen()).toBe(false);
    m.update("/", cmds);
    expect(m.isOpen()).toBe(false);
    m.update("/c", cmds);
    expect(m.isOpen()).toBe(true);
  });

  it("substring matching powers the pickers (free-text filter, no slash)", () => {
    const items: SlashCommand[] = [
      { name: "zhipu/glm-5.2", argHint: "", description: "" },
      { name: "deepseek/deepseek-v4-flash", argHint: "", description: "" },
      { name: "zhipu/glm-5.1", argHint: "", description: "" },
    ];
    const m = new SlashMenu();
    m.update("glm", items, "substring");
    expect(m.list().map((c) => c.name)).toEqual([
      "zhipu/glm-5.2",
      "zhipu/glm-5.1",
    ]);
    m.update("flash", items, "substring");
    expect(m.list().map((c) => c.name)).toEqual(["deepseek/deepseek-v4-flash"]);
    m.update("", items, "substring");
    expect(m.list()).toHaveLength(3);
    m.update("xx", items, "substring");
    expect(m.isOpen()).toBe(false);
  });

  it("windows the candidate list so the highlight stays visible", () => {
    const many: SlashCommand[] = Array.from({ length: 12 }, (_, i) => ({
      name: `/cmd${i}`,
      argHint: "",
      description: `command ${i}`,
    }));
    const m = new SlashMenu();
    m.update("/", many);
    expect(m.window().rows).toHaveLength(MAX_MENU_ROWS);
    for (let i = 0; i < 11; i++) m.moveDown(); // selected = 11 (last)
    const win = m.window();
    expect(win.rows).toHaveLength(MAX_MENU_ROWS);
    expect(win.rows[win.rows.length - 1]).toBe(many[11]);
    expect(win.rows[0]).toBe(many[4]);
  });

  it("caps the window below MAX_MENU_ROWS for short terminals", () => {
    const many: SlashCommand[] = Array.from({ length: 12 }, (_, i) => ({
      name: `/cmd${i}`,
      argHint: "",
      description: `command ${i}`,
    }));
    const m = new SlashMenu();
    m.update("/", many);
    for (let i = 0; i < 4; i++) m.moveDown(); // selected = 4
    const win = m.window(3);
    expect(win.rows.map((c) => c.name)).toEqual(["/cmd2", "/cmd3", "/cmd4"]);
    expect(win.top).toBe(2);
  });
});

describe("tui TuiRenderer (thinking hidden)", () => {
  const asMsg = (payload: object) =>
    ({
      type: "model_msg",
      payload,
      origin: [],
      timestamp: new Date().toISOString(),
    }) as never;

  it("drops partial_thinking from the transcript and reports the thinking phase", () => {
    const transcript = new TranscriptBuffer();
    const renderer = new TuiRenderer(transcript, withTuiGroup({} as never, "en"));
    renderer.handle(
      asMsg({
        type: "partial_thinking",
        role: "assistant",
        event_type: "delta",
        thinking: "internal reasoning that must never appear",
      }),
    );
    expect(renderer.isThinking()).toBe(true);
    expect(transcript.lines().join("")).not.toContain("internal reasoning");
    renderer.handle(
      asMsg({
        type: "partial_text",
        role: "assistant",
        event_type: "delta",
        text: "visible answer",
      }),
    );
    expect(renderer.isThinking()).toBe(false);
    expect(transcript.lines().join("")).toContain("visible answer");
  });

  it("renders nothing at all for a thinking-only turn", () => {
    const transcript = new TranscriptBuffer();
    const renderer = new TuiRenderer(transcript, withTuiGroup({} as never, "en"));
    renderer.handle(
      asMsg({
        type: "partial_thinking",
        role: "assistant",
        event_type: "delta",
        thinking: "reason",
      }),
    );
    renderer.handle(
      asMsg({
        type: "partial_thinking",
        role: "assistant",
        event_type: "stop",
        thinking: "",
      }),
    );
    expect(renderer.isThinking()).toBe(true); // until text or a tool call arrives
    expect(transcript.lines().join("")).toBe("");
  });
});

describe("tui pickModel (/model argument)", () => {
  const entries: PickerModelEntry[] = [
    { provider: "deepseek", model_id: "deepseek-v4-flash" },
    { provider: "openrouter", model_id: "deepseek-v4-flash" },
    { provider: "zhipu", model_id: "glm-5.2" },
    { provider: "zhipu", model_id: "glm-5.1" },
  ];

  it("picks by 1-based list number", () => {
    expect(pickModel(entries, "1")).toEqual({ ok: true, entry: entries[0] });
    expect(pickModel(entries, "4")).toEqual({ ok: true, entry: entries[3] });
    expect(pickModel(entries, "9")).toEqual({ ok: false, reason: "none" });
  });
  it("picks by provider/id, disambiguating resold ids", () => {
    expect(pickModel(entries, "openrouter/deepseek-v4-flash")).toEqual({
      ok: true,
      entry: entries[1],
    });
    expect(pickModel(entries, "zhipu/glm-5.2")).toEqual({
      ok: true,
      entry: entries[2],
    });
  });
  it("an exact bare id still needs one provider; fragments must be unique", () => {
    expect(pickModel(entries, "deepseek-v4-flash")).toEqual({
      ok: false,
      reason: "ambiguous",
    });
    expect(pickModel(entries, "GLM-5.2")).toEqual({
      ok: true,
      entry: entries[2],
    });
    expect(pickModel(entries, "glm")).toEqual({
      ok: false,
      reason: "ambiguous",
    });
    expect(pickModel(entries, "gpt-9")).toEqual({ ok: false, reason: "none" });
  });
});

describe("tui Screen", () => {
  it("enables alternate scroll and never captures the mouse", () => {
    const chunks: string[] = [];
    const out = { write: (s: string) => void chunks.push(s) };
    const screen = new Screen(out as unknown as NodeJS.WritableStream);
    screen.enter();
    const enterOut = chunks.join("");
    expect(enterOut).toContain("\x1b[?1007h");
    expect(enterOut).not.toContain("\x1b[?1000h");
    expect(enterOut).not.toContain("\x1b[?1006h");
    screen.exit();
    const exitOut = chunks.join("");
    expect(exitOut).toContain("\x1b[?1007l");
    expect(exitOut).not.toContain("\x1b[?1000l");
  });
});

describe("tui SgrMouseFilter", () => {
  /** Feed `input` (optionally split into `chunks`) through a fresh filter; collect output + wheel events. */
  function pump(
    input: string,
    chunks: number[] = [input.length],
  ): Promise<{ out: string; wheels: number[] }> {
    const f = new SgrMouseFilter();
    const out: string[] = [];
    const wheels: number[] = [];
    f.on("data", (d: Buffer | string) => out.push(d.toString()));
    f.on("wheel", (e: { direction: number }) => wheels.push(e.direction));
    let offset = 0;
    for (const len of chunks) {
      f.write(input.slice(offset, offset + len));
      offset += len;
    }
    return new Promise((resolve, reject) => {
      f.on("error", reject);
      f.on("end", () => resolve({ out: out.join(""), wheels }));
      f.end();
    });
  }

  it("passes plain text through untouched", async () => {
    const { out, wheels } = await pump("hello world");
    expect(out).toBe("hello world");
    expect(wheels).toEqual([]);
  });

  it("translates wheel-up to a +1 wheel event and drops the sequence", async () => {
    const { out, wheels } = await pump("a\x1b[<64;5;10Mb");
    expect(out).toBe("ab");
    expect(wheels).toEqual([1]);
  });

  it("translates wheel-down to a -1 wheel event", async () => {
    const { out, wheels } = await pump("\x1b[<65;5;10M");
    expect(out).toBe("");
    expect(wheels).toEqual([-1]);
  });

  it("drops mouse clicks (button 0/1/2)", async () => {
    const { out, wheels } = await pump(
      "\x1b[<0;5;10M\x1b[<1;5;10M\x1b[<2;5;10M",
    );
    expect(out).toBe("");
    expect(wheels).toEqual([]);
  });

  it("passes ordinary escape sequences through whole", async () => {
    const { out, wheels } = await pump("\x1b[A\x1b[200~pasted\x1b[201~");
    expect(out).toBe("\x1b[A\x1b[200~pasted\x1b[201~");
    expect(wheels).toEqual([]);
  });

  it("reassembles a wheel sequence split across chunk boundaries", async () => {
    const { out, wheels } = await pump("\x1b[<64;5;10M", [3, 3, 3, 2]);
    expect(out).toBe("");
    expect(wheels).toEqual([1]);
  });

  it("reports a lone ESC as an escape event after the hold timeout", async () => {
    const f = new SgrMouseFilter();
    const out: string[] = [];
    let escapes = 0;
    f.on("data", (d: Buffer | string) => out.push(d.toString()));
    f.on("escape", () => escapes++);
    f.write("\x1b");
    expect(out.join("")).toBe("");
    expect(escapes).toBe(0);
    await new Promise((r) => setTimeout(r, ESC_HOLD_TIMEOUT_MS + 40));
    expect(escapes).toBe(1);
    expect(out.join("")).toBe("");
  });

  it("keeps a bare ESC that grows into an arrow sequence intact (no escape event)", async () => {
    let escapes = 0;
    const f = new SgrMouseFilter();
    f.on("escape", () => escapes++);
    const out: string[] = [];
    f.on("data", (d: Buffer | string) => out.push(d.toString()));
    f.write("\x1b");
    f.write("[A");
    await new Promise((r) => setTimeout(r, ESC_HOLD_TIMEOUT_MS + 20));
    expect(out.join("")).toBe("\x1b[A");
    expect(escapes).toBe(0);
  });
});
