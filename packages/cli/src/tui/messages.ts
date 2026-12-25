/**
 * `penguin tui`'s message group — every TUI-owned string (banner, placeholder, spinner,
 * pickers, /lang persistence, /help), plus the override-vs-default thinking display: the
 * chat surface merged the two into one `thinkingCurrent`; the TUI keeps the distinction
 * because a per-turn override and the Session default are visibly different there.
 *
 * The group lives here, not in the server's Messages table: at runtime the Messages
 * object comes from the external @prismshadow/penguin-server package, which has no TUI
 * group — runTui merges this one in (the same pattern as a shipped plugin's CLI module
 * bringing its own groups). Language comes from PENGUIN_LANG (en/zh).
 */
import type { Language, Messages } from "@prismshadow/penguin-server/cli";

export interface TuiText {
  tui: {
    desc: string;
    /** Refusal when stdin/stdout is not a TTY (the TUI needs a real terminal). */
    requiresTty(): string;
    /** Welcome banner printed into the transcript at startup (accent/dim styling is added by the TUI). */
    banner(version: string, agentId: string, model: string, workspace: string): string[];
    /** Dim placeholder inside an empty input box. */
    placeholder(): string;
    /** Status line while a task runs (follows the spinner frame; elapsed like "12s"). */
    spinnerRunning(elapsed: string): string;
    /** Status line while the model is reasoning (thinking is hidden from the transcript). */
    spinnerThinking(elapsed: string): string;
    /** Status line: scrolled up this many wrapped lines from the latest output. */
    statusScrolled(lines: number): string;
    /** Footer right side: the compact key reference. */
    keyHints(): string;
    /** Confirmation after `/lang` switches the interface language in-session. */
    langSwitched(lang: string): string;
    /** `/lang` persistence succeeded: the shell startup file was written. */
    langPersisted(rcPath: string): string;
    /** `/lang` persistence failed: the switch is session-only. */
    langPersistFailed(): string;
    /** Descriptor of where /lang persisted on Windows (the setx user environment). */
    langPersistWhereEnv(): string;
    /** `/model` with no argument: usage line. */
    modelUsage(): string;
    /** Header above the `/model` list, naming the current session's model. */
    modelListHeader(current: string): string;
    /** Marker appended to the row of the current session's model in the `/model` list. */
    modelCurrent(): string;
    /** Marker for the Project's default model in the `/model` picker rows. */
    modelDefault(): string;
    /** Placeholder shown while an interactive picker (/model, /agent, /skills, /thinking) is open. */
    pickerHint(): string;
    /** `/model <n|id>`: switched — a new Session was started with this model. */
    modelSwitched(ref: string): string;
    /** `/model`: the switch was also persisted as the Project's default model. */
    modelSavedDefault(): string;
    /** `/model`: persisting the new default model failed (message follows). */
    modelDefaultSaveFailed(message: string): string;
    /** `/model <n|id>`: the picked model is already this session's model. */
    modelSame(ref: string): string;
    /** `/model <n|id>`: no configured model matches the argument. */
    modelNotFound(input: string): string;
    /** `/model <id>`: the argument matches more than one configured model. */
    modelAmbiguous(input: string): string;
    /** `/agent` with no argument: usage line. */
    agentUsage(): string;
    /** Header above the `/agent` list, naming the current Agent. */
    agentListHeader(current: string): string;
    /** `/agent <id>`: the picked Agent is already the current one. */
    agentSame(id: string): string;
    /** `/agent <id>`: no Agent with that id exists in the Project. */
    agentNotFound(input: string): string;
    /** `/agent <id>`: the conversation was handed to this Agent (new Session). */
    agentHanded(id: string): string;
    /** `/skills` with no argument: usage line. */
    skillsUsage(): string;
    /** Header above the `/skills` list. */
    skillsListHeader(): string;
    /** `/skills` when the Agent has no Skills installed. */
    skillsNone(): string;
    /** `/skills <name>`: this Skill is now selected (attached to every message). */
    skillsSelected(name: string): string;
    /** `/skills <name>`: this Skill was deselected. */
    skillsDeselected(name: string): string;
    /** `/skills off`: the selection was cleared. */
    skillsCleared(): string;
    /** `/skills <name>`: no installed Skill with that name. */
    skillNotFound(name: string): string;
    /** `/help` output: the full command and key reference, one entry per line. */
    helpLines(): string[];
    /** Candidates for the "/" autocomplete popup (name, argument synopsis, one-line description). */
    slashCommands(): { name: string; argHint: string; description: string }[];
    /**
     * `/thinking` with no argument and no override in effect: the level the next turn will run
     * at is the Session's own default (pinned by `--thinking` at creation, else the config chain).
     */
    thinkingCurrentDefault(level: string): string;
    /**
     * `/thinking` with no argument while a per-turn override is in effect: the level the next
     * turn will run at, plus the Session default it overrides — the two are a real distinction
     * (only the Session default reaches spawned subagent sessions).
     */
    thinkingCurrentOverride(level: string, sessionDefault: string): string;
  };
}

