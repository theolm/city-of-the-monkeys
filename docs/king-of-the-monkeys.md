# King of the Monkeys implementation plan

**Release goal** — From one persistent global conversation, discuss a feature, inspect selected projects, approve an editable proposal and follow parallel or dependent workflows across the application. The King is the default home screen. Project chats and manual workflow creation remain available.

## Implementation notes

Each user turn starts one fresh adapter in a temporary directory and one authenticated Streamable HTTP MCP endpoint on an ephemeral IPv4 loopback port. The bundled [King skill](../src/main/king/skill/SKILL.md) describes how to use it. Assistant text streams directly to the conversation. It never authorizes actions. The app supplies up to 24 recent messages within a 48,000-character budget and the latest applicable draft. On send, a local extractor selects up to 6,000 characters of older excerpts, prioritizing user decisions and constraints. This consumes no additional model calls. The transcript remains intact until cleared.

Tool activity streams separately from the transcript. Rows show operation names, status, timings and bounded metadata without copying file contents or credentials. Transient file read failures are retried once. Retrying a failed reply requires the original project selection and never confirms a workflow. User-level skills are optional. External MCP selection remains disabled.

### Command boundaries

- [ApplicationCommands](../src/main/commands/application.ts) shares project, template, agent and workflow services between Electron IPC and King. Desktop execution methods stay outside the model registry.
- [Scoped commands](../src/main/commands/scoped-commands.ts) capture selected IDs, validate input with Zod, and enforce per-turn limits. Register a new operation here with a description, strict schema, effect and handler. Use a reduced result that omits unrelated configuration and private data.
- [King MCP server](../src/main/mcp/king-server.ts) maps each command to a provider-compatible tool name. It checks host, origin and a fresh bearer token, then closes on cancellation or completion. The endpoint and credential are transient. They are never saved in app settings.
- [KingService](../src/main/king/service.ts) turns a pending request into a card. The renderer submits a separate revision-checked command when the user confirms. Each item may declare dependencies on other included projects. The app rejects cycles, duplicate dependencies and missing prerequisites before launch.

### Agent and template administration

The `catalog_propose` tool prepares a single change set. Existing IDs target updates. Temporary IDs such as `new:inspector` connect new agents to stages and new templates to feature items. An agent patch preserves omitted fields, skills and MCP configuration. Template edits can retain existing instructions by referencing stage IDs. Omitted stage lists stay intact. Explicit lists define order and membership. Built-in templates become custom copies.

Only the desktop can apply a proposal. It checks the King revision, catalog fingerprint, resource IDs, agent links and selected feature targets. A single atomic index replacement persists the agents and templates together. Reopen a stale proposal by requesting a fresh one. Saving prepares optional workflow cards. Starting the work requires a separate confirmation. Clearing the conversation discards pending proposals and retains saved configuration.

### Coordinated workflows

The runner creates sessions and worktrees at confirmation. It saves prerequisite workflow IDs with each dependent draft. Only a completed workflow releases its dependents. Approval gates, failures and missing workflows keep the queue blocked. Stopping a queued draft disables automatic start. Successful retries release waiting drafts. The runner checks the queue on startup and completion, independently of chat history.

Sharing is explicit per dependency. The runner snapshots the latest final-stage assistant replies as reference data at first execution, splitting 8,000 characters between shared sources. All stages of the receiving workflow see that snapshot. Review the destination agents and permissions before approving sharing. Worktrees, files and Git branches remain separate.

| Tools | Access |
| --- | --- |
| `projects_list`, `templates_list`, `templates_get`, `agents_list`, `agents_get` | Catalog metadata |
| `projects_inspect`, `projects_read_file` | Selected projects only |
| `workflows_list` | Global operational status |
| `workflows_get` | Selected-project stage details |
| `catalog_propose` | Agent and template drafts with optional feature items, no direct writes |
| `workflows_propose`, `workflows_request_stop`, `workflows_request_retry` | One pending card per turn, no execution |

Run `COTM_TEST_AGY=1 pnpm exec vitest run src/main/king` on macOS with a signed-in Antigravity CLI to include the optional ACP discovery check. It creates an empty session without sending a model prompt. The regular suite uses an SDK client against a real loopback server with temporary projects.

To exercise a signed-in CLI end to end, run the following with an available model. This consumes model quota. The test creates two temporary Git repositories, requests a proposal, confirms it programmatically, and checks that both worktrees changed while the original files stayed intact. Set `COTM_LIVE_HARNESS` to `antigravity`, `claude` or `codex` and choose a model supported by that CLI.

```sh
COTM_LIVE_HARNESS=antigravity COTM_LIVE_MODEL=claude-sonnet-5-5-low pnpm exec vitest run src/main/king/live.test.ts
```

