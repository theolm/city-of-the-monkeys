<p align="center">
  <img src="build/icon.png" width="112" height="112" alt="City of the Monkeys icon" />
</p>

<h1 align="center">City of the Monkeys</h1>

<p align="center">
  <strong>A native macOS desktop orchestrator for running multi-stage software engineering workflows across your local AI coding CLIs.</strong>
</p>

<p align="center">
  <a href="https://github.com/theolm/city-of-the-monkeys/releases"><img src="https://img.shields.io/github/v/release/theolm/city-of-the-monkeys?include_prereleases&style=flat-square&color=4F46E5" alt="Latest Release" /></a>
  <img src="https://img.shields.io/badge/platform-macOS%20(arm64%20%7C%20x64)-18181B?style=flat-square" alt="macOS Apple Silicon & Intel" />
  <img src="https://img.shields.io/badge/built%20with-Electron%20%2B%20React%2019-25235C?style=flat-square" alt="Built with Electron and React 19" />
</p>

<p align="center">
  <a href="#installation">Download</a> ·
  <a href="#how-to-use">How to Use</a> ·
  <a href="#features">Features</a> ·
  <a href="#supported-harnesses">Harnesses</a> ·
  <a href="#development">Development</a>
</p>

---

Instead of wrapping raw terminal tabs, **City of the Monkeys** connects directly to your locally installed and already-authenticated AI CLIs (**Antigravity**, **Claude Code**, and **Codex**) over their native structured protocols. Run standalone chats or chain specialized stages (**Plan → Implement → Review**) in isolated Git worktrees with real-time streaming, tool approval cards, diff review, and one-click PR shipping — all inside a calm, native macOS interface inspired by [Orca](https://github.com/stablyai/orca).

---

## Installation

### Download for macOS (Recommended)

Grab the latest pre-built `.dmg` from the [GitHub Releases](https://github.com/theolm/city-of-the-monkeys/releases) page:

| Mac Architecture | Installer |
| :--- | :--- |
| **Apple Silicon** (M1 / M2 / M3 / M4) | `city-of-the-monkeys-<version>-mac-arm64.dmg` |
| **Intel Mac** | `city-of-the-monkeys-<version>-mac-x64.dmg` |

1. Open the downloaded `.dmg` and drag **City of the Monkeys** into **Applications**.
2. Launch the app from Applications or Spotlight.

> [!NOTE]
> **Unsigned pre-release builds:** Current builds are ad-hoc signed (not yet notarized with an Apple Developer ID). On first launch, macOS Gatekeeper may block the app after copying it to `/Applications`. Run this command once in Terminal to allow it:
> ```bash
> xattr -cr "/Applications/City of the Monkeys.app"
> ```

### Prerequisites

- **macOS** (Apple Silicon or Intel)
- **Git** installed locally (and optionally **GitHub CLI `gh`** authenticated for one-click Pull Requests)
- At least one locally installed and authenticated AI CLI harness:
  - [`agy`](https://antigravity.google) (Antigravity)
  - [`claude`](https://docs.anthropic.com/en/docs/claude-code) (Claude Code)
  - [`codex`](https://github.com/openai/codex) (OpenAI Codex)

> **Zero API key management:** City of the Monkeys never stores credentials or requires separate API keys — authentication remains managed by each local CLI, and the app automatically resolves your interactive login shell `PATH` (Homebrew, `nvm`, `mise`, `asdf`, `volta`, `bun`, `pnpm`, `~/.local/bin`, etc.) even when launched from Finder.

---

## How to Use

### 1. Check detected CLIs
Look at the bottom-left status strip in the sidebar (`Agy`, `Claude`, `Codex`). Green dots confirm the binaries found in your shell `PATH`. Click the refresh icon (or open **Settings → Local CLI Harnesses**) anytime after installing a new CLI.

### 2. Add a local repository
Click **Add** next to **Your repositories** in the sidebar (or **Add repository** on the welcome screen) and pick any local folder or Git repository. Branch metadata is detected automatically.

### 3. Plan with King of the Monkeys

The home screen is a single persistent conversation. Type `@` and select a project from the suggestions, or use **Projects**. Check the selected chips before sending. Try “Plan Apple sign-in across both apps and explain your choice of templates.”

The King can request bounded file excerpts from selected projects and see workflow status across the workspace. A private, per-turn MCP server lets the local CLI request project names, template descriptions, workflow metadata and selected excerpts as needed. Deselecting a project prevents new reads. **Clear context** clears the app conversation, selection and proposals while keeping settings and workflows. The CLI may retain its own logs.

Review the goals, stage permissions and branches. Edit a proposal and **Save changes**, or refine it in chat. Workflows run in parallel by default. Choose **Wait only** to require another project's successful completion or **Wait and receive final reply** to also share its final response with the receiving workflow. Review those choices before clicking **Start**. A failed prerequisite blocks its dependents until a successful retry. Git projects default to isolated worktrees. Open any run to handle approvals. You can also request a stop or retry in chat and confirm the specific action.

Ask the King to create or edit agents and workflow templates, even without a selected project. You can combine an agent, a template that uses it and a feature for a selected project in one request. Review the differences, adjust stage order and permissions, then click **Apply changes** to save the configuration. Built-in templates become custom copies. Click **Start** separately to run the feature.

Expand tool calls to inspect progress and errors. For long conversations, open **Context** to see the older excerpts automatically selected on this device. **Retry message** resends a failed request with the same project selection. Workflow cards show stage progress and open the workflow for review.

Use **Settings → King of the Monkeys** for the CLI, model, instructions and user skills. External MCP servers are disabled for this conversation. See the [implementation notes](docs/king-of-the-monkeys.md) for isolation and validation details.

### 4. Run a standalone chat or a multi-stage workflow
- **Standalone Chat:** Click `+` on any repository and pick a harness (`Antigravity`, `Claude Code`, or `Codex`). Stream Markdown replies, inspect collapsible thinking blocks and tool calls, cancel turns mid-stream, and toggle between **Ask** (interactive tool approval cards: *Approve / Allow for session / Deny*) and **Auto-approve**.
- **Multi-Stage Workflow:** Click **New Workflow** (sidebar or repository row):
  1. Enter your goal and pick a built-in or custom **Workflow Template** (e.g., *Plan → Implement → Review*).
  2. Assign a harness, model, agent persona, and **Human Gate** or **Auto-advance** per stage.
  3. Enable **Git Worktree Isolation** to automatically run the entire workflow on a dedicated branch in `~/.city-of-the-monkeys/worktrees/`, keeping your main working tree clean.
  4. When a stage pauses at a human gate, review its output, send follow-up tweaks directly in the stage chat, and click **Approve & Continue** — the latest assistant output and optional `git status` / `git diff` are automatically handed off to the next stage.

### 5. Review diffs and ship
- Open the **Changes** panel in the top-right toolbar to inspect modified and untracked files in a unified diff viewer.
- Reference any changed file in chat with **Comment in chat**, **Revert** individual files safely, or **Quick Commit** directly from the panel.
- When a worktree workflow finishes, **Merge** cleanly back into your main branch (blocked automatically if either tree is dirty), **Create GitHub PR** via `gh`, or **Export `.md`** to save a full Markdown report.

### 6. Customize your workspace
- **Library (`Agents`, `MCP Servers`, `Templates`):** Create reusable agent instructions & discovered skills, manage MCP servers with optional strict MCP isolation per session, and save reusable workflow templates.
- **Settings:** Switch between **System / Light / Dark** appearance and **7 built-in color schemes** (*Midnight Indigo*, *Yogurt Violet*, *Forest Emerald*, *Graphite & Teal*, *Editorial Rose*, *Pure Ink*, *Stone & Ochre*). The in-app brand mark adapts automatically to your active theme.
- **Command Palette (`⌘K`):** Jump across repositories, workflows, chats, library views, and theme switches from the keyboard.

---

## Features

- **Unified Multi-Harness Protocol Layer:** Structured streaming, tool calls, cancellation, and bidirectional permission prompts across `agy`, `claude`, and `codex`.
- **Workflow Stages Are Real Sessions:** Every workflow stage runs a full native chat session so you can inspect tool calls, approve permissions, and chat directly during human gates.
- **Isolated Git Worktrees & Safe Shipping:** Per-workflow worktrees, path-traversal-guarded diff/revert operations, clean-tree merge checks, GitHub PR creation, and Markdown report export.
- **Agents, Skills & Strict MCP Isolation:** Organize local agents, skills, and MCP server configurations with strict per-run isolation.
- **Native macOS Desktop Experience:** Translucent vibrancy sidebar, unified 48px titlebar, native application menu (`⌘C/V/X/A/Z/Q`), `⌘K` Command Palette, background macOS notifications, and 7 Light/Dark color schemes.
- **Zero Native C++ Dependencies:** Pure TypeScript + JSON local persistence so installs and Electron upgrades stay fast and reliable.

---

## Supported Harnesses

| Harness | Binary | Protocol |
| :--- | :--- | :--- |
| **Antigravity** | `agy` | `agy acp --stdio` (ACP JSON-RPC 2.0) |
| **Claude Code** | `claude` | `@anthropic-ai/claude-agent-sdk` pointing to your local `claude` binary |
| **OpenAI Codex** | `codex` | `codex app-server` (JSON-RPC 2.0 over stdio) |

---

## Development

### Build from Source

Requires **Node.js 22+** and **pnpm 10+**:

```bash
git clone https://github.com/theolm/city-of-the-monkeys.git
cd city-of-the-monkeys
pnpm install
pnpm dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run Electron + Vite in development mode with HMR |
| `pnpm build` | Build main, preload, and renderer bundles to `out/` |
| `pnpm build:mac` | Package macOS `.app`, `.dmg`, and `.zip` for Apple Silicon (`arm64`) into `release/` |
| `pnpm build:mac:all` | Package macOS `.dmg` and `.zip` for both `arm64` and `x64` into `release/` |
| `pnpm typecheck` | Typecheck both Node (`tsconfig.node.json`) and Renderer (`tsconfig.web.json`) |
| `pnpm test` | Run the Vitest unit test suite |

### Releasing

macOS releases are built and published automatically via [`.github/workflows/release.yml`](.github/workflows/release.yml) on standard GitHub-hosted `macos-15` runners:

```bash
# 1. Update "version" in package.json (use a suffix like 0.0.2-alpha.1 for pre-releases)
# 2. Commit and push to main, then tag and push:
git tag -a v0.0.2 -m "Release v0.0.2"
git push origin v0.0.2
```

---

## Architecture

```text
.
├── .github/workflows/
│   └── release.yml                  # Automated macOS DMG & ZIP GitHub Release workflow
├── build/
│   ├── icon.svg                     # Canonical vector app icon
│   ├── icon.png                     # 1024×1024 macOS HIG master icon
│   ├── icon.icns                    # Multi-resolution macOS app icon bundle
│   └── entitlements.mac.plist       # Hardened Runtime entitlements
├── electron-builder.yml             # macOS packaging configuration (.app / .dmg / .zip)
└── src/
    ├── shared/
    │   ├── types.ts                 # Shared domain types (Projects, Sessions, Workflows, Git)
    │   └── ipc-channels.ts          # Typed IPC channel constants
    ├── main/
    │   ├── index.ts                 # Electron lifecycle, macOS menu, Dock icon & notifications
    │   ├── ipc-handlers.ts          # IPC bridge to main-process services
    │   ├── storage/store.ts         # Local JSON index + per-session message storage
    │   ├── projects/                # Git metadata, diff/revert/commit & worktree isolation
    │   ├── harnesses/               # Unified adapter contract, shell PATH discovery & adapters
    │   ├── commands/                # Shared operations and scoped tool registry
    │   ├── king/                    # Global conversation, proposals and bundled skill
    │   ├── mcp/                     # MCP discovery and private King server
    │   ├── skills/                  # Local skill discovery
    │   └── workflows/               # Multi-stage workflow runner & Markdown export
    ├── preload/
    │   └── index.ts                 # contextBridge exposing typed window.api
    └── renderer/src/
        ├── assets/main.css          # Multi-scheme design tokens & theme-adaptive brand tokens
        ├── lib/themes.ts            # 7 color schemes with Light / Dark / System parity
        ├── store/app-store.ts       # Zustand state & IPC event stream reducer
        └── components/
            ├── brand/               # Theme-adaptive vector BrandMark
            ├── sidebar/             # Repositories, workflows, chats & harness status
            ├── chat/                # Native chat transcript, tool rows & approval cards
            ├── workflow/            # Workflow builder, stage tabs & templates view
            ├── changes/             # Collapsible Git diff & quick commit panel
            ├── agents/              # Agents & skills management view
            ├── mcp/                 # MCP Servers view
            ├── settings/            # Appearance, color schemes & CLI harness settings
            └── command/             # ⌘K Command Palette
```

---

## Attribution

Design tokens, multi-harness protocol patterns (ACP, Claude Agent SDK, Codex App Server), and desktop workflow ergonomics are inspired by [`stablyai/orca`](https://github.com/stablyai/orca) (MIT License).