export const tuiEn: TuiText = {
  tui: {
  desc: "Open the full-screen terminal UI (scrollable transcript, multiline input, /lang switches the language live)",
  requiresTty: () =>
    "penguin tui needs an interactive terminal (TTY). Use `penguin chat` or `penguin run` for piped input/output.",
  banner: (version, agentId, model, workspace) => [
    `✻ Welcome to PenguinHarness tui v${version}`,
    `  Agent: ${agentId} · Model: ${model}`,
    `  Workspace: ${workspace}`,
    `  /help for commands · /lang zh 切换中文 · /exit to quit`,
  ],
  placeholder: () => "Type a message… (/help for commands)",
  spinnerRunning: (elapsed) => `Working… ${elapsed} (type to steer · Ctrl-C interrupts)`,
  spinnerThinking: (elapsed) => `Thinking… ${elapsed}`,
  statusScrolled: (lines) =>
    `Scrolled ${lines} line${lines === 1 ? "" : "s"} back — PgDn returns to the latest`,
  keyHints: () => "Enter send · Shift+Enter newline · ↑↓/wheel scroll · Ctrl-P/N history · /help",
  langSwitched: (lang) => `[lang] interface language: ${lang}`,
  langPersisted: (rcPath) => `[lang] saved to ${rcPath} — new terminals will use it`,
  langPersistFailed: () => "[lang] could not write the shell startup file — this session only",
  langPersistWhereEnv: () => "user environment variable PENGUIN_LANG (setx)",
  modelUsage: () =>
    "/model [<n|id>] — list configured models; switch by list number or model id (switching starts a new session; this one stays resumable)",
  modelListHeader: (current) => `Configured models (this session: ${current}):`,
  modelCurrent: () => "(current)",
  modelDefault: () => "default",
  pickerHint: () => "Type to filter · ↑/↓ select · Enter confirm · Esc cancel",
  modelSwitched: (ref) =>
    `[model] switched to ${ref} — new session (the previous one stays resumable)`,
  modelSavedDefault: () => "[model] saved as the Project's default — new sessions start on it",
  modelDefaultSaveFailed: (message) => `[model] could not save the default: ${message}`,
  modelSame: (ref) => `[model] ${ref} is already this session's model`,
  modelNotFound: (input) => `[model] no configured model matches "${input}" — /model lists them`,
  modelAmbiguous: (input) =>
    `[model] "${input}" matches more than one model — pick a list number instead`,
  agentUsage: () =>
    "/agent [<id>] — list the Project's Agents / hand the conversation to one (starts a new session; this one stays resumable)",
  agentListHeader: (current) => `Agents (current: ${current}):`,
  agentSame: (id) => `[agent] ${id} is already the current Agent`,
  agentNotFound: (input) => `[agent] no Agent "${input}" in this Project — /agent lists them`,
  agentHanded: (id) =>
    `[agent] conversation handed to ${id} — new session (the previous one stays resumable); your next message opens it with the origin noted`,
  skillsUsage: () =>
    "/skills [<name>… | off] — list installed Skills / toggle selection; selected Skills attach to every message until deselected",
  skillsListHeader: () => "Installed skills (selected ones attach to your messages):",
  skillsNone: () => "[skills] no Skills installed on this Agent",
  skillsSelected: (name) => `[skills] ${name} selected — attaches to your messages`,
  skillsDeselected: (name) => `[skills] ${name} deselected`,
  skillsCleared: () => "[skills] selection cleared",
  skillNotFound: (name) => `[skills] no installed Skill "${name}" — /skills lists them`,
  helpLines: () => [
    "Commands:",
    "  /goal[:<budget>] <objective>  run a goal to completion (optional token budget)",
    "  /compact                      compact the context now",
    "  /clear                        start a fresh session (the old one stays resumable)",
    "  /thinking [<level>]           show or set the thinking level (low|medium|high|xhigh|max)",
    "  /model [<n|id>]               list configured models / switch (new session)",
    "  /agent [<id>]                 list Agents / hand the conversation over (new session)",
    "  /skills [<name>…|off]         list / toggle Skills attached to your messages",
    "  /verbose                      toggle full tool output",
    "  /lang [<en|zh>]               toggle / set the interface language (this session)",
    "  /help                         this reference",
    "  /exit, /quit                  exit",
    "Keys:",
    "  Enter                         send · Shift+Enter / Ctrl+J insert a newline",
    "  /                             open the command menu (↑/↓ select · Tab accept · Esc close)",
    "  Bare /model /agent /skills /thinking open a picker — same keys; Enter picks",
    "  Up / Down                     scroll the transcript (the mouse wheel arrives as these keys);",
    "  Ctrl-P / Ctrl-N               browse input history",
    "  PageUp / PageDown             scroll the transcript by a page",
    "  Mouse wheel                   same as Up/Down (terminal alternate scroll)",
    "  Mouse selection               native — drag to select, copy and paste work as usual",
    "  Ctrl-A / Ctrl-E               jump to line start / end",
    "  Ctrl-W / Ctrl-U / Ctrl-K      kill word / to line start / to line end",
    "  Paste (Ctrl+V / Shift+Ins)    paste clipboard text as-is",
    "  Ctrl-C                        clear input · interrupt a run · deny an approval · exit",
  ],
  slashCommands: () => [
    {
      name: "/goal",
      argHint: "[:<budget>] <objective>",
      description: "run a goal to completion",
    },
    { name: "/compact", argHint: "", description: "compact the context now" },
    {
      name: "/clear",
      argHint: "",
      description: "start a fresh session (old one stays resumable)",
    },
    { name: "/thinking", argHint: "[<level>]", description: "show or set the thinking level" },
    { name: "/model", argHint: "[<n|id>]", description: "list configured models / switch model" },
    {
      name: "/agent",
      argHint: "[<id>]",
      description: "list Agents / hand the conversation to one",
    },
    {
      name: "/skills",
      argHint: "[<name>…|off]",
      description: "list / toggle Skills attached to your messages",
    },
    { name: "/verbose", argHint: "", description: "toggle full tool output" },
    { name: "/lang", argHint: "[<en|zh>]", description: "toggle / set the interface language" },
    { name: "/help", argHint: "", description: "command and key reference" },
    { name: "/exit", argHint: "", description: "exit the TUI" },
    { name: "/quit", argHint: "", description: "exit the TUI" },
  ],
thinkingCurrentDefault: (level) =>
  `[thinking] level: ${level} (this Session's default) — change with /thinking <low|medium|high|xhigh|max>`,
thinkingCurrentOverride: (level, sessionDefault) =>
  `[thinking] level: ${level} (override for this chat's turns; this Session's default is ${sessionDefault}) — change with /thinking <low|medium|high|xhigh|max>`,
  },
};

