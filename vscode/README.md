# Claude and Codex usage limits bar

See how much of your plan you have used, right in the status bar, without opening `/usage` or `/status`.

Two items appear on the right of the status bar:

- **Claude**: the 5-hour limit and the weekly limit of your Claude plan.
- **Codex**: the 5-hour limit and the weekly limit of your Codex plan.

Hover an item to see when each limit resets. An item turns yellow from 75% and red from 90%. When a reset time passes, that limit shows 0% until a new reading arrives. The texts follow the VS Code display language (English or Italian).

## Where the figures come from

The extension makes no network call and reads no login token. It only reads two local files.

- **Claude** needs the `usage-limits-bar` Claude Code mod, from the same repository. The mod receives the limits from Claude Code with every response and saves them to `~/.claude/usage-limits.json` (or `$CLAUDE_CONFIG_DIR/usage-limits.json`). Without the mod the Claude item stays hidden.
- **Codex** needs nothing else. Codex writes its limits in its own session logs (`~/.codex/sessions`, or `$CODEX_HOME/sessions`), and every 30 seconds the extension takes the most recent reading across the recent sessions, by the time written in each reading. Codex keeps separate limits for each model: the item shows the model of your latest Codex conversation in VS Code or the CLI, so `codex exec` runs and automatic reviews on other models do not take it over; hover it for the other models. That log format is not a documented interface, so a Codex update can change it, and the Codex item then disappears.

The figures update only when Claude Code or Codex get a response on this computer. If you use the same plan elsewhere (claude.ai, ChatGPT, another computer), the item keeps the last local reading until the next response here.

## Requirements

- VS Code 1.80 or later.
- For Claude: Claude Code with mod support, signed in with a claude.ai subscription, and the `usage-limits-bar` mod installed.
- For Codex: Codex signed in with a ChatGPT plan.

## Install the Claude Code mod

```
/plugin marketplace add pasqualloccaa/claude-usage-limits-bar
/plugin install usage-limits-bar@claude-usage-limits-bar
```

Full instructions, tests and source: https://github.com/pasqualloccaa/claude-usage-limits-bar

## License

MIT
