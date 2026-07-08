# COPILOT-FACTS.md

Authoritative, source-cited reference for the **build-copilot** code generator.
This generator emits **today (M1)**: `.github/skills/`, `.vscode/mcp.json`, `.github/copilot-instructions.md` + `AGENTS.md`.
**Target contract (M3, not yet emitted by `index.cjs`)**: `.github/agents/`, `.github/prompts/` — the facts below cover their format so the generator can adopt them without re-researching.

**Rule for maintainers:** Do NOT invent facts. Every line below is either `CONFIRMED` (with a raw source URL that was actually fetched) or `UNCONFIRMED` (must be validated live in VS Code before the generator relies on it). Docs are the unversioned `main` branch of `microsoft/vscode-docs` and `github/docs` (rolling, not tagged) as of 2026-07.

---

## 1. Status per fact

| # | Fact | Status | Source (raw URL) |
|---|------|--------|------------------|
| 1 | Skill frontmatter core schema: `name` (<=64 chars, lowercase/numbers/hyphens, matches parent dir), `description` (<=1024 chars) both required | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/agent-skills.md |
| 1a | Invalid chars in `name` cause the skill to **silently fail to load** | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/agent-skills.md |
| 1b | Docs-documented optional skill keys: `argument-hint`, `user-invocable`, `disable-model-invocation`, `context` (`inline` default \| `fork`) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/agent-skills.md |
| 1c | Unknown/custom skill keys are **FLAGGED (yellow-underline warning), not silently ignored, not hard-failed**. Shipped VS Code validator allowlist = `compatibility, description, license, metadata, name`. Warning text: `Attribute '<name>' is not supported in skill files. Supported: compatibility, description, license, metadata, name.` | **CONFIRMED** | https://github.com/microsoft/vscode/issues/294520 |
| 1d | Docs-vs-validator mismatch: docs document `context`/`argument-hint`/`user-invocable`/`disable-model-invocation`, but validator allowlist does NOT include them, so they (and any custom key like `origin:`) warn — yet still work at runtime for tools like Claude Code. Issue #14131's actual subject is `allowed-tools`, NOT `origin:` | **CONFIRMED** | https://github.com/microsoft/vscode-copilot-release/issues/14131 |
| 1e | Skill folder locations — project: `.github/skills`, `.claude/skills`, `.agents/skills`; personal: `~/.copilot/skills`, `~/.claude/skills`, `~/.agents/skills`; custom via `chat.agentSkillsLocations` | **CONFIRMED** | https://raw.githubusercontent.com/github/docs/main/content/copilot/concepts/agents/about-agent-skills.md |
| 2 | `.vscode/mcp.json` (workspace) + user-profile `mcp.json`. Root key = `"servers"` (object), NOT `"mcpServers"` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md |
| 2a | Optional sibling root keys: `"inputs"` (array of input-var defs) and `"sandbox"` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md |
| 2b | Input vars referenced as `${input:variable-id}` (VS Code prompts for value). Def shape: `{ "type": "promptString", "id": "...", "description": "...", "password": true }` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md |
| 2c | stdio server: `"command"` + `"args": [...]` (optional `"type": "stdio"`, `"env": {...}`). `type` inferred when `command` present | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md |
| 2d | http server: `"type": "http"` (or `"sse"`) **required** + `"url"` (optional `"headers"`, `"oauth"`) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md |
| 2e | `${workspaceFolder}` is a documented predefined var; `${env:Name}` documented but under separate "Environment variables" category (not the predefined table) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/reference/variables-reference.md |
| 3 | `.agent.md` `model:` accepts **string OR array** (prioritized fallback list, tried in order). VS Code Copilot Chat only | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-agents.md |
| 3a | Model id format = display name `Model Name (vendor)`, e.g. `GPT-5 (copilot)`, `Claude Sonnet 4.5 (copilot)` — NOT a lowercase alias like `claude-opus-4-6` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-agents.md |
| 3b | GitHub Copilot **CLI rejects** the array: `custom agent markdown frontmatter is malformed: model: Expected string, received array`. Cross-surface incompatibility, no maintainer resolution | **CONFIRMED** | https://github.com/github/copilot-cli/issues/2133 |
| 4 | Prompt files: `.prompt.md`; workspace `.github/prompts`; user-profile location; extra locations via `chat.promptFilesLocations`. Invoke via `/<name>` in Chat | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/prompt-files.md |
| 4a | Prompt frontmatter keys (current docs): `description`, `name`, `argument-hint`, `agent`, `model`, `tools`. Legacy `mode` **renamed to `agent`** (values `ask`/`agent`/`plan`/custom-agent-name) | **CONFIRMED (with correction: `mode` → `agent`)** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/prompt-files.md |
| 4b | Prompt vars: `${input:variableName}`, `${input:variableName:placeholder}`, `${selection}`. Body tool refs use `#tool:<tool-name>`. (`${file}`/`${workspaceFolder}` NOT listed for prompt files) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/prompt-files.md |
| 5 | Cross-repo user-profile install locations exist for skills, prompts, AND agents (not repo-only) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-agents.md |
| 6 | `.agent.md` (VS Code also detects plain `.md`; GitHub docs: "`.md` or `.agent.md`"). Body limit = **30,000 characters** | **CONFIRMED** | https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/custom-agents-configuration.md |
| 6a | Agent frontmatter: `description` (**required** per github/docs), `name`, `target`, `tools`, `model`, `user-invocable`, `disable-model-invocation`, `handoffs`, `mcp-servers`; also `argument-hint`, `agents`, `metadata`, `hooks` (Preview), deprecated `infer` | **CONFIRMED** | https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/custom-agents-configuration.md |
| 6b | Tool aliases (case-insensitive): `execute`, `read`, `edit`, `search`, `agent`, `web`, `todo`. MCP namespacing: `server-name/tool-name` or `server-name/*`. Built-in servers include `github`, `playwright`. Unavailable tools **silently ignored** | **CONFIRMED** | https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/custom-agents-configuration.md |
| 7 | `.github/copilot-instructions.md` — always-on, workspace-wide. Gated by `github.copilot.chat.codeGeneration.useInstructionFiles`, default `true` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-instructions.md |
| 7a | `.github/instructions/*.instructions.md` with `applyTo` glob header (e.g. `applyTo: "**/*.ts,**/*.tsx"`). Broad inclusion governed by `chat.includeApplyingInstructions` | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-instructions.md |
| 7b | `AGENTS.md` at workspace root, always-on. Setting `chat.useAgentsMdFile`, default `true` (GA in v1.105). Nested subfolder `AGENTS.md` via `chat.useNestedAgentsMdFiles` (Experimental, default `false`) | **CONFIRMED** | https://raw.githubusercontent.com/microsoft/vscode-docs/main/release-notes/v1_105.md |

