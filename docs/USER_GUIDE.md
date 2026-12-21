# Akasha Code Studio — User Guide

This guide is for end users of Akasha Code Studio. It explains what Code Studio does, how to use it day-to-day, and which daemon options influence its behavior.

## Task model and chat actions

### Local autonomous application creation

Start the packaged Node launcher with a local Akasha daemon, Docker with the `node:22-bookworm` image and Ollama on port 11434. The default local model is `gpt-oss:20b`. Set `STUDIO_LOCAL_MODEL` before launching Studio to change it. Use a fresh project, automatic model selection and edit mode.

* If GPU memory is shared with another service, set `STUDIO_GPU_LAYERS` before starting Studio to request partial offload from Ollama. Leave it unset for automatic placement.
* In chat, select **Application autonome · projet vide** or prefix the brief with `/autonome `. This creates a Kanban ticket.
* In **Tâches**, open **Détail** on an available ticket and choose **Lancer en autonomie**. The engine includes the ticket description and acceptance criteria. Finish prerequisite tickets first.
* Keep the Node launcher running. The browser may be closed. Reopen the same ticket to retry an interrupted or blocked run with the saved plan and checks. Changing the brief requires a new ticket.

The local engine chooses the layout within the offline runtime constraints (Python or Node, standard libraries and SQLite). It tests the project in an isolated container, then writes passing files to the project and requests review. A failed check blocks delivery. Inspect the UI and business rules before marking the ticket done. Checkpoints under `~/.akasha-studio-runs` contain the brief, code and diagnostic output. Avoid real secrets and personal data.

The composer has a **Modèle** selector separate from the agent role. **Automatique** keeps daemon routing. An explicit choice is limited to configured models and is stored with the new task; it never rewrites an active task or the global provider configuration. The context summary distinguishes the requested route from the model reported on the last turn. If the daemon is too old, update it or use ordinary chat with automatic routing.

Type `/` to choose a workflow. Use Arrow Down to enter the list, arrows to select, Enter to choose and Escape to dismiss:

- `/debug <symptom>` asks the agent to reproduce, diagnose, fix and verify a problem.
- `/audit <scope>` starts a technically restricted audit: no file mutations, shell commands or delegation.
- `/test <scope>` asks the agent to inspect the project scripts, select checks and report their actual results.
- `/goal <objective>` opens verification and budget controls. Choose an expected file or a command as a JSON argument list, such as `["npm", "run", "test"]`. Review commands before sending: project scripts can have effects.

An objective continues after failed mechanical verification until its criterion passes, it is blocked, or a cycle, time or token limit is reached. The goal panel shows progress and pause/resume/stop controls. A file-presence criterion verifies presence only; choose a meaningful test command for functional correctness. Resume preserves recorded effects and requires renewed decisions for interrupted approvals.

On failure, **Préparer une nouvelle demande** only copies the prompt. Inspect partial files and the recovery ledger before submitting a new task, which may repeat effects. **Reprendre le suivi** reconnects the display to an existing task; it does not launch a replacement task.

## 1) What Code Studio Is

Akasha Code Studio is a web UI that works with the Akasha daemon.  
You use it to:

- create and manage isolated studio projects,
- ask coding agents to implement changes,
- edit files directly,
- run preview/build workflows,
- manage Git evolution branches,
- monitor task progress and operator-level runtime signals.

Code Studio itself is the interface. The daemon executes the actual operations and orchestrates agents.

## 2) Architecture in Practice

At runtime, you have:

- **Code Studio UI** at `http://127.0.0.1:5178` (default dev),
- **Akasha daemon API** at `http://127.0.0.1:3876` (default),
- **Project workspaces** under the daemon data directory (`studio-projects/<UUID>`).

The UI sends requests to `/api/*` and the daemon performs file, git, task, preview, and build operations.

## 3) Prerequisites

Before using Code Studio:

- Akasha daemon must be running and reachable.
- Node.js 22.12+, 24.x, or 26+ is required by the published package and recommended for frontend development workflows.
- Git should be installed if you use evolutions and merges.
- For project preview/build commands, required toolchains must exist on your machine.

## 4) Start Code Studio