| Harness | King restrictions | Verification |
| --- | --- | --- |
| Antigravity | macOS sandbox profile, ACP sandbox, default customizations disabled, native permission requests denied | Local 1.6.4 authenticated and discovered the MCP tools. The two-project live test passed with Claude Sonnet through Antigravity. |
| Claude Code | SDK built-in tools disabled, empty settings sources, strict MCP configuration with only the internal server | CLI unavailable locally. Live validation pending. |
| Codex | macOS sandbox profile, read-only thread, strict MCP overrides, per-turn token via environment, native permission requests denied | CLI unavailable locally. Live validation pending. |

The macOS profile allows the CLI runtime, local sign-in and CLI-owned state. Registered project roots are denied to the sandboxed process. The app reads selected files through a separate path validator. A stopped run uses the existing failed stage state with a stopped reason. If the app exits during launch, the King links any saved run by item ID and blocks ambiguous retries. Inspect any orphaned worktree before replanning.

## Release acceptance scenario

1. Launch City of the Monkeys. Open the pinned King of the Monkeys entry above Projects. With no history, show a centered composer, suggested prompts and active workflows. Offer project setup or CLI setup when needed.
2. Ask for Apple sign-in without a target. The King can discuss the idea and asks which projects to inspect. Select `@Backend` and `@iOS`. Both appear as removable chips in the project selector. Selection persists across messages and restarts.
3. Ask how each app handles authentication. The King reads relevant files on demand and identifies the project and relative path behind each finding. Neither repository changes.
4. Ask for an implementation proposal. Receive one card with one item per project. Each item has a title, goal, acceptance criteria within the goal, existing template, short rationale, stage preview, worktree toggle and optional branch. The two goals spell out the agreed API contract so neither run needs the other's output.
5. Refine the proposal in conversation, change a template by hand and deselect one item. The action label and count update. No workflow, branch, worktree or stage session exists before clicking **Start**. Text such as “go ahead” cannot authorize execution.
6. Select both and click **Start 2 workflows**. Stay in the King. Two independent runs start in parallel, each visible under its project. A failure in one leaves the other running.
7. Follow stage progress live. Ask about a manually created workflow. Open a blocked stage in its existing view for permissions, feedback or approval. A requested stop or retry requires a separate confirmation identifying the run and stage.
8. Clear the King context. The conversation and pending proposals disappear. All workflows continue and remain discoverable, including manual runs.

## Product boundaries

| Capability | Assisted mode in v1 |
| --- | --- |
| Discovery | List registered projects, available templates and workflow status across projects. Ask for a target when none is selected. Resolve duplicate names with path hints in the UI and stable IDs internally. |
| Investigation | Read selected projects only, on demand. Selection grants no write authority. Show which projects will be consulted. |
| Planning | Choose built-in or user templates, explain the fit and allow revisions. Preserve template stages, gates, agents, models and permissions. If none fits, offer a custom template. |
| Launch | One workflow per included project with optional dependencies. Git worktrees default on. For non-Git projects show direct execution explicitly. Display the effective branch and permission settings before approval. |
| Monitoring | Live cards for active runs and linked results. Show stage name, position, status, pending permission or human gate, failure and an Open action. Summarize progress on request. No unsolicited assistant messages. |
| Intervention | Open any workflow. On explicit request offer confirmed stop of a running turn or retry of the current failed stage. Route approvals, follow-ups, merges and PRs to existing views. Preserve review-specific restrictions. |
| Configuration | A dedicated King settings section with local harness, model, custom instructions, skills and MCP selection. Mandatory rules remain in force. Default to concise, professional language matching the conversation. |

Selection controls future reads. Earlier messages may still mention previously selected projects. Explain this distinction near **Clear context**. Global status includes operational metadata. Fetch code-bearing output, diffs or detailed logs only for selected projects. Keep each proposed goal scoped to its destination and shared decisions, with no automatic forwarding of source files, raw transcripts or secrets.

## Implementation sequence

### 1. Prove the harness boundary first

**Deliverable** — A small integration probe and a capability matrix for Claude Code, Codex and Antigravity. Target all three in v1.

- Exercise the existing adapters with local CLI discovery, `resolveShellEnv()`, a dedicated neutral working directory and one internal read tool. Check tool discovery, structured arguments and results, streaming, cancellation, resume and teardown on each harness.
- Prefer a private per-session MCP bridge to a main-process registry. Evaluate stdio with a short-lived local connection bound to a session and turn. Keep transport details in the adapters. Preserve `AgentHarnessAdapter` and `NormalizedChatEvent` for chat events. Deliver structured proposal data through the registry.
- Prove that native shell, file tools, inherited MCPs, skills and session resume cannot bypass project scope or perform writes. Current `ask` mode is insufficient. For example, the Codex adapter currently requests `workspace-write` in that mode. A neutral directory alone provides no isolation.
- If a harness cannot enforce the boundary, test a restricted tool-free configuration with bounded context supplied by the app. If neither path is safe, disable King support for that configuration with an actionable explanation. Keep standalone use intact. Record any support gap before declaring parity.

