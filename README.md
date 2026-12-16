# Collision

Build an AI installer for your developer tool. Your customers run one command in their project, sign in with your service and let your agent install, configure and verify your SDK.

**[Build your installer with SETUP.md](./SETUP.md)** · [Start from the template](./template/) · [Customize sign-in](./gateway/internal/login/authorize.html)

Fork Collision and open it alongside your product repo. Give your coding agent this prompt once, replacing the path with your product checkout.

> Read SETUP.md in this fork. Inspect ../my-product to see how customers use our SDK. Customize the installer, skills, tools, MCP connections, OAuth page and gateway. Test the packaged agent in a separate app and show me what I need to host and publish.

## What you ship

For example, if you publish the installer as `@acme/install`, your customer runs this from their app.

```sh
npx @acme/install
```

The CLI detects the framework and package manager locally. It opens your hosted sign-in page, then runs a Pi agent in the terminal. The agent uses your bundled instructions and tools to edit the app and run checks. Model requests, including relevant code and tool output, go through your gateway. Your model key stays on the server.

| You customize | Collision provides |
| --- | --- |
| npm name, branding, SDK setup and verification | [CLI template](./template/), [terminal UI](./packages/tui/) and [project detection](./packages/detect/) |
| Tasks, skills, docs and MCP tools | [Pi agent, task graph and tool controls](./packages/core/) |
| Login provider, domain, model and limits | [Go gateway](./gateway/) with a branded OAuth page, PKCE, short-lived tokens and streaming for OpenAI, Anthropic and OpenRouter |

## Try the template

Use Node.js 22.19+ and pnpm 10.34.5. A dry run with the bundled example skills works offline after installation.

```bash
pnpm install --frozen-lockfile
pnpm build:installer
node packages/cli/dist/bin.js run --config ./template/collision.config.json --dir . --dry-run
```

For an interactive install, omit `--dry-run`. Review project tasks and MCP editor targets before signing in. Claude Code and VS Code settings apply to this project. Cursor and Codex settings apply to your account on this machine. Use ↑/↓ to move and Space to toggle a task or editor. Selecting a task includes its prerequisites. Press Enter to install or Esc to cancel.

## Running the Go Gateway

Use Go 1.24+ and follow [the gateway setup](./SETUP.md#connect-the-hosted-service) to configure your domain, identity provider and model. Launch it from `gateway/` with `go run ./cmd/collision-gateway`.

## Development

Run `pnpm typecheck` and `pnpm test` at the root and `go test -race ./...` in `gateway/`. The npm package named `collision` belongs to another project. This build bundles the local workspaces into your installer.

## License

MIT
