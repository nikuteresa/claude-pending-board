# pending-board

[日本語](README.ja.md)

A Claude Code mod that keeps the things you need to decide, and the information that must not get lost, in a band above the prompt and a dialog.

Claude manages the board by itself with `mcp__pending-board__add` / `resolve` / `list`: it adds items as they come up and resolves them when they are settled (when you answer a decision, Claude marks it resolved with the decision recorded). You do not have to keep the board up to date by hand.

![Pending tab: open decisions next to the conversation, each with its options as buttons](docs/images/pending-tab.png)

![Resolved tab: the options the user chose are recorded as the decisions](docs/images/resolved-tab.png)

- Band: always shows `◆ Decisions n  ● Info n`. Press it to open or close the dialog; `/pending` opens it too
- Dialog: Pending / Resolved tabs. Each item has "Discuss" (inserts a reference into the prompt). An item (decision or info) that comes with options shows them as buttons (the recommended one is marked ★); press one to answer it. Items without options have "Mark resolved", for when you want to close an item yourself
- "Answer n pending decisions" button: Claude asks them with AskUserQuestion and resolves them. Answers you already chose in the panel are sent along
- `#n` in a message (full-width `＃ｎ` too) attaches that item to the message as context for Claude
- An item you resolve in the panel is reported to Claude with your next message (with the option you chose, if you chose one), so Claude does not keep treating it as open. To have Claude go on right away, press "Send n answers", which appears once you have resolved something
- Items are stored per session ID and come back with `claude -r`. A new session or `/clear` starts empty, and its ids start again at `#1`; the board does not carry over between sessions (by design)

## Install

```
/plugin marketplace add nikuteresa/claude-pending-board
/plugin install pending-board@pending-board
```

Marketplaces you add yourself do not update automatically. To get new versions automatically, open `/plugin`, go to the Marketplaces tab, select `pending-board` and turn on auto-update. Without it, update by hand with `claude plugin marketplace update pending-board` and `claude plugin update pending-board@pending-board`.

## Language

The `locale` option (`/config` → pending-board) picks the language of the board and of the text sent to Claude.

| value | language |
| --- | --- |
| `auto` (default) | Japanese when Claude Code's `language` setting is Japanese (`japanese`, `ja`, `ja-JP`, `日本語`), English otherwise |
| `ja` | Japanese |
| `en` | English |

## Development

```
claude plugin validate .
claude plugin test .
tsc -p .
```

`tsc -p .` extends `.claude-plugin/types/tsconfig.json`, which is not in git. Claude Code writes `.claude-plugin/types/` (the `claude-code` type declarations and a matching `tsconfig.json`) when it loads the plugin with `--plugin-dir` in an interactive session, so start `claude --plugin-dir .` once before running `tsc`. See [Get type definitions for your version](https://code.claude.com/docs/en/plugins/mods/create).

## License

[MIT](LICENSE)