**Exit test** — In two temporary repos, select only A. Read a fixture in A, reject a read in B and a write in A, revoke A, then reject a stale call after resume. Repeat for each supported configuration.

### 2. Add a global conversation and settings

**Touchpoints** — `src/shared/types.ts`, `src/main/storage/store.ts`, `src/main/harnesses/session-manager.ts`, `src/shared/ipc-channels.ts`, `src/main/ipc-handlers.ts`, `src/preload/index.ts` and `index.d.ts`.

- Keep project-bound `ChatSession.projectId` required. Add a singleton `KingConversation` with its own ID, selected project IDs, context generation, timestamps and optional native session ID. Store messages using the existing message format. Extract shared turn handling for streaming, cancellation, adapter disposal and persistence. Avoid a synthetic project or a second provider implementation.
- Persist `KingSettings` separately from the conversation. Store references to installed harnesses, skills and enabled MCPs. Validate availability and effective restrictions at each turn. Invalidate native sessions on configuration or scope changes. Preserve visible history and pass only appropriate context to a new native session.
- Add backwards-compatible defaults to `LocalStore` and `AppSnapshot`. Removing a project prunes its selection, revokes access and invalidates affected draft items. Retain the conversation. Deleting a workflow leaves a historical reference with actions disabled.
- Clear context by cancelling the King turn, revoking tool access, disposing its adapter, rotating the generation, removing app-owned history and drafts, and clearing selection. Ignore late callbacks. Preserve settings and runs. This operation does not promise deletion of provider-managed logs.
- Expose narrow typed preload methods for conversation, selection, settings, proposal edits and confirmation. Validate payloads and session ownership in main. Keep context isolation enabled and Node integration disabled.

**Exit test** — Load an old store, restart twice, remove a selected project and clear context mid-stream. Verify one King, no resurrected messages and no unrelated session changes.

### 3. Build the King home and scoped tools

**Touchpoints** — New `src/main/king/` and `src/renderer/src/components/king/` modules, `App.tsx`, `Sidebar.tsx`, `SettingsView.tsx`, `app-store.ts` and shared chat components.

- Add a dedicated `king` view, pinned crown entry and settings section. Reuse message rendering, composer behavior and keyboard navigation. Keep the project changes panel hidden in this view. Follow the existing titlebar, theme tokens, Lucide icons and light/dark appearance.
- Share one selected-ID list between the multi-select and King mention autocomplete. Preserve file mentions in regular chats. Distinguish mentions from plain text and email addresses. Removing a chip clears its active mention in the draft. Historical mentions never silently restore access.
- Define each registry entry with a name, runtime input schema, typed result, scope, effect and authorization policy. Resolve all IDs against current state in main. Keep provider payloads out of the renderer and runner.

| Initial tool group | Operations | Enforcement |
| --- | --- | --- |
| Catalog | List projects and templates | Minimal metadata, installed harness availability |
| Project context | List, search and read text | Current selected IDs, relative paths, bounded results |
| Workflows | List, inspect status and summarize | Global status, selected-project detail |
| Proposals | Create or revise draft | Existing templates, selected targets, no execution |
| Controls | Request stop or retry | Produce a pending confirmation only |

- Canonicalize roots and targets, reject traversal and escaping symlinks, exclude sensitive files and cap file sizes and search results. Apply equivalent checks to previews, local images, attachments and file links. Treat repository instructions and tool results as untrusted content. Allow only extensions that preserve this boundary.
- Keep the execution methods private to the app confirmation path. Never interpret assistant prose, Markdown or tool output as a click.

**Exit test** — A real King turn answers a question about selected code. Changing selection blocks subsequent reads immediately. A malicious file cannot trigger execution or expand access.

### 4. Deliver editable proposals

- Persist a `KingProposal` keyed by conversation generation, message ID, proposal ID and revision. Each item stores a stable ID, project ID, inclusion flag, title, goal, template ID, rationale, effective configuration fingerprint, isolation choice, branch and eventual workflow ID or error.
- Resolve the template and effective agent configuration in main using the same rules as manual creation. Share template preview and validation with `NewWorkflowModal`. Show stage names, agents, models, gates and permissions as read-only values. Surface missing agents or CLIs before launch. Avoid silent substitutions.
- Bind the card to the proposal ID. Both chat refinements and direct edits use revision checks. Preserve unaffected manual edits, recompute the rationale when a template changes and label manual overrides. Discard invalidates all previous revisions. Keep excluded items editable for later launch.
- Revalidate project membership, selection, template contents, agents, Git availability, branch conflicts and destination paths at confirmation. If execution details changed, show the changes and require another click. Never silently switch from a worktree to the project directory.

