/**
 * ANSI-aware display-width helpers for the TUI.
 *
 * The transcript stores styled lines (StreamRenderer output carries ANSI color escapes);
 * laying them out in a fixed-width viewport needs width math that ignores escape sequences
 * and counts East-Asian wide characters as two columns (the zh i18n catalog is full of
 * them). No third-party dependency: a compact wcwidth covering the ranges the CLI actually
 * prints (CJK ideographs, kana, Hangul, fullwidth forms, common emoji) plus zero-width
 * combining marks.
 */

const ESC = "";
const RESET = "[0m";

/** Matches one ANSI escape sequence: a CSI sequence, or an OSC terminated by BEL or ST. */
const ANSI_PATTERN = /\[[0-9;?]*[ -/]*[@-~]|\][^]*(?:|\\)/g;

/** Removes every ANSI escape sequence from `s`. */
export function stripAnsi(s: string): string {
  ANSI_PATTERN.lastIndex = 0;
  return s.replace(ANSI_PATTERN, "");
}

/** Display column width of one code point: 0 for combining/control, 2 for wide, else 1. */
export function codePointWidth(cp: number): number {
  if (cp === 0) return 0;
  // C0/C1 controls and DEL occupy no cell in our output (StreamRenderer never emits them raw).
  if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) return 0;
  // Combining marks and zero-width characters.
  if (
    (cp >= 0x0300 && cp <= 0x036f) ||
    (cp >= 0x0483 && cp <= 0x0489) ||
    (cp >= 0x0591 && cp <= 0x05bd) ||
    (cp >= 0x0610 && cp <= 0x061a) ||
    (cp >= 0x064b && cp <= 0x065f) ||
    (cp >= 0x20d0 && cp <= 0x20f0) ||
    (cp >= 0xfe00 && cp <= 0xfe0f) ||
    (cp >= 0xfe20 && cp <= 0xfe2f) ||
    cp === 0x200b ||
    cp === 0x200d ||
    cp === 0xfeff
  ) {
    return 0;
  }
  // Wide / fullwidth ranges (wcwidth "W" and "F").
  if (
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK Radicals .. CJK Symbols
    (cp >= 0x3041 && cp <= 0x33ff) || // Hiragana .. CJK Compatibility
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK Ext A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK Unified
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul Syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK Compatibility Ideographs
    (cp >= 0xfe30 && cp <= 0xfe6f) || // CJK Compatibility / Small Forms
    (cp >= 0xff00 && cp <= 0xff60) || // Fullwidth Forms
    (cp >= 0xffe0 && cp <= 0xffe6) || // Fullwidth signs
    (cp >= 0x1f300 && cp <= 0x1f64f) || // Emoji
    (cp >= 0x1f900 && cp <= 0x1f9ff) || // Supplemental Symbols and Pictographs
    (cp >= 0x20000 && cp <= 0x3fffd) // CJK Ext B and beyond
  ) {
    return 2;
  }
  return 1;
}

/** Display column width of a string, ignoring ANSI escapes; surrogate pairs count once. */
export function displayWidth(s: string): number {
  let w = 0;
  for (const ch of stripAnsi(s)) {
    w += codePointWidth(ch.codePointAt(0)!);
  }
  return w;
}

/**
 * One display cell: a visible character plus the ANSI sequences that immediately precede it
 * (attaching them keeps colors glued to the text they style when a line is clipped or
 * wrapped). Zero-width entries carry pure escape sequences (e.g. a trailing RESET).
 */
interface Cell {
  text: string;
  width: number;
}

/** Splits a styled string into display cells; escape sequences are never torn apart. */
function toCells(s: string): Cell[] {
  const cells: Cell[] = [];
  let pendingAnsi = "";
  let i = 0;
  while (i < s.length) {
    if (s[i] === ESC) {
      ANSI_PATTERN.lastIndex = i;
      const m = ANSI_PATTERN.exec(s);
      if (m && m.index === i) {
        pendingAnsi += m[0];
        i += m[0].length;
        continue;
      }
    }
    const cp = s.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    cells.push({ text: pendingAnsi + ch, width: codePointWidth(cp) });
    pendingAnsi = "";
    i += ch.length;
  }
  // Trailing escapes (e.g. a final RESET) become a zero-width tail cell so they survive slicing.
  if (pendingAnsi) cells.push({ text: pendingAnsi, width: 0 });
  return cells;
}

/** The last SGR sequence in `text` ("" when a RESET closed the style); "" for no SGR at all. */
function trailingSgr(text: string): string {
  let style = "";
  ANSI_PATTERN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ANSI_PATTERN.exec(text)) !== null) {
    if (m[0].startsWith(`${ESC}[`)) {
      style = m[0] === RESET || m[0] === `${ESC}[m` ? "" : m[0];
    }
  }
  return style;
}

/**
 * Takes the widest prefix of `s` fitting `width` columns, keeping ANSI sequences intact.
 * Appends a RESET when the cut leaves a style open, so the fragment never leaks color into
 * whatever is drawn after it.
 */
export function clipToWidth(s: string, width: number): string {
  if (width <= 0) return "";
  let used = 0;
  let out = "";
  for (const cell of toCells(s)) {
    if (cell.width > 0 && used + cell.width > width) break;
    out += cell.text;
    used += cell.width;
  }
  return trailingSgr(out) !== "" ? out + RESET : out;
}

/**
 * Hard-wraps one styled logical line to `width` columns (at least one entry; `""` wraps to
 * `[""]`). A fragment cut inside a styled span is closed with RESET and the next fragment
 * reopens the same style, so colors survive wrapping without bleeding across rows.
 */
export function wrapLine(s: string, width: number): string[] {
  if (width <= 0 || s === "") return [""];
  const lines: string[] = [];
  let cur = "";
  let used = 0;
  for (const cell of toCells(s)) {
    if (cell.width > 0 && used + cell.width > width) {
      const style = trailingSgr(cur);
      lines.push(style !== "" ? cur + RESET : cur);
      cur = style;
      used = 0;
    }
    cur += cell.text;
    used += cell.width;
  }
  lines.push(trailingSgr(cur) !== "" ? cur + RESET : cur);
  return lines;
}