From `akasha-code-studio`:

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5178`.

The small connection indicator in the header reports the daemon status through its tooltip and accessible label. An offline daemon also displays a reconnect action.

## 5) Core UI Areas

### Workspace and Tools

Code Studio opens on **Discussion**. The sidebar provides **Discussion**, **Fichiers**, **Aperçu**, and **Tâches**. Expand **Plus d’outils** for the dashboard, settings, branches, design, plan, cockpit, documentation, and agent capabilities.

On mobile, the bottom navigation switches between **Discussion / Fichiers / Aperçu**. The menu button opens the other destinations. Only one work area is visible at a time. The file tree collapses after opening a file; expand **Fichiers du projet** to choose another. Search and diagnostics are under **Recherche et diagnostics**.

The project name in the header opens the project chooser. **Outils du projet** (sliders icon) opens the index, Git status and the following menus:

- **Project**
  - Create/load a project.
  - Rename display name.
  - Save technical stack and policy/session notes.
- **Evolutions Git**
  - Create/select evolution branches.
- **Import & build**
  - Clone repository into project workspace.
  - Run build command.
  - Merge or abandon selected evolution.
- **Agent / actions**
  - Trigger plan/design regeneration helpers.
  - Show agent capabilities matrix.

### Center Tabs

- **Dashboard**: delivery path from request to merge, with the active task and the next action. With no project selected, the path stays visible and asks you to create or load one.
- **Kanban**: tickets, review, and follow-up.
- **Settings**: stack, agents, and acceptance criteria.
- **Editor**: file tree + Monaco editor, with several open files, quick open, and project search. Syntax markers come from Monaco; no language server is configured.
- **Preview**: static HTML preview or live dev server preview.
- **Plan**: edit/preview `CODE_STUDIO_PLAN.md`.
- **Design**: edit/preview `DESIGN.md`, diagnostics, exports.
- **Logs serveur**: backend/runtime logs view.
- **Branches**: Git branches and evolutions.
- **Cockpit**: operational panel (scheduler/task runs/process watch/tools/MCP/lifecycle) plus swarm worktree isolation when the daemon flag is enabled.
- **Documentation**: integrated user guide (this document).
- **Agents**: capability matrix.

### Chat Area

- Send prompts to coding agents.
- Follow task progress.
- Open task details/events.
- Use suggested action chips.

## 6) Typical Daily Workflow

1. Create or load a project from **Project**.
2. (Optional) Set the project technical stack in **Project**.
3. If needed, clone a repo in **Import & build**.
4. Start an evolution branch in **Evolutions Git**.
5. Expand **Contexte et permissions** above the composer (files, criteria, design, index, agent, permissions). Remove optional context before sending. Secret-looking values are masked in that summary. The agent selector is beside **Options**; model handoff controls are inside those options.
6. Send a task in chat (implementation/refactor/fix) and follow it from the dashboard step **Follow**.
7. Review the task panel (diff, checks, branch). Dry-run does not write files.
8. Validate in **Preview** and run build in **Import & build**.
9. Merge the evolution from **Branches** when validated.

Forks stay beside the conversation: opening another branch shows its transcript without replacing the one you are reading.

## 7) Projects and Files

### Project Creation

When a project is created, the daemon initializes the studio workspace and metadata.  
A local git repository is also initialized with a primary branch (`main`, fallback rules if needed).

### File Editing

- Open files from the tree in **Editor**.
- Save changes with the save action.
- Binary files are not edited as text.
- Paths are enforced by daemon safety checks (no path traversal outside project root).

## 8) Agents, Tasks, and Human Input

### Sending a Task

You write instructions in chat and send them. The daemon returns a `task_id`.

### Task Tracking

You can inspect:

- progress updates,
- grouped task events (sub-agents, tool calls, messages),
- final status and failure details.

### Human-in-the-loop

Some tasks can pause and request user input (`waiting_user_input`).  
When prompted, reply in the dedicated input area to let the task continue.

## 9) Preview and Build

### Preview

In **Preview**:

- You can start a dev server preview (daemon runs `npm run dev` with localhost host/port).
- You can stop the preview server.
- You can inspect preview logs.
- For plain HTML files, static iframe preview is available even without live dev mode.

### Build

In **Import & build**, set command (for example `npm run build`) and execute.  
The daemon runs the command in the project root and returns stdout/stderr and exit status.

## 10) Evolutions and Git

Use **Evolutions Git** to isolate work in dedicated branches.

- Create branch for one feature/fix.
- Send agent tasks while that evolution is selected.
- Merge into main branch when ready.
- Abandon evolution if discarded.

This keeps iterations cleaner and safer.

## 11) Daemon Options and Parameters

This section lists the most useful daemon-side options for Code Studio users and operators.

### 11.1 Daemon Runtime Options

- `AKASHA_PORT`
  - Controls daemon HTTP port (default: `3876`).
  - If changed, Code Studio must target that port.
- `AKASHA_STUDIO_MAX_PARALLEL_OPS`
  - Limits concurrent studio operations.
  - Useful to prevent CPU/disk saturation on busy hosts.
- `AKASHA_STUDIO_CODE_RAG_DISABLED`
  - When set to `1`, `true`, `yes`, or `on`, the daemon **does not** prepend indexed code excerpts to studio LLM prompts.
  - If unset (default) or any other value, Code RAG prefix injection stays **enabled**.

### 11.2 Code Studio Frontend Daemon Target

- `VITE_DAEMON_URL` (Code Studio frontend env)
  - Sets the daemon base URL used by Vite proxy.
  - Default behavior targets `http://127.0.0.1:3876`.

