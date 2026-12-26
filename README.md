# Marginalia Review

**English** | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md)

A non-invasive margin review and annotation layer for long Obsidian notes—track reading progress, highlight and comment inline, keep a floating note memo, and send structured feedback straight to AI.

![Marginalia Review overview](docs/overview.png)

---

## Why This Plugin?

- **Reviewing AI-drafted notes**: AI can turn a dense paper or lecture into a long note in seconds, but you still need to read through it block by block—marking what makes sense, what needs checking, and where to pick up next time.
- **Proofreading your own long drafts**: You want to highlight passages and leave quick notes as you read, while keeping the underlying Markdown clean and ready for export, publishing, or crisp Git diffs.

**Marginalia Review** lets you mark up a note as effortlessly as writing in the margin of a printed book—click a dot or select a phrase—while storing every mark separately inside the plugin folder. **Not a single character of your Markdown note is ever modified.**

---

## Features

![Marginalia Review key features](docs/features.png)

- **Paragraph-level progress with hierarchy inheritance**: A subtle dot appears beside every paragraph, list item, heading, blockquote, code block, or table. Click to mark statuses like Confirmed, Pending, or Issue (labels, colors, Lucide icons, and order are all customizable). Marking a heading automatically cascades to its subsections and paragraphs, and individual blocks can always be overridden or unmarked. The top progress bar counts only substantive blocks.
- **Zero edits to your notes, synced with file moves**: Each note's review data lives in its own lightweight JSON file and is removed automatically when cleared. Renaming or deleting a note migrates or cleans up its review data with it.
- **Non-invasive inline marks & comments**: Select text to open a compact floating toolbar with stackable highlight, underline, strikethrough, and bold styles, 5 colors, and Markdown comments. Resolving a comment softens the mark and clears it from your pending list.
- **Floating Note Memo**: Open a non-modal Markdown scratchpad over the active note that stays open while you read, scroll, or mark blocks. Drag the header to move it (with a subtle grip handle and auto-saved relative position, or pin a corner in Settings), double-click the header to reset, drag any edge or corner to resize, toggle live Markdown preview with interactive checkboxes, and let it auto-save.
- **In-pane Summary Drawer**: Expands neatly on the right side of the current note (overlays cleanly on narrow panes and mobile, and automatically clears Obsidian's bottom status bar). Switch between **Pending / Comments / All**, and click any card to jump and pulse-highlight the exact line.
- **Flexible Clipboard Copy & AI Workflow**:
  - **Copy to clipboard (split button)**: Click the button at the bottom of the drawer to copy your selected items immediately. Open the `▾` menu right on the button to toggle **Note memo**, **All open block & inline notes**, **bare blocks for any status** (including custom statuses), and **Prepend prompt header**—which defaults to an AI revision prompt ready for any AI chat window and can be customized into your own template in **Settings → AI workflow**.
  - **Direct reads for local AI agents**: Automatically maintains `reviews/index.json` mapping each note path to its review JSON file, with a one-click `CLAUDE.md` / `AGENTS.md` instruction snippet in **Settings → AI workflow** so local AI agents can read your feedback directly without manual copying.
- **Resilient to AI and external edits**: When external tools rewrite part of a note, marks re-anchor automatically through offset mapping and multi-signal fuzzy matching. If a large rewrite drops anchors, a `.bak.json` backup is saved automatically with one-click restore.
- **Thoughtful extras**: English / Simplified Chinese switching (auto-follows Obsidian or set manually), dim completed blocks, dwell-based auto-mark while reading, split-pane and popout window support, and mobile touch ergonomics.

---

## Quick Start

![Marginalia Review 5-step workflow](docs/demo.gif)

1. Open any Markdown note in Live Preview or Source mode and click the **checklist icon** in the top-right action bar to enable review mode.
2. **Mark blocks**: Click a left-margin dot to toggle Confirmed. Hover over a dot (or long-press on mobile) to pick other statuses or write a block note.
3. **Inline marks & comments**: Select any text to highlight, style, or attach a comment via the floating toolbar.
4. **Wrap up or hand off to AI**: Use the **Memo icon** for whole-note thoughts, open the **Summary Drawer** to work through items, or click **Copy to clipboard** (use `▾` to pick what to include and whether to prepend your prompt header).

---

## Installation

### Obsidian Community Plugins (once listed)
Open **Settings → Community plugins → Browse**, search for `Marginalia Review`, install, and enable.

### Via BRAT (Early Access)
Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) → `Add Beta plugin` → enter `https://github.com/Lyons09/obsidian-marginalia-review`.

### Manual Installation
Download `main.js`, `manifest.json`, and `styles.css` from the latest [Release](../../releases), place them in `<vault>/.obsidian/plugins/marginalia-review/`, reload Obsidian, and enable the plugin in Settings.

---

## Privacy & Local Storage

- **100% local**: Zero network requests, zero telemetry, no note data ever leaves your device.
- **Storage path**: `<configDir>/plugins/marginalia-review/reviews/` (contains `index.json` plus per-note `.json` / `.bak.json` files).

## License

[MIT](LICENSE)