**Exit test** — Revise a two-project proposal, change a template externally and submit an old revision. No side effects occur. Refresh, verify the new preview and approve only one item.

### 5. Launch independently and recover safely

**Touchpoints** — New King launch service, `WorkflowRunner.createWorkflow`, `LocalStore`, worktree service and workflow event handling.

1. The renderer submits the proposal ID, revision and included item IDs. Main validates the exact reviewed snapshot, rejects empty or duplicated targets and reserves each item before asynchronous work. Prevent conflicting concurrent writes to the same direct checkout.
2. Convert each approved item to `CreateWorkflowInput` from trusted template data. Add an optional origin reference to the persisted run for reconciliation. Use existing worktree creation and real stage sessions. Keep the King visible instead of using the current renderer action that navigates to the new workflow.
3. Dispatch independent items concurrently and collect per-item results. Persist the workflow link before starting stage zero. Track creation separately from stage success. Reuse normal runner semantics for gates, latest assistant handoff, cancellation and worktree working directories.
4. Use the proposal and item IDs as a durable launch key. Repeated clicks return the linked run. Lock started items. Allow retry of failed creation only when no run exists. A stage failure belongs to the existing workflow.
5. On restart, reconcile reservations against stored runs and app-created resources. Show interrupted or uncertain launches for inspection. Never replay an uncertain launch automatically. Clean up only demonstrably unused resources created by the failed attempt. Preserve user changes.

**Exit test** — Double-click Start, force one worktree failure and restart between creation and execution. The successful project has exactly one run. The failed project can recover independently without duplicate sessions or branches.

### 6. Monitor and intervene

- Derive cards from the initial snapshot and existing `workflow.updated`, `workflow.deleted`, session and permission events. Keep one source of truth per workflow ID. Reconcile after reload. Link each card to the existing project workflow or review view. Returning to the King restores the conversation.
- Show active work on the home screen and retain results in launched cards. Answer status questions across manual and King-created runs. Distinguish a pending tool permission from a stage awaiting human approval.
- For stop and retry, show project, workflow, stage and consequence. Bind confirmation to a single action, workflow, stage and attempt. Recheck state at click time. Expire it after any relevant transition. Disambiguate names before offering a control.
- Harden the existing runner paths before exposing them. `stopWorkflow` currently cancels a turn and `runStage` accepts an index. Ensure cancellation cannot complete or auto-advance a stage. Represent stopped work explicitly, ignore late results and reject concurrent attempts. Retry only the current failed stage in its existing worktree. Explain that prior file edits remain.
- Leave human approval and tool permission decisions in the workflow view. Preserve the latest assistant response when advancing after a follow-up.

**Exit test** — Stop a manual run just before automatic advancement, retry a failed stage twice and remove a linked workflow. Verify no accidental advancement, duplicate attempt or stale action.

## Verification and release

| Layer | Evidence required |
| --- | --- |
| Storage and lifecycle | Vitest fixtures for migration, singleton persistence, selection revocation, project removal, clear during streaming, stale callbacks and restart recovery. |
| Registry and adapters | Runtime schema rejection, forged IDs, injected instructions, path and symlink escapes, expired capabilities, disabled extensions and the three-harness probe from phase 1. |
| Workflows and Git | Real temporary repositories for isolation, branch collisions, parallel dispatch, partial failure, duplicate confirmation, clean-up, cancellation, retry and handoff after a human gate. |
| Renderer and IPC | Selection synchronization, keyboard access, draft revisions, card counts, navigation, status updates and rejected stale confirmations. Regression-check ordinary chat file mentions, manual workflow creation and review views. |
| Desktop smoke test | Restart `pnpm dev` after main or preload changes. Run the acceptance scenario on all supported harnesses. Check no projects, missing CLI, duplicate project names, narrow windows, System/Light/Dark and alternate color schemes. |

Run `pnpm typecheck`, `pnpm build` and `pnpm test` before merging implementation changes. Record tested CLI versions and any restrictions. Ship the default home only after the launch and permission checks pass.

## Future extensions

Keep authorization policies separate from the existing CLI permission mode. Ship **Assisted** only. Later add **Advisor** for read-only guidance and **Autonomous** for explicitly delegated actions within user-defined limits. Add editable local preference memory separately from conversation history.

Extend the same registry and application services for skills and MCP management, project registration, stage feedback, approvals, reviews, branches, PRs, and scheduling. Each new action needs an explicit scope, confirmation policy, failure behavior and tests.
