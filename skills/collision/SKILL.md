---
name: collision
description: Create or update a customer-facing integration skill from the SDK, source, examples and tests in a vendor repository. Use when a maintainer wants coding agents to install their product in other projects.
---

# Author an integration skill

You are working in the **vendor repository**. Your deliverable is a portable skill that a customer's coding agent will follow in a **different repository**. Make the integration decisions using the code you can read. Leave the vendor app, infrastructure and customer accounts alone.

## Establish what customers use

1. Inspect the repository layout, workspace definitions, package manifests, release jobs and public exports. Locate the installable package or published API. A private workspace root, demo app or build package is usually a poor choice. Trace at least one example import or API call back to its implementation.
2. Read the relevant quickstart, examples, tests, config schemas and sample environment files. Follow the path from installation through initialization to an observable success signal. Record exact commands, import names, supported versions, runtime boundaries and required settings. Prefer current exports and passing examples when docs disagree.
3. Distinguish customer setup from maintainer tooling. Include an MCP endpoint, login step, workspace selection or credential setup only when the product's public integration requires it. An editor config alone is insufficient evidence. Use environment variable **names** and placeholders. Keep credentials, internal runbooks and private source out of the skill and remote tool inputs.
4. If there are several SDKs, use the user's stated target or make separate skills for materially different integrations. Use conditional steps for framework variants of the same SDK. Resolve ambiguities from the repo first. If a required fact is missing, identify the specific gap to the maintainer and leave that path unverified. Never invent an endpoint, command or success result.

## Write the customer skill

Create or update `skills/<name>/SKILL.md`, using a short lowercase kebab-case name such as `integrate-beacon`. Preserve relevant hand-written guidance on updates and keep unrelated files intact. The file must stand on its own without the vendor checkout. Use YAML frontmatter with `name` equal to the directory name and a one-sentence `description` that names the product and when to use the skill.

Write instructions directly to the coding agent in the **customer's project**. Include these sections with product-specific details:

- **Inspect the app.** Identify the right workspace, framework, runtime, package manager and existing integration. Explain when to skip or update an existing setup.
- **Install.** Give the supported public package, version constraints and commands appropriate for the customer's tooling. For an HTTP-only integration, describe the client or protocol prerequisites.
- **Integrate.** Give the smallest working code example with exact imports, initialization and where it belongs. Cover configuration and any manual account steps supported by the evidence. Keep private keys on the server. Reuse existing conventions and avoid duplicate initialization.
- **Verify.** Give a concrete command or test and the expected product-specific outcome. Include a local check if accounts or external services are optional. Distinguish tested results from steps still requiring a user account.

When using the Collision MCP server, call `build_integration_skill` with the public instructions for those sections and write the returned Markdown to the indicated path. Otherwise write the file directly. Add public reference links where helpful. Keep a separate evidence summary for the maintainer with the vendor files that support each decision.

## Check the handoff

Read the result from the perspective of an agent with only the customer repo and this skill. Check that every instruction works outside the vendor workspace. In a disposable consumer project, try the documented setup and verification using local packages or test fixtures where possible. Check that a second run avoids duplicates. Report what you actually ran, the generated path, evidence and any unresolved steps. Leave publication to the maintainer.
