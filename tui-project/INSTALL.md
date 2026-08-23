# 安装使用指导 / Installation & Usage Guide

中文版为完整指南，英文版在后（同等内容、更紧凑）。The full guide is in Chinese first;
a complete English version follows.

---

# 一、中文完整指南

从零到用上 `penguin tui`，覆盖 Windows / macOS / Linux、三种安装路径、模型配置、
Web 后台服务、环境变量、故障排查、升级回滚与卸载。所有外部配置均附官方直达链接。

## 1. 环境准备

### 1.1 操作系统与终端

| 项 | 要求 | 说明 |
| --- | --- | --- |
| 操作系统 | Windows 10/11、macOS、Linux | Windows 推荐 **Windows Terminal**（滚轮/选择/粘贴体验最佳） |
| 终端（Windows） | [Windows Terminal](https://aka.ms/terminal)（[商店直达](https://apps.microsoft.com/detail/9n0dx20hk701)） | 自带 PowerShell 亦可；**必须是真终端（TTY）**，管道/重定向会被拒绝并提示 |
| 终端（macOS/Linux） | iTerm2、Terminal.app、GNOME Terminal、kitty 等 | 均支持本 TUI 使用的标准控制序列 |

一键安装 Windows Terminal（任选其一）：

```powershell
winget install --id Microsoft.WindowsTerminal -e
```

或 [Microsoft Store 页面](https://apps.microsoft.com/detail/9n0dx20hk701) 点"获取"。

### 1.2 Node.js ≥ 24（必需）

官方下载页：<https://nodejs.org/en/download>（选择 24.x LTS，对应系统安装包）。

版本管理器（推荐，可多版本共存）：

| 工具 | 平台 | 官网 | 一键安装 |
| --- | --- | --- | --- |
| nvm-windows | Windows | <https://github.com/coreybutler/nvm-windows> | `winget install -e --id CoreyButler.NVMforWindows` 然后 `nvm install 24 && nvm use 24` |
| mise | 全平台 | <https://mise.jdx.io> | Windows：`winget install -e --id jdx.mise`；mac/Linux：`curl https://mise.run \| sh`；然后 `mise use -g node@24` |
| fnm | 全平台 | <https://github.com/Schniz/fnm> | `winget install -e --id Schniz.fnm`（mac：`brew install fnm`）然后 `fnm install 24` |
| nvm | macOS/Linux | <https://github.com/nvm-sh/nvm> | 见官网 install 一行脚本；然后 `nvm install 24` |

验证：`node --version` 应 ≥ `v24.0.0`。

### 1.3 pnpm（必需，经 corepack，无需单独安装）

本仓库锁定 `pnpm@11.18.0`（见根 `package.json` 的 `packageManager` 字段）。Node
自带的 [corepack](https://nodejs.org/api/corepack.html) 会自动提供：

```sh
corepack enable
corepack prepare pnpm@11.18.0 --activate
pnpm --version        # 应输出 11.18.0
```

> 直达：corepack <https://nodejs.org/api/corepack.html> · pnpm <https://pnpm.io/>

### 1.4 Git（获取源码用）

官方下载页：<https://git-scm.com/downloads>。

```powershell
winget install --id Git.Git -e
```

## 2. 获取代码

```sh
git clone https://github.com/swsgbl/penguin-tui.git
cd penguin-tui
```

若本仓库不可达，可用上游 + 补丁（与上游官方源等价）：

```sh
git clone https://github.com/Prism-Shadow/penguin-harness.git
cd penguin-harness
git apply penguin-tui-feature.patch   # 补丁在本仓库 tui-project/ 目录
```

## 3. 三种安装路径

### 路径 A：源码直接运行（不动系统，最安全）

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @prismshadow/penguin-cli build
node packages/cli/dist/penguin.js tui
```

建议加个别名（PowerShell `$PROFILE` / bash `~/.bashrc`）：

```powershell
function penguin-tui { node G:\path\to\penguin-tui\packages\cli\dist\penguin.js tui @args }
```

### 路径 B：官方安装器 + 覆盖 CLI（全局 `penguin` 命令可用，推荐）

1. 先用[官方安装器](https://penguin.ooo/download/)装好 `penguin`
   （文档：<https://penguin.ooo/docs/>）。安装目录通常为 `~/.penguin`。
2. 备份官方 CLI 并替换为本仓库构建：

   ```powershell
   # 备份（一次性）
   Copy-Item -Recurse $env:USERPROFILE\.penguin\lib\dist $env:USERPROFILE\.penguin\lib\dist.official-backup
   # 覆盖
   Copy-Item G:\path\to\penguin-tui\packages\cli\dist\* $env:USERPROFILE\.penguin\lib\dist\
   # 验证
   penguin --version ; penguin tui
   ```

3. 回滚官方版：把备份目录内容拷回 `dist` 即可。
   注意：`penguin update` 升级会覆盖此定制（除非官方合并了本方案）。

### 路径 C：贡献者环境（跑测试 / e2e）

在路径 A 基础上：

- 测试链（详见 [TESTING.md](TESTING.md)）：

  ```sh
  corepack pnpm -r typecheck && corepack pnpm -r test && corepack pnpm -r build
  corepack pnpm format:check
  ```

- PTY 端到端（可选，仅 Windows 验证用）需要 Python 3.11+（<https://www.python.org/downloads/>）
  与 pywinpty（<https://github.com/spyder-ide/pywinpty>）：

  ```sh
  python -m pip install pywinpty
  python tui-e2e-full.py <penguin 入口>
  ```

## 4. 模型与环境配置

### 4.1 数据根与环境变量

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `PENGUIN_HOME` | `~/.penguin/data` | 数据根：Trace、项目配置、Agent 状态、技能 |
| `PENGUIN_LANG` | 系统跟随 | `en` / `zh`；TUI 内 `/lang` 可即时切换并持久化 |
| `PORT` | `7364` | Web 服务端口 |

### 4.2 配置模型（对话必须有可用模型）

命令族见 `penguin config model --help`；示例（密钥来自各官方控制台）：

| 提供商 | 控制台/密钥页 | 示例 |
| --- | --- | --- |
| DeepSeek | <https://platform.deepseek.com> | `penguin config model add --model-id deepseek-v4-flash --provider deepseek --api-key sk-xxx --set-default` |
| 智谱 GLM | <https://open.bigmodel.cn> | `penguin config model add --model-id glm-5.2 --provider zhipu --api-key <key>` |
| OpenRouter（聚合网关） | <https://openrouter.ai> | `penguin config model add --model-id anthropic/claude-opus-5 --provider openrouter --api-key sk-or-xxx --base-url https://openrouter.ai/api/v1` |
| Anthropic | <https://console.anthropic.com> | 经 OpenRouter 或自备网关接入 |
| Moonshot | <https://platform.moonshot.cn> | `penguin config model add --model-id kimi-k3 --provider moonshot --api-key <key>` |

常用管理命令：`penguin config model list`（`*` 为默认）·
`penguin config model default --model-id <id> --provider <组>` ·
`penguin config model remove --model-id <id> --provider <组>`。

TUI 内等价操作：`/model` 打开选择器 → ↑/↓ 选、Enter 切，切换**自动写入项目默认**，
重开生效；`/model deepseek-v4-flash`（唯一 id）或 `/model deepseek/v4`（provider/id）
直接切换。

### 4.3 界面语言

```sh
penguin config lang zh     # 官方方式：写启动文件并重启 shell
```

TUI 内 `/lang` 更直接：裸命令在中英文间切换；`/lang en` 指定。切换会持久化——
Windows 写用户环境变量（`setx PENGUIN_LANG`，[官方文档](https://learn.microsoft.com/windows-server/administration/windows-commands/setx)），
**已开着的终端不生效，新开终端生效**；mac/Linux 写 shell 启动文件标记块。

### 4.4 Web 后台服务（可选，与 TUI 同一数据根）

```sh
penguin web        # 前台启动并打开 http://127.0.0.1:7364
```

Windows 开机自启（任务计划程序，[官方文档](https://learn.microsoft.com/windows/win32/taskschd/task-scheduler-start-page)）：

```powershell
$action  = New-ScheduledTaskAction -Execute "$env:USERPROFILE\.penguin\bin\penguin.cmd" -Argument "server"
$trigger = New-ScheduledTaskTrigger -AtLogOn
Register-ScheduledTask -TaskName 'PenguinHarnessWeb' -Action $action -Trigger $trigger
```

首次启动的管理员初始密码打印在控制台/日志（`~/.penguin/data/web-server.log`）。
TUI 与 Web 会话完全互通（同一 core、同一数据根、同一 Trace 树）。

## 5. 使用参考

启动：`penguin tui`。常用选项与 `penguin chat` 一致：`--model-id` + `--provider`、
`--workspace`、`--resume [id]`、`--approve`、`--thinking`、`--verbose`。

| 按键 | 行为 |
| --- | --- |
| Enter | 发送（菜单开着：完整命令名直接执行，残缺名先补全） |
| Shift+Enter / Ctrl+J | 换行 |
| ↑ / ↓（含鼠标滚轮） | 滚动对话区；多行输入时移动光标；菜单/选择器开着时选择 |
| Ctrl-P / Ctrl-N | 浏览历史输入 |
| PageUp / PageDown | 整页滚动 |
| Ctrl-A/E、Ctrl-W/U/K | 行首/行尾、删词/删至行首/行尾 |
| Ctrl-C | 清空输入 → 中断运行 → 退出确认（y 确认） |
| 鼠标 | 原生选择/复制/粘贴（本 TUI 从不捕获鼠标） |

| 命令 | 行为 |
| --- | --- |
| `/` | 命令菜单（过滤 · ↑/↓ · Tab · Esc） |
| `/model` `/agent` `/skills` `/thinking` | 交互选择器（输入过滤、Enter 确认、Esc 取消） |
| `/model <序号\|provider/id\|id>` | 直接切换并写入项目默认 |
| `/lang [en\|zh]` | 切换界面语言并持久化 |
| `/goal` `/compact` `/clear` `/verbose` | 与 `penguin chat` 完全一致 |
| `/help` `/exit` | 参考 / 退出 |

运行中可继续打字，Enter 即把文本作为**插话引导**发给当前任务。

## 6. 故障排查

| 症状 | 原因与处理 |
| --- | --- |
| `needs an interactive terminal (TTY)` | 在管道/IDE 内嵌终端里运行；换真终端，或用 `penguin chat` / `penguin run` |
| 界面错位/花屏 | 终端不支持备用屏；换 Windows Terminal / iTerm2 等 |
| 滚轮不动 | 终端需支持 alternate scroll（`?1007`）；主流终端均支持，老 conhost 不一定 |
| 选择/复制要按 Shift | 本 TUI 不开鼠标捕获，一般无此问题；若有，说明终端自身开启了"应用鼠标模式" |
| `/lang` 后旧终端没变 | 环境变量对新进程生效；**新开**终端即生效 |
| Esc 略有延迟（~60ms） | 用于区分转义序列的正常判定窗口 |
| 切到某模型报凭据错误 | 该分组未配密钥：`penguin config model add ... --api-key` 后重试；当前会话不受影响 |
| 构建时 `EPERM` 写源文件 | 索引/杀软瞬时锁文件：重试，或用"写临时文件后替换"绕过 |
| `pnpm` 命令不可用 | `corepack enable`；见 §1.3 |
| GitHub 推送 `Connection reset` | 网络对 git 传输域不稳；API 域通常可用（本仓库即经 Git Data API 发布） |
| 桌面版与后台 `penguin server` 同时在跑 | 同一数据根同时只允许一个服务（锁机制）：后启动者会提示已在运行并退出。用桌面版时不必开后台服务；需要 7364 常驻时先退出桌面应用再 `Start-ScheduledTask PenguinHarnessWeb` |

## 7. 升级 · 回滚 · 卸载

- **升级本仓库**：`git pull` → 重跑构建 → 路径 B 重拷 `dist`。
- **跟踪上游新版本**：`node tui-project/check-upstream.mjs`（`--json` 供脚本用）对比本地基线与上游最新 tag，落后时打印完整 rebase 流程；退出码 0=最新 / 1=落后或不可达，可挂计划任务定期提醒。
- **`penguin update` 之后**：官方更新会覆盖定制 CLI，重跑路径 B 第 2 步即可恢复。
- **回滚官方版**：用 §3-B 的备份目录还原 `~/.penguin/lib/dist`。
- **卸载**：官方卸载流程 + 删除本仓库目录；数据根 `~/.penguin` 是否保留由你决定
  （内含全部会话 Trace）。环境变量清理：`reg delete HKCU\Environment /v PENGUIN_LANG /f`
  （Windows）或删除启动文件中的 PenguinHarness 标记块。

---

# 二、English Guide

## 1. Prerequisites

- A real terminal (TTY): on Windows, [Windows Terminal](https://aka.ms/terminal)
  ([Store](https://apps.microsoft.com/detail/9n0dx20hk701)) — `winget install --id Microsoft.WindowsTerminal -e`.
  Piped/redirected I/O is refused with a pointer to `penguin chat` / `penguin run`.
- Node.js ≥ 24 — <https://nodejs.org/en/download>; version managers:
  [nvm-windows](https://github.com/coreybutler/nvm-windows) ·
  [mise](https://mise.jdx.io) · [fnm](https://github.com/Schniz/fnm) ·
  [nvm](https://github.com/nvm-sh/nvm).
- pnpm via Node's bundled [corepack](https://nodejs.org/api/corepack.html)
  ([pnpm](https://pnpm.io)): `corepack enable && corepack prepare pnpm@11.18.0 --activate`.
- Git — <https://git-scm.com/downloads> (`winget install --id Git.Git -e`).

## 2. Get the code

```sh
git clone https://github.com/swsgbl/penguin-tui.git && cd penguin-tui
```

Upstream + patch (equivalent): clone
[Prism-Shadow/penguin-harness](https://github.com/Prism-Shadow/penguin-harness), then
`git apply tui-project/penguin-tui-feature.patch` from this repository.

## 3. Install paths

**A. Run from source (touches nothing):**

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm --filter @prismshadow/penguin-cli build
node packages/cli/dist/penguin.js tui
```

**B. Overlay the official install (global `penguin` command):** install
[penguin](https://penguin.ooo/download/) ([docs](https://penguin.ooo/docs/)) first, then:

```powershell
Copy-Item -Recurse $env:USERPROFILE\.penguin\lib\dist $env:USERPROFILE\.penguin\lib\dist.official-backup
Copy-Item <repo>\packages\cli\dist\* $env:USERPROFILE\.penguin\lib\dist\
penguin tui
```

`penguin update` overwrites the overlay — re-copy to restore. Roll back from the backup.

**C. Contributor environment:** see [TESTING.md](TESTING.md) (Python +
[pywinpty](https://github.com/spyder-ide/pywinpty) for the PTY e2e suites).

## 4. Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `PENGUIN_HOME` | `~/.penguin/data` | data root (traces, project config, skills) |
| `PENGUIN_LANG` | system | `en`/`zh`; `/lang` in the TUI switches live and persists |
| `PORT` | `7364` | Web server port |

Models (keys from each provider's console —
[DeepSeek](https://platform.deepseek.com) · [Zhipu](https://open.bigmodel.cn) ·
[OpenRouter](https://openrouter.ai) · [Anthropic](https://console.anthropic.com) ·
[Moonshot](https://platform.moonshot.cn)):

```sh
penguin config model add --model-id deepseek-v4-flash --provider deepseek --api-key sk-xxx --set-default
penguin config model list
```

In the TUI, `/model` opens a picker; a switch is persisted as the Project's default and
survives restarts. Language: `penguin config lang zh`, or `/lang` inside the TUI
(persisted via [setx](https://learn.microsoft.com/windows-server/administration/windows-commands/setx)
on Windows — new terminals only — or the shell startup file elsewhere).

Optional Web twin (same data root, sessions interoperate with the TUI):

```sh
penguin web    # http://127.0.0.1:7364 ; first-boot admin password prints to the log
```

Windows autostart via
[Task Scheduler](https://learn.microsoft.com/windows/win32/taskschd/task-scheduler-start-page):

```powershell
Register-ScheduledTask -TaskName 'PenguinHarnessWeb' `
  -Action (New-ScheduledTaskAction -Execute "$env:USERPROFILE\.penguin\bin\penguin.cmd" -Argument "server") `
  -Trigger (New-ScheduledTaskTrigger -AtLogOn)
```

## 5. Usage

`penguin tui` — same options as `penguin chat` (`--model-id`+`--provider`,
`--workspace`, `--resume`, `--approve`, `--thinking`, `--verbose`). Keys and commands:
run `/help` in the TUI. Highlights: Enter sends; Shift+Enter/Ctrl+J newline; ↑/↓ and
the wheel scroll; Ctrl-P/N history; pickers on bare `/model` `/agent` `/skills`
`/thinking`; typing during a run steers the Task; native selection/copy/paste always.

## 6. Troubleshooting

See the Chinese table in §6 of the Chinese guide above (TTY refusal, wheel support,
`/lang` new-terminal note, credential errors, EPERM file locks, corepack, network). For
anything else, [open an issue](https://github.com/swsgbl/penguin-tui/issues).

## 7. Upgrade / rollback / uninstall

`git pull` + rebuild + re-copy for path B; restore `dist.official-backup` to roll back;
official uninstall for removal (`reg delete HKCU\Environment /v PENGUIN_LANG /f` on
Windows cleans the language variable).
