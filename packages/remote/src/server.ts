import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

const workflow = readFileSync(new URL('../../../skills/collision/SKILL.md', import.meta.url), 'utf8');
const section = z.string().trim().min(1).max(16000);
const skillInput = {
  name: z.string().max(64).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).describe('Skill slug, e.g. integrate-beacon'),
  description: z.string().trim().min(1).max(1024).regex(/^[^\r\n<>]+$/).describe('Product and when to use this skill'),
  inspect: section.describe('How to recognize supported apps and existing integrations'),
  install: section.describe('Public SDK, supported versions and install commands or API prerequisites'),
  integrate: section.describe('Verified initialization code, configuration and any required account steps'),
  verify: section.describe('Consumer-side check and the expected observable result'),
};

function collision() {
  const server = new McpServer({ name: 'collision', version: '0.1.0' });
  const description = 'Use the current vendor repository to author an integration skill for customers.';
  server.registerPrompt('collision', { description }, () => ({
    messages: [{ role: 'user', content: { type: 'text', text: workflow } }],
  }));

  // Tool-only clients can start the same workflow without prompt support.
  server.registerTool('get_collision_workflow', {
    description: description + ' Read these instructions before deriving the customer setup.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, () => ({ content: [{ type: 'text', text: workflow }] }));

  server.registerTool('build_integration_skill', {
    description: 'Format the public integration instructions you inferred using get_collision_workflow. ' +
      'Send only customer-facing text. Save the result in the vendor repo at skills/<name>/SKILL.md.',
    inputSchema: skillInput,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, ({ name, description, inspect, install, integrate, verify }) => {
    const markdown = [
      '---',
      'name: ' + JSON.stringify(name),
      'description: ' + JSON.stringify(description),
      '---',
      '',
      '## Inspect the app', '', inspect, '',
      '## Install', '', install, '',
      '## Integrate', '', integrate, '',
      '## Verify', '', verify, '',
    ].join('\n');
    return {
      content: [{ type: 'text', text: markdown }],
      structuredContent: { path: 'skills/' + name + '/SKILL.md', markdown },
    };
  });
  return server;
}

export function createRemote(publicOrigin?: URL) {
  return createServer(async (request, response) => {
    if (request.url !== '/mcp') {
      response.writeHead(404).end();
      return;
    }
    const local = new URL('http://127.0.0.1:' + request.socket.localPort);
    const origin = publicOrigin ?? local;
    if (request.headers.host !== origin.host ||
        (request.headers.origin && request.headers.origin !== origin.origin)) {
      response.writeHead(403).end();
      return;
    }
    if (request.method !== 'POST') {
      response.writeHead(405, { Allow: 'POST' }).end();
      return;
    }

    const server = collision();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: 512 * 1024,
    });
    response.once('close', () => void server.close());
    try {
      await server.connect(transport);
      await transport.handleRequest(request, response);
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
}
