/**
 * `penguin tui` — full-screen terminal UI.
 *
 *   penguin tui [--model-id <id> --provider <group>] [--project-id <id>] [--agent-id <id>]
 *               [--workspace <path>] [--approve <allow-all|deny-all|read-only|always-ask>]
 *               [--thinking <low|medium|high|xhigh|max>] [--verbose] [--resume [sessionId]]
 *               [--server <url>]
 *
 * Same conversation semantics as `penguin chat` (same slash commands, same approval and
 * Ctrl-C behavior) behind a full-screen layout: a scrollable transcript viewport
 * (PageUp/PageDown), a multiline input box (Enter sends, Shift+Enter/Ctrl+J inserts a
 * newline, Up/Down browse history at the buffer edges), a status bar, and live language
 * switching with `/lang <en|zh>`. Requires a TTY; non-interactive use stays with
 * `penguin run` / `penguin chat`.
 */
import type { Command } from "commander";
import { Bind, Component } from "@prismshadow/penguin-core/kernel";
import type { CliCommandCode, CliCommandProgram } from "@prismshadow/penguin-core/cli";
import type { Messages } from "@prismshadow/penguin-server/cli";
import { runTui } from "../tui/app.js";

/** The node the host located for a key, typed with this package's commander. */
const node = (command: CliCommandProgram): Command => command as Command;

export function registerTuiCommand(program: Command, t: Messages): void {
  program
    .option("--model-id <id>", t.common.modelId)
    .option("--provider <group>", t.common.provider)
    .option("--project-id <id>", t.common.projectId)
    .option("--agent-id <id>", t.common.agentId)
    .option("--workspace <path>", t.common.workspace)
    .option("--approve <mode>", t.common.approve)
    .option("--thinking <level>", t.common.thinking)
    .option("--verbose", t.chat.verbose)
    .option("--resume [sessionId]", t.chat.resume)
    .option("--server <url>", t.common.server)
    .action(async (opts) => {
      // Same pairing rule as chat: a model reference is an explicit (provider, model_id)
      // pair; giving neither uses the Project's default model.
      if (
        opts.resume === undefined &&
        Boolean(opts.modelId) !== Boolean(opts.provider)
      ) {
        process.stderr.write(`${t.error(t.modelRefIncomplete())}\n`);
        process.exitCode = 1;
        return;
      }
      await runTui(opts, t);
    });
}

/** `penguin tui`. */
@Component({
  contributes: {
    "CliCommandsModule.commands": [
      {
        id: "cli.tui",
        key: "tui",
        summary: {
          en: "Open the full-screen terminal UI",
          zh: "打开全屏终端界面",
        },
      },
    ],
  },
})
export class TuiCommand {
  @Bind("cli.tui") command!: CliCommandCode<Messages>;
  setup() {
    this.command = {
      register: (command, ctx) => {
        registerTuiCommand(node(command), ctx.messages);
      },
    };
  }
}
