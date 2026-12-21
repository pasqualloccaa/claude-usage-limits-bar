# Claude usage limits bar

See how much of your Claude plan you have used, without typing `/usage`: the 5-hour limit and the weekly limit, with the time each one resets. The VS Code extension shows the same for Codex.

It comes in two parts that work together:

- **A Claude Code mod** (`mod/`). It reads the limits that Claude Code already receives with every response, through the documented mod API (`session.measure`, `$.session.usage().rateLimits`). It shows them in a line above the prompt (`Claude limits · 5h 17% · 7d 56%`) and saves them to `~/.claude/usage-limits.json`.
- **A VS Code extension** (`vscode/`). It reads that file and shows the same figures in the VS Code status bar (`5h 17% · 7d 56%`). Hover for the reset times. It turns yellow from 75% and red from 90%. It shows English or Italian, following the VS Code display language.

- **Codex** needs nothing else. Codex already writes its 5-hour and weekly limits in its local session logs (`~/.codex/sessions`, or `$CODEX_HOME/sessions`), in the `rate_limits` of its `token_count` events. The extension reads the newest reading there and shows a second item (`Codex 5h 2% · 7d 0%`). That log format is not a documented interface: a Codex update can change it, and the item then disappears.

No login token, no undocumented endpoint and no network call: the figures are the ones Claude Code itself reports.

## Why two parts

The Claude Code status line (`statusLine` in settings) does receive the limits, but the Claude Code VS Code extension does not run it. Mods do run there, but a mod draws inside the Claude panel, not in the VS Code status bar. So the mod writes a small file and a separate VS Code extension shows it.

## Requirements

- Claude Code with mod support (tested on 2.1.346), signed in with a claude.ai subscription. Claude Code only reports the limits for subscription plans; with an API key the line and the status bar stay empty.
- VS Code 1.80 or later, for the status bar part.
- Windows PowerShell, PowerShell 7 or `pwsh`, only to build the extension package yourself.

## Install

### 1. The Claude Code mod

```
/plugin marketplace add pasqualloccaa/claude-usage-limits-bar
/plugin install usage-limits-bar@claude-usage-limits-bar
```

Or load it from a clone: add the folder to `CLAUDE_CODE_PLUGIN_DIRS` in the `env` block of `~/.claude/settings.json`:

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "C:/path/to/claude-usage-limits-bar/mod" } }
```

The line above the prompt appears after the first response of a session.

### 2. The VS Code extension

Download `usage-limits-bar-<version>.vsix` from the [Releases](https://github.com/pasqualloccaa/claude-usage-limits-bar/releases) page, or build it from a clone:

```
pwsh vscode/build-vsix.ps1
```

Then install it and reload the window:

```
code --install-extension usage-limits-bar-0.2.1.vsix
```

## How fresh are the figures

The file is updated whenever Claude Code reports a change of at least one point, in any session that has the mod. If no session is running, the status bar keeps the last reading. When a reset time passes, that window shows 0% until a session reports again.

## Test

```
node vscode/test.js
claude plugin validate mod
```

## Uninstall

```
/plugin uninstall usage-limits-bar@claude-usage-limits-bar
code --uninstall-extension pasqualloccaa.usage-limits-bar
```

Then delete `~/.claude/usage-limits.json`.

## License

MIT
