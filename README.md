<p align="center"><b>penguin tui</b></p>

<p align="center">A Claude&nbsp;Code-style full-screen terminal UI for <a href="https://github.com/Prism-Shadow/penguin-harness">PenguinHarness</a> — zero new dependencies, bilingual (en/zh), one process.</p>

<p align="center">
  <img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0" />
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2024-brightgreen" alt="Node >= 24" />
  <img src="https://img.shields.io/badge/deps%20added-0-success" alt="Zero new dependencies" />
</p>

**[中文介绍](#中文介绍)**

## What this is

`penguin tui` is a full-screen terminal interface for chatting with a PenguinHarness
Agent — the terminal twin of the Web app at `http://127.0.0.1:7364`. Both front ends
call the **same core SDK** (`agent.createSession` / `runTask`), share the **same data
root** (`~/.penguin`), and read/write the **same on-disk Trace store**, so sessions,
models, agents, skills and credentials are fully interchangeable between them.

Built on `penguin chat`'s conversation semantics (same slash commands, same approval
modes, same Ctrl-C state machine), it replaces the line-by-line REPL with a persistent
layout: welcome banner and scrollable transcript, status line (spinner + elapsed time
while a task runs), a Claude Code-style slash-command popup, interactive pickers, and a
rounded input box — all in raw ANSI with **zero new npm dependencies**.

## Features

| Area | What you get |
| --- | --- |
| Layout | scrollable transcript, animated status spinner, dim footer (model · workspace · keys) |
| `/` menu | popup with per-command descriptions (localized), filters as you type, ↑/↓ / Tab / Enter / Esc |
| Pickers | bare `/model`, `/agent`, `/skills`, `/thinking` open an interactive picker (filter, ↑/↓, Enter, Esc) |
| `/model` | switch by picker, list number, `provider/id`, or unique id — **persisted as the Project's default**, survives restarts |
| `/agent` | hand the conversation to another Agent (`[handoff_from]` origin block, Web-compatible) |
| `/skills` | toggle installed Skills per message (`[use_skills]` block, Web-compatible) |
| `/lang` | live en/zh switch of the whole UI; **persisted** (user environment on Windows, shell startup file elsewhere) |
| Input | Enter sends · Shift+Enter / Ctrl+J newline · Ctrl-A/E/W/U/K readline editing · bracketed paste · typing during a run steers the Task |
| Scrolling | mouse wheel (native alternate scroll) and ↑/↓ scroll the transcript; PageUp/PageDown page; Ctrl-P/N browse input history |
| Native clipboard | mouse tracking is never enabled — selection, copy and paste work exactly as in a normal terminal |
| i18n | every string, menu row and picker hint is bilingual; `PENGUIN_LANG` respected |

## Try it

```sh
git clone https://github.com/swsgbl/penguin-tui && cd penguin-tui
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @prismshadow/penguin-cli build
node packages/cli/dist/penguin.js tui
```

Keys and commands: run `/help` inside the TUI, or read
[the CLI docs](packages/docs/content/cli.en.md). Design and process documents live in
[`tui-project/`](tui-project/): [install & usage guide](tui-project/INSTALL.md) ·
[architecture](tui-project/ARCHITECTURE.md) ·
[roadmap & requirements](tui-project/ROADMAP.md) ·
[testing](tui-project/TESTING.md) · [dev log](tui-project/DEVLOG.md) ·
[releases](tui-project/RELEASES.md) · [NOTICE](NOTICE.md).

## Relationship to upstream

This repository is an Apache-2.0 derivative of
[Prism-Shadow/penguin-harness](https://github.com/Prism-Shadow/penguin-harness)
(v0.2.3 upstream baseline). The upstream project README is preserved as
[`README-upstream.md`](README-upstream.md). All TUI work lives under
`packages/cli/src/tui/` plus touches to `packages/cli/src/i18n.ts`, command
registration, and the bilingual docs/changelog; the same changes are offered upstream
as a patch (see [`tui-project/UPSTREAM.md`](tui-project/UPSTREAM.md)).

---

## 中文介绍

`penguin tui` 是 [PenguinHarness](https://github.com/Prism-Shadow/penguin-harness)
的全屏终端界面，风格借鉴 Claude Code：常驻布局（可滚动对话区 + 运行中旋转状态行 +
圆角输入框）、斜杠命令菜单、模型/Agent/技能交互选择器、中英文即时切换，**零新增依赖**。

它与 7364 端口的 Web 界面是同一入口的两个前端：同一 core SDK、同一数据根
（`~/.penguin`）、同一份磁盘 Trace——会话、模型、Agent、技能、凭据完全互通。
`/model` 切换写入项目默认模型、`/lang` 写入系统环境变量，**重开终端依然生效**；
全程不捕获鼠标，选择、复制、粘贴与普通终端完全一致。

本仓库是上游 v0.2.3 基线的 Apache-2.0 衍生版（上游 README 保留为
[`README-upstream.md`](README-upstream.md)）；全部 TUI 改动同时以补丁形式
[提交给官方](tui-project/UPSTREAM.md)。安装使用指导见
[`tui-project/INSTALL.md`](tui-project/INSTALL.md)；技术方案、需求管理、开发日志、测试与版
本文档见 [`tui-project/`](tui-project/)。