export const tuiZh: TuiText = {
  tui: {
  desc: "打开全屏终端界面（可滚动对话区、多行输入框、/lang 即时切换界面语言）",
  requiresTty: () =>
    "penguin tui 需要交互式终端（TTY）。管道输入/输出等非交互场景请使用 `penguin chat` 或 `penguin run`。",
  banner: (version, agentId, model, workspace) => [
    `✻ 欢迎使用 PenguinHarness tui v${version}`,
    `  Agent：${agentId} · 模型：${model}`,
    `  Workspace：${workspace}`,
    `  /help 查看命令 · /lang en switch to English · /exit 退出`,
  ],
  placeholder: () => "输入消息……（/help 查看命令）",
  spinnerRunning: (elapsed) => `正在工作…… ${elapsed}（输入可插话引导 · Ctrl-C 中断）`,
  spinnerThinking: (elapsed) => `正在思考…… ${elapsed}`,
  statusScrolled: (lines) => `已向上滚动 ${lines} 行——PgDn 回到最新`,
  keyHints: () => "Enter 发送 · Shift+Enter 换行 · ↑↓/滚轮 滚动 · Ctrl-P/N 历史 · /help 帮助",
  langSwitched: (lang) => `[语言] 界面语言已切换为 ${lang}`,
  langPersisted: (rcPath) => `[语言] 已写入 ${rcPath}——新开终端将沿用此语言`,
  langPersistFailed: () => "[语言] 无法写入 shell 启动文件——仅本次会话生效",
  langPersistWhereEnv: () => "用户环境变量 PENGUIN_LANG（setx）",
  modelUsage: () =>
    "/model [<序号|模型id>]——列出已配置模型；按序号或 id 切换（切换会开启新会话，原会话仍可恢复）",
  modelListHeader: (current) => `已配置的模型（当前会话：${current}）：`,
  modelCurrent: () => "(当前)",
  modelDefault: () => "(默认)",
  pickerHint: () => "输入过滤 · ↑/↓ 选择 · Enter 确认 · Esc 取消",
  modelSwitched: (ref) => `[模型] 已切换为 ${ref}——新会话（原会话仍可恢复）`,
  modelSavedDefault: () => "[模型] 已保存为项目默认——新会话将默认使用",
  modelDefaultSaveFailed: (message) => `[模型] 无法保存默认设置：${message}`,
  modelSame: (ref) => `[模型] ${ref} 已是当前会话的模型`,
  modelNotFound: (input) => `[模型] 没有匹配 "${input}" 的已配置模型——/model 查看列表`,
  modelAmbiguous: (input) => `[模型] "${input}" 匹配到多个模型——请改用列表序号选择`,
  agentUsage: () =>
    "/agent [<id>]——列出项目的 Agent / 把对话移交给某个 Agent（开启新会话；原会话仍可恢复）",
  agentListHeader: (current) => `Agent 列表（当前：${current}）：`,
  agentSame: (id) => `[Agent] ${id} 已是当前 Agent`,
  agentNotFound: (input) => `[Agent] 项目中没有 "${input}"——/agent 查看列表`,
  agentHanded: (id) =>
    `[Agent] 对话已移交给 ${id}——新会话（原会话仍可恢复）；你的下一条消息会带着来源信息在新会话中发出`,
  skillsUsage: () =>
    "/skills [<名称>… | off]——列出已安装技能 / 切换选择；选中的技能会附加到之后的每条消息，直到取消",
  skillsListHeader: () => "已安装技能（选中的会附加到你的消息）：",
  skillsNone: () => "[技能] 当前 Agent 没有已安装技能",
  skillsSelected: (name) => `[技能] 已选择 ${name}——将附加到你的消息`,
  skillsDeselected: (name) => `[技能] 已取消 ${name}`,
  skillsCleared: () => "[技能] 已清空选择",
  skillNotFound: (name) => `[技能] 没有已安装的 "${name}"——/skills 查看列表`,
  helpLines: () => [
    "命令：",
    "  /goal[:<预算>] <目标>   以目标模式运行至完成（可选 token 预算）",
    "  /compact                立即压缩上下文",
    "  /clear                  开启全新会话（原会话保留、可恢复）",
    "  /thinking [<等级>]      查看或设置思考等级（low|medium|high|xhigh|max）",
    "  /model [<序号|id>]      列出已配置模型 / 切换模型（开启新会话）",
    "  /agent [<id>]          列出 Agent / 移交对话（开启新会话）",
    "  /skills [<名称>…|off]  查看 / 选择附加到消息的技能",
    "  /verbose                切换完整工具输出",
    "  /lang [<en|zh>]           切换/设置界面语言（本次会话）",
    "  /help                   本帮助",
    "  /exit、/quit            退出",
    "按键：",
    "  Enter                   发送 · Shift+Enter / Ctrl+J 换行",
    "  /                       打开命令菜单（↑/↓ 选择 · Tab 补全 · Esc 关闭）",
    "  裸 /model /agent /skills /thinking 打开选择器——同样按键，Enter 确认",
    "  ↑ / ↓                   滚动对话区（鼠标滚轮即这两个键）；多行输入时移动光标",
    "  Ctrl-P / Ctrl-N         浏览历史输入",
    "  PageUp / PageDown       整页滚动对话区",
    "  鼠标滚轮                等同 ↑/↓（终端 alternate scroll 翻译）",
    "  鼠标选择                原生——拖选、复制、粘贴均按终端默认方式工作",
    "  Ctrl-A / Ctrl-E         跳到行首 / 行尾",
    "  Ctrl-W / Ctrl-U / Ctrl-K 删除前一个词 / 删至行首 / 删至行尾",
    "  粘贴（Ctrl+V / Shift+Ins）  原样插入剪贴板文本",
    "  Ctrl-C                  清空输入 · 中断运行 · 拒绝审批 · 退出",
  ],
  slashCommands: () => [
    { name: "/goal", argHint: "[:<预算>] <目标>", description: "以目标模式运行至完成" },
    { name: "/compact", argHint: "", description: "立即压缩上下文" },
    { name: "/clear", argHint: "", description: "开启全新会话（原会话可恢复）" },
    { name: "/thinking", argHint: "[<等级>]", description: "查看或设置思考等级" },
    { name: "/model", argHint: "[<序号|id>]", description: "列出或切换模型" },
    {
      name: "/agent",
      argHint: "[<id>]",
      description: "列出 Agent / 移交对话",
    },
    { name: "/skills", argHint: "[<名称>…|off]", description: "查看 / 选择附加到消息的技能" },
    { name: "/verbose", argHint: "", description: "切换完整工具输出" },
    { name: "/lang", argHint: "[<en|zh>]", description: "切换/设置界面语言" },
    { name: "/help", argHint: "", description: "命令与按键参考" },
    { name: "/exit", argHint: "", description: "退出 TUI" },
    { name: "/quit", argHint: "", description: "退出 TUI" },
  ],
thinkingCurrentDefault: (level) =>
  `[思考] 当前等级：${level}（本 Session 的缺省值）——用 /thinking <low|medium|high|xhigh|max> 修改`,
thinkingCurrentOverride: (level, sessionDefault) =>
  `[思考] 当前等级：${level}（本次对话后续轮次的覆盖值；本 Session 缺省为 ${sessionDefault}）——用 /thinking <low|medium|high|xhigh|max> 修改`,
  },
};

/** The tui group for a language. */
export function tuiMessages(lang: Language): TuiText["tui"] {
  return (lang === "zh" ? tuiZh : tuiEn).tui;
}

/** A Messages object carrying the tui group (runTui's `t` and its rebuilds use this). */
export function withTuiGroup(base: Messages, lang: Language): Messages & TuiText {
  return { ...base, tui: tuiMessages(lang) };
}
