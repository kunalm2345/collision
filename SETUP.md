# Build your product’s installer agent

Read this once in a Collision fork with access to the product repository. Your job is to ship a branded CLI and a gateway the product team can host. Work in the fork. Use the product repo as evidence and a separate, disposable app as the customer project.

The customer runs one command such as `npx @acme/install` from their app. The CLI runs the Pi agent and tools locally. The team’s remote gateway handles browser sign-in and model requests. Skills are instructions inside the agent. The customer only needs Node.js 22.19+, npm and any prerequisites of the product itself.

## Trace one working integration

1. Read workspace manifests, release jobs, exports, public docs, examples and tests. Follow a real customer import or API call from installation to an observable result. In a monorepo, identify the published SDK and its supported versions. Check the package name against a working example.
2. Record the runtime, framework variants, initialization location, public and private environment variable names, account steps and a verification command. Check whether the integration already exists before installing or editing.
3. Use only product tools and MCP endpoints supported by public integration evidence. An editor config or internal release workflow alone is insufficient. If multiple SDKs are equally plausible, ask the team which one to target. Flag missing facts and leave deployment values that require the owner clearly marked.

## Customize the fork

- Set the npm name, version and single binary name in `template/package.json`. Keep the bin target `install.mjs`. For example, use `@acme/install` and `acme-install`. The entry point in `template/install.mjs` loads the packaged config and calls `createInstaller` in the customer’s working directory.
- Edit `template/collision.config.json`. Set `vendor.id`, `vendor.name`, tagline, public docs URLs and `prompts.system`. Replace the example origin and client ID as described below. Remove unsupported examples. Keep secrets and private source out of the npm package.
- Rewrite `template/skills/generic.md` with the exact install command for each supported package manager, imports, initialization code, file placement and success check. Include how to update an existing setup without duplicate initialization. Add or remove framework examples such as `nextjs.md` to match support. Each Markdown file uses frontmatter with a unique `id`, a `description` and optional `framework`, `variant` or `ecosystem` filters from project detection.
- Start with the built-in install, configure, verify and report tasks. For a different workflow set `prompts.tasks` to the complete graph. Each task needs `id`, `label` and `prompt`. Use `dependsOn` for ordering, `skills` for required skill IDs and `allowedTools` to restrict tools per task. For example, a read-only inspection task can use `["read", "find", "grep", "ls", "load_skill"]`. Keep private SDK credentials server-side. Use `check_env_keys`, `ask_user` with `secret: true` and `set_env_values` for local secrets.
- Add product tools through `mcp.servers`. For a public Streamable HTTP endpoint, an example entry is `{"id":"acme","name":"Acme","transport":"http","url":"https://mcp.acme.example/mcp","installInEditors":false}`. A tool named `docs` becomes `mcp_acme_docs`. Enable both `mcp.installIntoEditors` and the server’s `installInEditors` if customers should register it. Pass `--no-mcp-install` to skip editor changes. Keep product API and MCP authorization separate from the gateway run token.

## Connect the hosted service

1. Choose an HTTPS origin, for example `https://install.acme.example`. Set `provider.kind` to `gateway`, `provider.gatewayUrl` to that origin and `auth.type` to `oauth-pkce`. Set `auth.authorizeUrl` and `auth.tokenUrl` to the origin plus `/oauth/authorize` and `/oauth/token`. For vendor ID `acme`, use CLI client ID `acme-cli`. Keep the default loopback callback.
2. Customize `gateway/internal/login/authorize.html`. Register a confidential web client with the team’s OpenID Connect provider. Enable authorization code with S256, scopes `openid email` and verified email. Register the exact HTTPS callback at `/oauth/callback` on the chosen origin. Limit access in the identity provider to eligible customers.
3. Set `COLLISION_PUBLIC_URL`, `COLLISION_VENDOR_ID` and `COLLISION_VENDOR_NAME` to match the CLI. Configure `COLLISION_OIDC_ISSUER`, `COLLISION_OIDC_CLIENT_ID` and `COLLISION_OIDC_CLIENT_SECRET` from the web client. Store secrets in the deployment’s secret manager, including a random `COLLISION_TOKEN_SECRET` of at least 32 bytes.
4. Choose `provider.model` and supply its key on the gateway. The example uses `openai/gpt-4.1-mini` with `OPENAI_API_KEY`. Alternatives use `anthropic/` with `ANTHROPIC_API_KEY` or `openrouter/` with `OPENROUTER_API_KEY`. Set `COLLISION_ALLOWED_MODELS` to the comma-separated model IDs with the first provider prefix removed.
5. From `gateway/` run `go test -race ./...` and `go build -o bin/collision-gateway ./cmd/collision-gateway` with Go 1.24+. For containers use `docker build -t installer-gateway .`. Host one instance behind HTTPS on port 8787. Login state and run budgets live in memory. Route `/oauth/*` and `/v1/*`, preserve cookies and query strings, disable streaming response buffering and check `/healthz`. For per-client quotas behind a proxy, set `COLLISION_TRUSTED_PROXY_CIDR` to the immediate proxy network and overwrite `X-Real-IP` at that proxy.

An existing backend can instead set `COLLISION_ADMIN_KEY` on the gateway and mint run tokens server-side via `POST /v1/tokens` with admin bearer authentication and JSON fields `run_id`, `user_id`, `email` and `vendor_id`. Set `auth.gatewayExchangeUrl` to the product backend endpoint that exchanges the signed-in user’s access token for a JSON response containing `token`.

## Test and hand off

From the fork root, use pnpm 10.34.5. Replace the example path with the disposable app.

```sh
pnpm install --frozen-lockfile
pnpm build:installer
pnpm typecheck
pnpm test
node packages/cli/dist/bin.js run --config template/collision.config.json --dir ../sample-app --dry-run
npm pack ./dist/installer --dry-run
npm pack ./dist/installer
```

Inspect the package contents. From the sample app run `npx --yes --package=/absolute/path/to/acme-install-0.1.0.tgz acme-install --dry-run` using the actual archive and binary names. Check detection, matched skills and task order. Repeat without `--dry-run` against staging, sign in and verify the SDK works using the product-specific check. Run again and inspect the diff for duplicate edits. If staging is unavailable, report which steps still need a live account or service.

Give the team the package path, exact customer command, evidence for integration choices, test results and remaining configuration. Once approved for release, publish from `dist/installer/` with `npm publish --access public` and put the branded `npx` command in the product quickstart.
