# Set up Collision for your project

Read this once in a fork of `kunalm2345/collision` alongside your product repository (for example, `../my-product`). Your goal is to customize the fork so you can publish a branded npm CLI (such as `npx @acme/install`) and host its Go gateway.

Look at `template/` for a working starter and ideas for config, skills, and CLI wiring. `pnpm build:installer` bundles `packages/` and `template/` into `dist/installer/`.

## Prerequisites

- **Local tooling:** Node.js 22.19+, pnpm 10.34.5, npm, and Go 1.24+.
- **Checkouts:** A fork of `kunalm2345/collision` and access to your product repository.
- **To deploy:**
  - An HTTPS origin for the gateway (for example, `https://install.acme.com`).
  - A confidential OpenID Connect (OIDC) web client (or an existing backend that mints tokens with `COLLISION_ADMIN_KEY`).
  - An upstream LLM API key (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENROUTER_API_KEY`).
  - An npm scope/package name to publish the installer CLI.

## Step 1: Inspect the product repository

Before editing the fork, read the product repo's manifests, exports, docs, examples, and tests to gather verified facts:

1. **Published SDK:** Exact package name(s), supported runtimes/versions, and install commands. Ignore private workspace roots and internal demo apps.
2. **Integration pattern:** Supported frameworks, exact imports, initialization code, file placement, and how to update an existing setup without duplicates.
3. **Configuration and verification:** Required environment variable names (never commit real secrets), any account/project steps, and a concrete command or check that proves the integration works.
4. **Public MCP (optional):** Only include an MCP server if the product ships a public integration MCP endpoint.

## Step 2: Files to change

| File | What to change |
| --- | --- |
| `template/package.json` | Set `name` (e.g. `@acme/install`), `version`, and one `bin` entry pointing to `install.mjs` (e.g. `"acme-install": "install.mjs"`). |
| `template/collision.config.json` | Replace placeholder vendor metadata, OAuth URLs, gateway URL, model, system prompt, optional task graph, and MCP servers. See details below. |
| `template/skills/generic.md` | Rewrite with your SDK's install commands, imports, initialization, env handling, idempotency rules, and verification command. |
| `template/skills/nextjs.md` | Update for Next.js (or replace/add framework files in `template/skills/*.md` to match the frameworks you support). |
| `gateway/internal/login/authorize.html` | Update branding, copy, and styles on the OAuth consent page. |
| `template/install.mjs` | Optional. Only edit if you need extra CLI flags; by default it loads `collision.config.json` and runs `createInstaller(config)`. |

### `template/collision.config.json` fields

- `vendor`: Set `id` (lowercase slug, e.g. `acme`), `name`, `tagline`, `docsUrl`, and `llmsTxtUrl`.
- `auth`: Set `type` to `"oauth-pkce"`, `clientId` to `"<vendor.id>-cli"`, `authorizeUrl` to `"https://<origin>/oauth/authorize"`, and `tokenUrl` to `"https://<origin>/oauth/token"`. Keep the default loopback callback.
- `provider`: Set `kind` to `"gateway"`, `gatewayUrl` to `"https://<origin>"`, and `model` to `"openai/gpt-4.1-mini"`, `"anthropic/claude-sonnet-4-5"`, or `"openrouter/<model>"`.
- `prompts`: Set `system` and `extraRules`. To customize the default `install` -> `configure` -> `verify` -> `report` task graph, set `prompts.tasks` with `id`, `label`, `prompt`, `dependsOn`, `skills`, and optional `allowedTools`.
- `mcp`: Add public Streamable HTTP servers under `servers` (`id`, `name`, `transport: "http"`, `url`, `installInEditors`). Set `installIntoEditors: true` to register into Claude Code, Codex, and Cursor after setup.

### `template/skills/*.md` frontmatter

Each Markdown file in `template/skills/` uses frontmatter with a unique `id`, a `description`, and optional filters from project detection (`framework`, `variant`, `ecosystem`):

```markdown
---
id: nextjs-setup
description: Install and initialize Acme in a Next.js app
framework: nextjs
---
```

In skill instructions, use `check_env_keys`, `ask_user` (with `secret: true`), and `set_env_values` for local credentials so secrets never enter model context.

## Step 3: Configure and deploy the Go gateway

1. **Register an OIDC web client** with your identity provider:
   - Type: confidential web client
   - Flow: authorization code with PKCE `S256`
   - Scopes: `openid email` (require verified email)
   - Redirect URI: `<COLLISION_PUBLIC_URL>/oauth/callback`

2. **Set gateway environment variables** in your deployment secret manager:

| Variable | Value |
| --- | --- |
| `COLLISION_PUBLIC_URL` | Public HTTPS origin matching `provider.gatewayUrl` (no trailing slash) |
| `COLLISION_VENDOR_ID` | Matches `vendor.id` in `collision.config.json` |
| `COLLISION_VENDOR_NAME` | Matches `vendor.name` (shown on the OAuth page) |
| `COLLISION_OIDC_ISSUER` | OIDC issuer HTTPS URL |
| `COLLISION_OIDC_CLIENT_ID` | OIDC web client ID |
| `COLLISION_OIDC_CLIENT_SECRET` | OIDC web client secret |
| `COLLISION_TOKEN_SECRET` | Random signing secret (at least 32 bytes) |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `OPENROUTER_API_KEY` | Upstream key matching `provider.model` |
| `COLLISION_ALLOWED_MODELS` | Comma-separated model IDs without the first provider prefix (e.g. `gpt-4.1-mini`) |
| `COLLISION_TRUSTED_PROXY_CIDR` | Immediate reverse proxy CIDR when behind a proxy (overwrite `X-Real-IP` at that proxy) |
| `COLLISION_ADMIN_KEY` | Optional. Enables backend token minting via `POST /v1/tokens` (pair with `auth.gatewayExchangeUrl`) |

3. **Build and deploy:**

```bash
cd gateway
go test -race ./...
go build -o bin/collision-gateway ./cmd/collision-gateway
# Or build the container:
docker build -t installer-gateway .
```

Run one instance behind HTTPS on port `8787` (login state and turn budgets live in memory). Route `/oauth/*` and `/v1/*`, preserve cookies and query strings, disable streaming response buffering, and check `/healthz`.

## Step 4: Build, test, and publish

Run from the fork root against a disposable sample app (for example, `../sample-app`):

```bash
pnpm install --frozen-lockfile
pnpm build:installer
pnpm typecheck
pnpm test
node packages/cli/dist/bin.js run --config template/collision.config.json --dir ../sample-app --dry-run
npm pack ./dist/installer --dry-run
npm pack ./dist/installer
```

Test the packed tarball from the sample app:

```bash
npx --yes --package=/absolute/path/to/acme-install-0.1.0.tgz acme-install --dry-run
```

1. Verify framework detection, matched skills, and task order in the dry run.
2. Run without `--dry-run` against staging, sign in, and confirm the SDK integration passes its verification check.
3. Run a second time and check `git diff` to confirm no duplicate edits.
4. Publish from `dist/installer/` when ready:

```bash
(cd dist/installer && npm publish --access public)
```
