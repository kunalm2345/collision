# Collision

Build an AI installer agent for your developer tool. Your users run one command in their codebase, sign in with your OAuth and let your install agent configure your SDK on their machine exactly how you'd do it.

Use this prompt:

> Read https://github.com/kunalm2345/collision/blob/main/SETUP.md to fork and set up github.com/kunalm2345/collision for my project.

## What is a Collision installer?

Like PostHog's wizard (`npx @posthog/wizard`), a Collision installer is a branded CLI your users run in one command inside their project (for example, `npx @acme/install`). It runs locally in their terminal and handles the full setup:

- Detects their framework, runtime, and package manager
- Opens your OAuth sign-in screen to authorize the run
- Installs your SDK and wires up initialization following their codebase conventions
- Configures environment variables without exposing secrets to the model
- Installs your MCP server into Claude Code, Codex, and Cursor
- Verifies that the build and integration pass

## Why should you use this?

- **Control the integration quality:** Define the exact prompts, skills, and docs pages the agent reads while installing so a broken integration never becomes a bad first experience.
- **Increase adoption and product discovery:** Take developers from zero to a working SDK integration in one command instead of making them read docs and copy boilerplate.
- **No BYOK friction:** Route model calls through your own gateway with your API key, allowed models, rate limits, and turn budgets.

## Batteries Included

| Feature | What it is and why |
| --- | --- |
| **Pi-based agent loop** | Local coding agent with tools and dependency-ordered task graphs (`install` -> `configure` -> `verify` -> `report`), `.env` read fences, a secret vault, and a bash allowlist. |
| **OAuth sign-in screen** | Customizable browser consent page with PKCE and OIDC so users sign in with your existing account system and get short-lived run tokens. |
| **Deterministic framework detection** | Detects ecosystem, framework, and package manager before calling the model, saving tokens and loading only matching skills. |
| **Interactive TUI** | Ink terminal UI showing a selectable plan of tasks and MCP editors before editing files, plus headless and JSON modes for CI. |
| **LLM gateway proxy** | Self-hosted Go proxy for OpenAI, Anthropic, and OpenRouter that keeps your model keys server-side with per-IP/per-user rate limits and turn budgets. |
| **MCP installers** | Connects your MCP server during setup and registers it in Claude Code, Codex, and Cursor while preserving existing editor configs. |

## Development

Requires Node.js 22.19+, pnpm 10.34.5, and Go 1.24+.

```bash
pnpm install --frozen-lockfile
pnpm build:installer
pnpm typecheck
pnpm test
(cd gateway && go test -race ./...)
```

The public npm package named `collision` is unrelated. `pnpm build:installer` bundles the local workspace packages into `dist/installer/`.

## License

MIT
