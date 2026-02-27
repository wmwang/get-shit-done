# GSD for Cline — Guide

GSD (Get Shit Done) brings spec-driven, context-engineered development workflows to [Cline](https://github.com/cline/cline), the VS Code AI coding assistant.

---

## Table of Contents

- [Installation](#installation)
- [How It Works in Cline](#how-it-works-in-cline)
- [Command Reference](#command-reference)
- [Workflow](#workflow)
- [Key Differences from Claude Code](#key-differences-from-claude-code)
- [Troubleshooting](#troubleshooting)

---

## Installation

```bash
npx get-shit-done-cc --cline --global
```

Or interactively:

```bash
npx get-shit-done-cc
# Choose option 5 (Cline), then choose Global or Local
```

### What Gets Installed

| Location | Contents |
|----------|----------|
| `~/Documents/Cline/Workflows/` | GSD workflow files (`gsd-*.md`) |
| `~/Documents/Cline/get-shit-done/` | GSD reference documentation and agents |

### Local Install (Project-Only)

```bash
npx get-shit-done-cc --cline --local
```

Installs to the current project. Reference docs go to `.gsd/` (not inside `.clinerules/`) to prevent Cline from auto-loading them as persistent rules on every conversation:

| Location | Contents |
|----------|----------|
| `.clinerules/workflows/` | GSD workflow files (`gsd-*.md`) |
| `.gsd/get-shit-done/` | GSD reference documentation |

### Uninstalling

```bash
# Global
npx get-shit-done-cc --cline --global --uninstall

# Local (current project)
npx get-shit-done-cc --cline --local --uninstall
```

---

## How It Works in Cline

### Invoking Commands

Cline workflows are invoked using the `/` prefix followed by the workflow filename (without `.md`).

GSD uses a flat `gsd-` naming convention:

| Claude Code | Cline |
|-------------|-------|
| `/gsd:new-project` | `/gsd-new-project` |
| `/gsd:plan-phase 2` | `/gsd-plan-phase 2` |
| `/gsd:execute-phase 1` | `/gsd-execute-phase 1` |
| `/gsd:help` | `/gsd-help` |

Type `/gsd-` in the Cline chat box to see all available workflows via autocomplete.

### Where Workflows Live

After a global install, workflows are stored at:

```
~/Documents/Cline/
├── Workflows/
│   ├── gsd-new-project.md
│   ├── gsd-plan-phase.md
│   ├── gsd-execute-phase.md
│   └── ... (all GSD commands)
└── get-shit-done/
    ├── AGENTS.md
    ├── CHANGELOG.md
    └── ... (reference documentation)
```

Cline automatically discovers all `.md` files in `~/Documents/Cline/Workflows/` as slash commands.

### Passing Arguments

Pass arguments the same way as in any Cline command — type them after the workflow name:

```
/gsd-plan-phase 2
/gsd-execute-phase 1
/gsd-discuss-phase 3
/gsd-set-profile budget
/gsd-quick Add a dark mode toggle to settings
```

---

## Command Reference

### Core Workflow

| Command | What it does |
|---------|--------------|
| `/gsd-new-project` | Full init: questions → research → requirements → roadmap |
| `/gsd-discuss-phase [N]` | Capture implementation decisions before planning |
| `/gsd-plan-phase [N]` | Research + plan + verify for a phase |
| `/gsd-execute-phase <N>` | Execute all plans, verify when complete |
| `/gsd-verify-work [N]` | Manual user acceptance testing |
| `/gsd-audit-milestone` | Verify milestone achieved its definition of done |
| `/gsd-complete-milestone` | Archive milestone, tag release |
| `/gsd-new-milestone [name]` | Start next version cycle |

### Navigation

| Command | What it does |
|---------|--------------|
| `/gsd-progress` | Where am I? What's next? |
| `/gsd-help` | Show all commands |
| `/gsd-update` | Update GSD with changelog preview |
| `/gsd-join-discord` | Join the GSD Discord community |
| `/gsd-resume-work` | Restore context from last session |
| `/gsd-pause-work` | Create handoff when stopping mid-phase |

### Brownfield

| Command | What it does |
|---------|--------------|
| `/gsd-map-codebase` | Analyze existing codebase before new-project |

### Phase Management

| Command | What it does |
|---------|--------------|
| `/gsd-add-phase` | Append phase to roadmap |
| `/gsd-insert-phase [N]` | Insert urgent work between phases |
| `/gsd-remove-phase [N]` | Remove future phase, renumber |
| `/gsd-list-phase-assumptions [N]` | Preview Claude's intended approach |
| `/gsd-plan-milestone-gaps` | Create phases to close gaps from audit |

### Utilities

| Command | What it does |
|---------|--------------|
| `/gsd-settings` | Configure model profile and workflow agents |
| `/gsd-set-profile <profile>` | Switch model profile (quality/balanced/budget) |
| `/gsd-add-todo [desc]` | Capture idea for later |
| `/gsd-check-todos` | List pending todos |
| `/gsd-debug [desc]` | Systematic debugging with persistent state |
| `/gsd-quick [desc]` | Execute ad-hoc task with GSD guarantees |
| `/gsd-health [--repair]` | Validate `.planning/` integrity |

---

## Workflow

GSD in Cline follows the same core loop as Claude Code. Start with `/gsd-new-project` and follow the prompts.

### 1. Initialize

```
/gsd-new-project
```

GSD asks questions about your project, researches the domain, extracts requirements, and produces a roadmap. You approve it before any code is written.

**Creates:** `PROJECT.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`

### 2. Discuss Phase (optional but recommended)

```
/gsd-discuss-phase 1
```

Captures your preferences for how the phase should be implemented — layout choices, API conventions, error handling style, etc. The output feeds directly into planning.

**Creates:** `1-CONTEXT.md`

### 3. Plan Phase

```
/gsd-plan-phase 1
```

Researches implementation approaches, creates atomic task plans, and verifies them against your requirements before execution.

**Creates:** `1-RESEARCH.md`, `1-1-PLAN.md`, `1-2-PLAN.md`, ...

### 4. Execute Phase

```
/gsd-execute-phase 1
```

Runs all plans, commits each task with an atomic git commit, then verifies the phase delivered what was promised.

**Creates:** `1-1-SUMMARY.md`, `1-VERIFICATION.md`

### 5. Verify

```
/gsd-verify-work 1
```

Walks you through each deliverable. If something is wrong, GSD diagnoses it and creates fix plans ready for immediate re-execution.

### 6. Repeat

```
/gsd-discuss-phase 2
/gsd-plan-phase 2
/gsd-execute-phase 2
/gsd-verify-work 2
...
/gsd-complete-milestone
```

---

## Key Differences from Claude Code

### What works the same

- All GSD commands and their outputs (`.planning/` directory, `PROJECT.md`, `ROADMAP.md`, etc.)
- The full workflow: new-project → discuss → plan → execute → verify → complete-milestone
- Git integration (atomic commits per task)
- Configuration via `/gsd-settings` and `.planning/config.json`
- Quick mode for ad-hoc tasks

### What's different

| Feature | Claude Code | Cline |
|---------|-------------|-------|
| Command prefix | `/gsd:new-project` | `/gsd-new-project` |
| Install location | `~/.claude/commands/gsd/` | `~/Documents/Cline/Workflows/` |
| Local install | `.claude/commands/gsd/` | `.clinerules/workflows/` |
| Statusline | Context window % shown in status bar | Not available |
| Update check hook | Runs automatically on session start | Not available |
| Context monitor hook | Warns when context window fills | Not available |
| Multi-agent orchestration | Native `Task()` tool spawns subagents | Cline handles instructions directly |

### Multi-agent orchestration note

GSD is designed around Claude Code's `Task` tool, which spawns parallel subagents with fresh 200K context windows. Cline doesn't have an equivalent native mechanism.

In practice, Cline's Claude model follows the same workflow instructions and produces the same outputs — it just works sequentially rather than in parallel. For most projects, this difference is not noticeable. For very large phases with many independent plans, execution may take longer.

> [!TIP]
> Cline's optional subagents feature (Settings → Features → Agent → Subagents) can help with research-heavy phases. Enable it before running `/gsd-plan-phase` on complex phases.

---

## Troubleshooting

**Workflows not appearing after install?**

Restart VS Code or reload the Cline extension to pick up the new workflow files.

**Verify installed workflows exist:**
```bash
ls ~/Documents/Cline/Workflows/ | grep gsd-
```

For local installs:
```bash
ls .clinerules/workflows/ | grep gsd-
```

**Commands not working as expected?**

Run `/gsd-help` inside Cline to verify the installation is functional.

Re-install to update to the latest version:
```bash
npx get-shit-done-cc@latest --cline --global
```

**Custom install location?**

Use `--config-dir` to specify a non-default base directory:
```bash
npx get-shit-done-cc --cline --global --config-dir ~/my-cline-config
# Workflows install to ~/my-cline-config/Workflows/
```

---

For the full command reference and configuration options, see the [User Guide](USER-GUIDE.md).

Join the community: **https://discord.gg/gsd**
