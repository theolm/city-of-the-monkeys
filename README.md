# City of the Monkeys

A lightweight macOS desktop application for orchestrating multi-stage software engineering workflows across multiple local AI CLI harnesses — inspired by [Orca](https://github.com/stablyai/orca) (MIT).

Instead of wrapping raw terminal panes, **City of the Monkeys** communicates directly with your already-authenticated local CLIs over their structured protocols and presents them in a unified, quiet, native chat and workflow interface.

---

## Features

- **Local Repositories Sidebar**
  - Add any local folder or Git repository via the native macOS picker.
  - Automatic Git repository and branch detection.
  - Organize both multi-stage **Workflows** and standalone **Chats** per repository.
- **Native Multi-Harness Chat**
  - Connects directly to locally installed and authenticated CLIs:
    - **Antigravity (`agy`)** via `agy acp --stdio` (ACP JSON-RPC 2.0)
    - **Claude Code (`claude`)** via `@anthropic-ai/claude-agent-sdk` pointing to your local `claude` binary
    - **Codex (`codex`)** via `codex app-server` (JSON-RPC 2.0 over stdio)
  - Resolves your macOS login shell `PATH` automatically so GUI launches detect Homebrew, `asdf`, `nvm`, and `~/.local/bin` installs.
  - Real-time Markdown streaming, collapsible thinking blocks, expandable tool call rows, turn cancellation, and interactive **tool approval cards** (*Approve / Allow for session / Deny*) plus per-session *Ask* vs *Auto-approve* toggle.
- **Multi-Stage Agent Orchestration (Workflows)**
  - Chain stages across different harnesses (e.g., **Plan** → **Implement** → **Review**).
  - Automatic **context handoff**: each stage receives the overall goal, stage-specific instructions, outputs from prior stages, and optional `git status` + `git diff`.
  - **Human approval gates** or **auto-advance** between stages — you can chat directly inside any stage to request tweaks before approving and advancing.
  - Built-in and customizable **Workflow Templates**.
- **Git Worktree Isolation, Diff Review & Shipping**
  - Optionally isolate any workflow in its own **Git Worktree and branch** (`~/.city-of-the-monkeys/worktrees/`) so your main branch stays clean.
  - Collapsible **Git Diff Panel** with unified diff viewer (including untracked files), one-click **"Comment in chat"** file references, per-file **Revert**, and **Quick Commit**.
  - Per-stage diff summary badges (`files`, `+additions`, `-deletions`).
  - One-click **Merge** back to the main branch, **Create GitHub PR** via `gh`, and **Export `.md`** workflow reports.
- **Desktop Ergonomics**
  - **`⌘K` Command Palette** for instant navigation across workflows, chats, repositories, and actions.
  - **Native macOS notifications** when an agent needs tool approval, pauses at a human gate, or finishes in the background.
  - Monochrome dark and light themes adapted from Orca's design tokens.

---

## Prerequisites

- **macOS** (Apple Silicon or Intel)
- **Node.js 22+** and **pnpm 10+**
- **Git** (and optionally **GitHub CLI `gh`** authenticated for PR creation)
- At least one installed and authenticated harness CLI on your machine:
  - `agy` (Antigravity)
  - `claude` (Claude Code)
  - `codex` (OpenAI Codex)

---

## Quick Start

```bash
# Install dependencies
pnpm install

# Launch the Electron app in development mode
pnpm dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Run Electron + Vite in development mode with HMR |
| `pnpm build` | Build main, preload, and renderer bundles to `out/` |
| `pnpm typecheck` | Typecheck both Node (`tsconfig.node.json`) and Renderer (`tsconfig.web.json`) |
| `pnpm test` | Run the Vitest unit test suite |

---

## Architecture

```text
src/
├── shared/
│   ├── types.ts                 # Shared domain types (Projects, Sessions, Workflows, Git)
│   └── ipc-channels.ts          # Typed IPC channel constants
├── main/
│   ├── index.ts                 # Electron lifecycle, macOS titlebar, native notifications
│   ├── ipc-handlers.ts          # IPC bridge to services
│   ├── storage/
│   │   └── store.ts             # Local JSON index + per-session message storage
│   ├── projects/
│   │   ├── project-service.ts   # Local directory registration & Git metadata
│   │   ├── git-service.ts       # Status, unified diff, safe revert, quick commit
│   │   └── worktree-service.ts  # Isolated Git worktrees, safe merge, gh PR creation
│   ├── harnesses/
│   │   ├── types.ts             # Unified AgentHarnessAdapter contract
│   │   ├── cli-discovery.ts     # Login shell PATH resolution & CLI detection
│   │   ├── json-rpc-stdio.ts    # Reusable JSON-RPC 2.0 over stdio transport
│   │   ├── antigravity-adapter.ts
│   │   ├── claude-adapter.ts
│   │   ├── codex-adapter.ts
│   │   └── session-manager.ts   # Turn orchestration, streaming & permission queue
│   └── workflows/
│       ├── workflow-runner.ts   # Multi-stage runner, handoff prompts & gates
│       └── workflow-export.ts   # Markdown report generator
├── preload/
│   └── index.ts                 # contextBridge exposing window.api
└── renderer/src/
    ├── assets/main.css          # Monochrome Orca-inspired design tokens
    ├── store/app-store.ts       # Zustand state & IPC event stream reducer
    └── components/
        ├── sidebar/             # Repositories, workflows, chats & harness status
        ├── chat/                # Native chat transcript, tool rows, approval cards
        ├── workflow/            # Workflow builder modal & stage stepper view
        ├── changes/             # Collapsible Git diff & quick commit panel
        └── command/             # Cmd+K Command Palette
```

---

## Attribution

Design tokens, monochrome UI principles, and harness protocol patterns (ACP, Claude Agent SDK, Codex App Server) are inspired by [`stablyai/orca`](https://github.com/stablyai/orca) (MIT License).