---

## 2. Generator contract — exact output format per artifact type

### 2.1 Skills → `.github/skills/<skill-name>/SKILL.md`

- One directory per skill; the directory name **is** the skill `name` and MUST match the frontmatter `name` exactly.
- **Emit ONLY the universally safe keys** in frontmatter: `name` and `description`. Any other key (including docs-documented `context`/`argument-hint` and any custom `origin:`) triggers a yellow-underline warning in the shipped VS Code validator (allowlist = `compatibility, description, license, metadata, name`). It still loads/runs, but do not emit extras unless you accept the warning.
- Constraints:
  - `name`: `^[a-z0-9-]{1,64}$` — lowercase letters, numbers, hyphens only. No slashes/colons/dots/namespace prefixes. MUST match parent directory name. Invalid chars → skill **silently fails to load** (no error surfaced).
  - `description`: <= 1024 chars. Be specific about capabilities AND when-to-use (drives auto-load).

```yaml
---
name: webapp-testing            # kebab, <=64, == parent dir name
description: >-                  # <=1024 chars, capability + use-cases
  What the skill does and exactly when Copilot should load it.
---
```

- Body: the skill instructions (Markdown). No character limit documented for skill body (unlike agents' 30k).

### 2.2 MCP config → `.vscode/mcp.json`

- Root key MUST be `"servers"` (object: server-name → config). **NEVER `"mcpServers"`** (that is the Claude/other-tool shape).
- Optional sibling root keys: `"inputs"` (array of input-var defs), `"sandbox"`.
- Secrets: define an input var and reference it as `${input:<id>}`. Predefined `${workspaceFolder}`; env refs `${env:NAME}`.

```jsonc
{
  "inputs": [
    {
      "type": "promptString",
      "id": "perplexity-key",
      "description": "Perplexity API key",
      "password": true
    }
  ],
  "servers": {
    // stdio: command present → type inferred; "type":"stdio" optional
    "memory": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-memory"],
      "env": { "SOME_KEY": "${input:perplexity-key}" }
    },
    // http/sse: "type" is REQUIRED
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp"
    }
  }
}
```

- Emit `"type": "http"` (or `"sse"`) for remote servers — required. For stdio you MAY omit `"type"`.
- Input `id` is arbitrary but the `${input:<id>}` reference MUST match the `id` field character-for-character (kebab or camel both fine).

### 2.3 Custom agents → `.github/agents/<name>.agent.md`

- Extension `.agent.md` (VS Code also detects plain `.md`; `.chatmode.md` is legacy — rename to `.agent.md`).
- **Body prompt hard cap: 30,000 characters.** Generator MUST enforce this (truncate/split/error before emit).
- `description` is **required** (github/docs). Emit it always.
- `model`: **if targeting VS Code Copilot Chat only**, an array (prioritized fallback) is allowed. **If output must also load in GitHub Copilot CLI, emit a single string** — the CLI rejects arrays with `model: Expected string, received array`. Default generator policy: **single string** unless the caller explicitly opts into VS-Code-only.
- Model id = display name form `Model Name (vendor)` (e.g. `Claude Sonnet 4.5 (copilot)`), NOT a lowercase alias. Bare display names also appear in official examples.
- `tools`: aliases (case-insensitive) `execute`, `read`, `edit`, `search`, `agent`, `web`, `todo`; MCP-namespaced `server-name/tool-name` or `server-name/*`; `["*"]` = all; `[]` = none. Unavailable tools are **silently ignored** — validate per target surface.

```yaml
---
description: Reviews TypeScript PRs and proposes fixes.   # REQUIRED
name: ts-reviewer                                         # optional; filename used if omitted
target: vscode                                            # optional: vscode | github-copilot | unset=both
model: Claude Sonnet 4.5 (copilot)                        # single string (CLI-safe). Array only if VS-Code-only.
tools:
  - read
  - edit
  - search
  - github/*
user-invocable: true             # optional, default true
disable-model-invocation: false  # optional, default false
---
# Body ≤ 30,000 chars
```

- VS-Code-only extras that github/docs does NOT list: `handoffs` (array of `{label, agent, prompt, send, model}`). `mcp-servers` is oriented to the GitHub cloud-agent target. `infer` is deprecated (superseded by `user-invocable` + `disable-model-invocation`) — do not emit.

### 2.4 Prompt files → `.github/prompts/<name>.prompt.md`

- Extension `.prompt.md`; workspace folder `.github/prompts`. Invoked in Chat via `/<name>` (name defaults to filename).
- Frontmatter keys: `description`, `name`, `argument-hint`, `agent`, `model`, `tools`. **Use `agent`, NOT `mode`** (`mode` is legacy; current docs use `agent` with values `ask` / `agent` / `plan` / a custom-agent name). If `tools` are specified, default agent is `agent`.
- Variables in body: `${input:variableName}`, `${input:variableName:placeholder}`, `${selection}`. Tool refs: `#tool:<tool-name>`. `tools` supports `<server name>/*`.

```yaml
---
description: Generate a REST endpoint scaffold.
name: scaffold-endpoint          # optional; filename used if omitted
agent: agent                     # ask | agent | plan | <custom-agent-name>  (NOT `mode`)
model: GPT-5 (copilot)           # optional
tools: [read, edit, github/*]    # optional
argument-hint: <resource-name>   # optional
---
Create an endpoint for ${input:resource:e.g. orders}. Use #tool:edit.
```

### 2.5 Instructions files

- `.github/copilot-instructions.md` — single file at workspace root, always-on for all chat requests. Gated by `github.copilot.chat.codeGeneration.useInstructionFiles` (default `true`). No frontmatter required; plain Markdown.
- `.github/instructions/<topic>.instructions.md` — scoped via required `applyTo` glob header. Emit `applyTo` in frontmatter:

```yaml
---
applyTo: "**/*.ts,**/*.tsx"
---
Scoped instructions here.
```

- `AGENTS.md` — workspace-root, always-on, enabled by default (`chat.useAgentsMdFile`). Nested subfolder `AGENTS.md` only honored when `chat.useNestedAgentsMdFiles` (Experimental) is on — do not rely on nested files by default.

### 2.6 Cross-repo (user-profile) vs per-repo install targets

| Artifact | Per-repo (workspace) | Cross-repo (user profile, all workspaces) | Extra-locations setting |
|----------|----------------------|-------------------------------------------|-------------------------|
| Skills (`SKILL.md`) | `.github/skills/`, `.claude/skills/`, `.agents/skills/` | `~/.copilot/skills/`, `~/.claude/skills/`, `~/.agents/skills/` (explicit `~/`-rooted paths in docs) | `chat.agentSkillsLocations` (+ `chat.useCustomizationsInParentRepositories` for monorepos) |
| Prompts (`.prompt.md`) | `.github/prompts/` | "Your user data (VS Code profile)" — no literal path in docs; created via **Chat: New Prompt File → User** or Agent Customizations editor | `chat.promptFilesLocations` |
| Agents (`.agent.md`) | `.github/agents/` (Claude: `.claude/agents/`, plain `.md`) | `~/.copilot/agents/` or VS Code profile user-data dir | `chat.agentFilesLocations` |
| `copilot-instructions.md` / `AGENTS.md` | workspace root only | (no user-profile equivalent documented) | — |

- **Generator default = per-repo** (`.github/...`). Emit to user-profile paths ONLY when the caller explicitly requests a cross-repo/global install.
- For prompts and agents the user-profile location resolves under the active VS Code profile's user-data dir (e.g. `%APPDATA%\Code\User\...` on Windows); docs do NOT pin the literal path — do not hardcode it beyond the documented `~/.copilot/agents`.

---

## 3. Open / still-unconfirmed — validate live in VS Code before relying on it

Nothing in the input set came back as a hard `UNCONFIRMED` verdict — all six fact groups are `CONFIRMED`. The items below are **confirmed-but-fragile**: surface-specific, version-specific, or docs-vs-runtime mismatches that the generator must treat as validation gates before shipping output.

1. **Skill validator allowlist vs docs (docs-vs-runtime mismatch).** Shipped VS Code linter accepts only `compatibility, description, license, metadata, name`. Docs-documented `context`/`argument-hint`/`user-invocable`/`disable-model-invocation` currently WARN. Open bugs: #14131 (subject `allowed-tools`), #294520. Re-check whether the allowlist has been widened before emitting any key beyond `name`+`description`.

2. **`model:` array support is VS Code Copilot Chat ONLY.** GitHub Copilot CLI rejects arrays (#2133, no maintainer resolution). Before emitting an array, confirm the CLI parser has been updated; otherwise emit a single string.

3. **Model identifier strings are version-specific and drift** (e.g. `Claude Opus 4.5`, `GPT-5.2`). Validate the exact display name against the live model picker of the target VS Code build. Do not hardcode a model that may not exist on the user's tenant.

4. **Prompt `mode` → `agent` rename.** Current versioned docs use `agent`. Older VS Code builds may still accept legacy `mode` (values `ask`/`edit`/`agent`). If targeting older builds, verify which key that build parses.

5. **Nested `AGENTS.md` (`chat.useNestedAgentsMdFiles`) is Experimental, default `false`.** Do not assume subfolder AGENTS.md files are read; confirm the setting is enabled on the target install.

6. **Agent Skills surface is recent (shipped Dec 2025) / experimental.** The folder set (`.copilot`/`.claude`/`.agents`) may drift between VS Code Stable and Insiders. Validate that the target build honors the chosen skills folder.

7. **User-profile paths for prompts and agents are not pinned in docs** (described as "your user data / VS Code profile"; agents doc also names `~/.copilot/agents`). If the generator must write to a global location, resolve the actual profile user-data dir on the target machine rather than assuming a path.

8. **Setting defaults are read from the AI settings reference / release notes, not printed inline** by the docs `setting(...)` macro. Re-verify `github.copilot.chat.codeGeneration.useInstructionFiles` (=`true`), `chat.useAgentsMdFile` (=`true`), `chat.useNestedAgentsMdFiles` (=`false`) against the target build's settings registry.

9. **Docs are unversioned `main` (rolling), paths have already moved once** (`docs/copilot/customization/...` → `docs/agent-customization/...`, old paths now 404). Treat every path/key above as subject to change on the next docs push; re-fetch the raw sources before a release.

---

### Source index (all raw URLs actually fetched)

- Skills (VS Code): https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/agent-skills.md
- Skills (GitHub concept): https://raw.githubusercontent.com/github/docs/main/content/copilot/concepts/agents/about-agent-skills.md
- Skills validator warning: https://github.com/microsoft/vscode/issues/294520
- Skills `allowed-tools` warning: https://github.com/microsoft/vscode-copilot-release/issues/14131
- MCP config: https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/mcp-configuration.md
- Variables reference: https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/reference/variables-reference.md
- Custom agents (VS Code): https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-agents.md
- Custom agents config (GitHub): https://raw.githubusercontent.com/github/docs/main/content/copilot/reference/custom-agents-configuration.md
- Copilot CLI array rejection: https://github.com/github/copilot-cli/issues/2133
- Prompt files: https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/prompt-files.md
- Custom instructions: https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agent-customization/custom-instructions.md
- Release notes v1.105 (AGENTS.md GA): https://raw.githubusercontent.com/microsoft/vscode-docs/main/release-notes/v1_105.md
- AI settings reference: https://raw.githubusercontent.com/microsoft/vscode-docs/main/docs/agents/reference/ai-settings.md
