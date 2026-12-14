import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { expect, it } from 'vitest';
import { createRemote } from './server.js';

it('serves the same authoring workflow to prompt and tool clients and builds a portable skill', async () => {
  const server = createRemote().listen(0, '127.0.0.1');
  const client = new Client({ name: 'vendor-test', version: '1.0.0' });
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP listener');
    const url = new URL('http://127.0.0.1:' + address.port + '/mcp');
    await client.connect(new StreamableHTTPClientTransport(url));

    const prompt = await client.getPrompt({ name: 'collision' });
    const workflow = await client.callTool({ name: 'get_collision_workflow' });
    expect(workflow.content).toEqual([prompt.messages[0].content]);
    expect(prompt.messages[0].content).toMatchObject({ text: expect.stringContaining('vendor repository') });

    const instructions = {
      name: 'integrate-beacon',
      description: 'Beacon: add "events" to a Node app.',
      inspect: 'Check the target workspace for an existing client.',
      install: 'npm install @beacon/js',
      integrate: "import { beacon } from '@beacon/js';\nbeacon.init();",
      verify: 'Run the example and confirm one ready event.',
    };
    const result = await client.callTool({ name: 'build_integration_skill', arguments: instructions });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent?.path).toBe('skills/integrate-beacon/SKILL.md');
    const markdown = result.structuredContent?.markdown;
    expect(result.content).toEqual([{ type: 'text', text: markdown }]);
    expect(markdown).toContain('description: ' + JSON.stringify(instructions.description));
    expect(markdown).toContain(instructions.integrate);
    expect(markdown).toContain(instructions.verify);

    for (const invalid of [{ name: '../bad' }, { verify: ' ' }]) {
      const rejected = await client.callTool({
        name: 'build_integration_skill', arguments: { ...instructions, ...invalid },
      });
      expect(rejected.isError).toBe(true);
    }
    const wrongOrigin = await fetch(url, { method: 'POST', headers: { Origin: 'https://other.example' } });
    expect(wrongOrigin.status).toBe(403);
  } finally {
    await client.close();
    server.close();
    server.closeAllConnections();
  }
});