### 11.3 `POST /api/message` Studio Parameters

When Code Studio sends a task, these fields can be passed to influence daemon behavior:

- `studio_project_id` (`string`, UUID)
  - Binds task context to one studio project root.
- `studio_assigned_agent` (`string`)
  - Preferred studio sub-agent role.
- `studio_evolution_branch` (`string`)
  - Explicit git branch context for the task.
- `studio_evolution_id` (`string`)
  - Evolution identifier resolved by daemon metadata.
- `studio_design_hint` (`string`)
  - Compact design guidance.
- `studio_design_doc` (`string`)
  - Full/partial `DESIGN.md` context.

### 11.4 Build Endpoint Parameters

`POST /api/studio/projects/:id/build`

- `argv` (`string[]`) — command and args to execute.
- `timeout_sec` (`number`, optional) — command timeout.

### 11.5 Preview Endpoint Parameters

`POST /api/studio/projects/:id/preview/start`

- `force_install` (`boolean`, optional) — force dependency install before start.
- `port` (`number`, optional) — request preview port.

`POST /api/studio/projects/:id/preview/install`

- `force` (`boolean`, optional) — force install even if dependencies are already present.

**Agent `browser` and local preview:** To let the Akasha daemon navigate the running dev server, enable `browser` in `tools_policy.yaml`, install Playwright for `scripts/playwright-runner`, and allow `127.0.0.1` / `localhost` in `browser_allowed_domains`. Use a vision-capable model in `llm_router.yaml` if the agent should interpret `browser screenshot` output on the next turn. See `docs/CODE_STUDIO_SPEC.md` (subsection “Aperçu local et outil browser”).

### 11.6 Project Metadata Verification Options

Project metadata (read/write via `PATCH /api/studio/projects/:id`) supports:

- `verify_skip` (`boolean`)
  - Disable post-task verification.
- `verify_argv` (`string[] | null`)
  - Custom verification command.
- `verify_timeout_sec` (`number | null`)
  - Timeout for verification command.

These options control automatic post-task validation behavior for Code Studio tasks.

## 12) Troubleshooting

### Daemon appears down

- Check daemon process is running.
- Verify daemon port (`AKASHA_PORT`) and frontend target (`VITE_DAEMON_URL`).
- Confirm local firewall/network rules are not blocking localhost.

### Preview cannot start

- Ensure project has `package.json` if using live preview.
- Check install/start logs in Preview tab.
- Ensure requested preview port is free.

### Build fails

- Read stderr/stdout in build output.
- Verify dependencies/toolchains in your local environment.
- Try command manually in project root to confirm reproducibility.

### Task stuck waiting for user input

- Look for the human input prompt in chat/task area.
- Provide a response to continue execution.

### Merge fails

- Likely branch conflict or git state issue.
- Re-open evolution, inspect git status/worktree indicators, and resolve conflicts before retry.

## 13) Security and Safety Notes

- Studio file operations are constrained to project root by daemon checks.
- Builds request container execution by default. Running on the host requires an explicit backend option; preview servers and dependency installation still run on the host.
- Treat dependencies and scripts as untrusted unless reviewed.

## 14) Quick Reference

- Start UI: `npm run dev`
- Default UI URL: `http://127.0.0.1:5178`
- Default daemon URL: `http://127.0.0.1:3876`
- Main task endpoint: `POST /api/message`
- Main project endpoints: `/api/studio/projects/*`

---

If you are onboarding a new teammate, start with sections **5**, **6**, and **11** first.

## 15) Loading, empty and recovery states

Connection failures offer **Reconnexion** while keeping local drafts. Project, file, index, preview and build panels show their own loading/error state with a recovery action. A failed send keeps the message in the composer. A failed build shows its exit status and a retry button.

Project search examines all listed text candidates, with up to four concurrent reads. It uses unsaved buffers when available, reports unreadable files, and displays at most 40 matching lines.

The send context is expandable above the composer. It shows the requested agent, the last observed model, permissions, file references and optional context. Model handoff fields are preferences until the server confirms their use.

On narrow windows, the adaptive view displays the workspace. Use **Plein chat** to switch to the conversation, or the sidebar to return to a workspace view.

Worker integration is available only after the worker has finished and you have explicitly acknowledged the review of its isolated directory. Inspect changed and untracked files before choosing **Intégrer**. The root task diff does not cover every child worktree.
