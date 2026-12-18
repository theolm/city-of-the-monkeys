# AGENTS.md

Instructions and architectural rules for AI agents working in this repository (**City of the Monkeys**).

---

## Language Policy (Mandatory)

- **All repository artifacts MUST be written in English**, regardless of the language used in chat with the user.
- This applies strictly to:
  - Source code (identifiers, types, comments, error messages, and new UI copy)
  - Git commit messages and pull request titles/descriptions
  - Documentation files (`README.md`, `AGENTS.md`, ADRs, guides)
  - Test names and assertions

---

## Tech Stack & Architecture

This is a lightweight Electron + React desktop application built with `electron-vite`:

- **Main Process (`src/main/`)**: Node.js + TypeScript. Owns local storage, Git/worktree operations, CLI discovery, harness adapters, and workflow orchestration.
- **Preload (`src/preload/`)**: `contextBridge` exposing a strictly typed `window.api`. Keep `contextIsolation: true` and `nodeIntegration: false`.
- **Renderer (`src/renderer/src/`)**: React 19 + Tailwind CSS v4 + Zustand v5 + `lucide-react` + `react-markdown`.
- **Shared (`src/shared/`)**: Domain types (`types.ts`) and IPC channel constants (`ipc-channels.ts`) shared across main, preload, and renderer.

### Core Architectural Invariants

1. **Unified Harness Contract (`src/main/harnesses/types.ts`)**
   - Every AI CLI harness (`antigravity`, `claude`, `codex`, and any future adapter) MUST implement `AgentHarnessAdapter` and emit `NormalizedChatEvent`.
   - Never leak provider-specific wire payloads into the renderer or `WorkflowRunner`.
   - Always use the user's locally installed and authenticated CLI binaries resolved via `resolveShellEnv()` (`src/main/harnesses/cli-discovery.ts`). Do not add custom credential storage or require API keys when the local CLI handles auth.

2. **Workflow Stages Are Real Sessions (`src/main/workflows/workflow-runner.ts`)**
   - Each `WorkflowStageRun` owns a real `ChatSession` (tagged with `workflowId` so it is hidden from standalone chats in the sidebar).
   - This guarantees streaming, tool call rows, interactive permission cards, cancellation, and direct follow-up chat work identically in workflows and standalone chats.
   - Before advancing past a stage, always read the latest assistant message from `SessionManager` so user follow-up tweaks during a human gate are included in the handoff to the next stage.

3. **Zero Native C++ Build Dependencies**
   - Keep `LocalStore` (`src/main/storage/store.ts`) free of native C++ addons (`node-gyp` / `better-sqlite3`) so `pnpm install` stays fast and reliable across Node/Electron versions.

4. **Git & Worktree Safety (`src/main/projects/git-service.ts`, `worktree-service.ts`)**
   - Always guard file operations (`getFileDiff`, `revertFile`) with `assertInsideRepo()` to prevent path traversal outside the repository root.
   - Never force-merge or push a dirty worktree or merge into a dirty main repository; check clean working trees first and surface actionable errors.
   - Respect `workflow.worktreePath` as `cwd` for stage sessions, Git diffs, reverts, and commits whenever a workflow runs in worktree isolation.

---

## Design System & UI Rules

- Follow a calm, native macOS-first full-bleed layout (translucent vibrancy sidebar separated by a 1px hairline border from an opaque reading surface, unified 48px titlebar, editorial hierarchy, and underline stage tabs).
- **Default Color Scheme**: **Midnight Indigo** (`midnight-indigo`), with user-selectable color schemes in Settings (`src/renderer/src/lib/themes.ts`) and full **System / Light / Dark** parity synced with Electron `nativeTheme`.
- Use CSS custom properties defined in `src/renderer/src/assets/main.css` (and exposed in `@theme inline`). Avoid hardcoded hex colors in components so all color schemes and Light/Dark modes stay in parity.
- Keep macOS titlebar areas draggable (`app-drag-region`) and mark interactive controls inside them with `app-no-drag`.
- Use `lucide-react` for icons.

---

## Development & Verification

Always verify changes before committing:

```bash
pnpm typecheck   # Checks tsconfig.node.json and tsconfig.web.json
pnpm build       # Verifies main, preload, and renderer bundles
pnpm test        # Runs Vitest unit tests
```

### Testing Guidelines

- Prioritize tests for high-regression logic:
  - JSON-RPC / stdio transport framing and bidirectional requests (`src/main/harnesses/json-rpc-stdio.test.ts`)
  - Local persistence and cascade cleanup (`src/main/storage/store.test.ts`)
  - Git diff, path traversal protection, revert, and commit (`src/main/projects/git-service.test.ts`)
  - Git worktree creation, isolation, merge safety, and cleanup (`src/main/projects/worktree-service.test.ts`)
  - Workflow state transitions, human/auto gates, handoff prompt construction, and Markdown export (`src/main/workflows/*.test.ts`)
- Call real code (e.g., real temporary Git repos in `os.tmpdir()`) with minimal mocks.
- Note: Changes to `src/main/` or `src/preload/` require restarting `pnpm dev` for Electron to pick up new IPC handlers.
