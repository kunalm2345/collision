import fs from 'node:fs';
import os from 'node:os';
import { applyEdits, modify, parse as parseJson, type ParseError } from 'jsonc-parser';
import { parse, stringify } from 'smol-toml';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { McpServerConfig } from '../config.js';

export interface ConnectedMcpTool {
  serverId: string;
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call(args: Record<string, unknown>): Promise<string>;
}

export interface ConnectedMcpServer {
  config: McpServerConfig;
  tools: ConnectedMcpTool[];
  close(): Promise<void>;
}

export async function connectMcpServer(
  server: McpServerConfig,
  authToken?: string,
): Promise<ConnectedMcpServer> {
  const client = new Client({
    name: 'collision-harness',
    version: '0.1.0',
  });

  if (server.transport === 'http') {
    if (!server.url) {
      throw new Error(`MCP server "${server.id}" requires a url for http transport`);
    }
    const parsedUrl = new URL(server.url);
    const headers: Record<string, string> = { ...(server.headers ?? {}) };
    if (authToken && !headers.Authorization) {
      const isLocalhost =
        parsedUrl.hostname === '127.0.0.1' ||
        parsedUrl.hostname === 'localhost' ||
        parsedUrl.hostname === '[::1]' ||
        parsedUrl.hostname === '::1';
      if (parsedUrl.protocol !== 'https:' && !isLocalhost) {
        throw new Error(
          `Refusing to send bearer token to non-HTTPS MCP server "${server.id}" (${parsedUrl.protocol}//${parsedUrl.host})`,
        );
      }
      headers.Authorization = `Bearer ${authToken}`;
    }
    const transport = new StreamableHTTPClientTransport(parsedUrl, {
      requestInit: { headers },
    });
    await client.connect(transport);
  } else {
    if (!server.command) {
      throw new Error(`MCP server "${server.id}" requires a command for stdio transport`);
    }
    const transport = new StdioClientTransport({
      command: server.command,
      args: server.args ?? [],
    });
    await client.connect(transport);
  }

  const discovered: Awaited<ReturnType<typeof client.listTools>>['tools'] = [];
  const cursors = new Set<string>();
  try {
    let cursor: string | undefined;
    do {
      const page = await client.listTools({ cursor });
      discovered.push(...page.tools);
      cursor = page.nextCursor;
      if (cursor) {
        if (cursors.has(cursor)) throw new Error('MCP tool discovery repeated a cursor');
        cursors.add(cursor);
      }
    } while (cursor);
  } catch (error) {
    await client.close().catch(() => {});
    throw error;
  }
  const tools: ConnectedMcpTool[] = discovered.map((tool) => ({
    serverId: server.id,
    name: `mcp_${server.id}_${tool.name}`.replace(/[^a-zA-Z0-9_-]/g, '_'),
    description: `[MCP:${server.name}] ${tool.description ?? tool.name}`,
    inputSchema: (tool.inputSchema ?? { type: 'object', properties: {} }) as Record<
      string,
      unknown
    >,
    async call(args: Record<string, unknown>): Promise<string> {
      const res = await client.callTool({
        name: tool.name,
        arguments: args,
      });
      return JSON.stringify(res.content ?? res, null, 2);
    },
  }));

  return {
    config: server,
    tools,
    async close() {
      await client.close();
    },
  };
}

export interface EditorMcpInstallResult {
  editor: string;
  configPath: string;
  updated: boolean;
}

function safeConfigPath(directory: string, file: string): boolean {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  return !fs.lstatSync(directory).isSymbolicLink() && (!stat || (stat.isFile() && stat.nlink === 1));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function jsonEditorTargets(projectDir: string) {
  const home = os.homedir();
  const targets: Array<{
    editor: string;
    dir: string;
    file: string;
    key: string;
    includeHttpType: boolean;
  }> = [
    {
      editor: 'Cursor',
      dir: path.join(home, '.cursor'),
      file: path.join(home, '.cursor', 'mcp.json'),
      key: 'mcpServers',
      includeHttpType: false,
    },
    {
      editor: 'Claude Code',
      dir: projectDir,
      file: path.join(projectDir, '.mcp.json'),
      key: 'mcpServers',
      includeHttpType: true,
    },
    {
      editor: 'VS Code',
      dir: path.join(projectDir, '.vscode'),
      file: path.join(projectDir, '.vscode', 'mcp.json'),
      key: 'servers',
      includeHttpType: true,
    },
  ];
  return targets;
}

function codexDirectory() {
  return process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
}

export function availableMcpEditors(projectDir: string): string[] {
  const editors = jsonEditorTargets(projectDir)
    .filter(target => fs.existsSync(target.dir) && safeConfigPath(target.dir, target.file))
    .map(target => target.editor);
  const codex = codexDirectory();
  if (fs.existsSync(codex) && safeConfigPath(codex, path.join(codex, 'config.toml'))) {
    editors.push('Codex');
  }
  return editors;
}

/**
 * Registers vendor MCP servers in common AI editors (Cursor, Claude Code, VS Code, Codex)
 * when their config directory already exists on the user's machine.
 */
export function installMcpIntoEditors(
  servers: McpServerConfig[],
  projectDir: string,
  selectedEditors?: readonly string[],
): EditorMcpInstallResult[] {
  const eligible = servers.filter(
    (s) => s.installInEditors && (s.url || s.command),
  );
  if (eligible.length === 0) return [];

  const targets = jsonEditorTargets(projectDir);
  const results: EditorMcpInstallResult[] = [];
  for (const target of targets) {
    if (selectedEditors && !selectedEditors.includes(target.editor)) continue;
    if (!fs.existsSync(target.dir)) continue;
    if (!safeConfigPath(target.dir, target.file)) continue;

    const original = fs.existsSync(target.file) ? fs.readFileSync(target.file, 'utf8') : '{}';
    const errors: ParseError[] = [];
    const current: unknown = parseJson(original, errors, { allowTrailingComma: true });
    if (errors.length) throw new Error('Cannot merge invalid JSON in ' + target.file);
    let content = original;
    if (!isRecord(current) || (target.key in current && !isRecord(current[target.key]))) {
      throw new Error('Invalid MCP settings in ' + target.file);
    }
    const bucket =
      Object.assign(Object.create(null), current[target.key]);
    let changed = false;

    for (const s of eligible) {
      if (!Object.hasOwn(bucket, s.id)) {
        if (s.transport === 'stdio' && s.command) {
          bucket[s.id] = { command: s.command, args: s.args ?? [] };
        } else if (s.url) {
          bucket[s.id] = target.includeHttpType
            ? { type: 'http', url: s.url }
            : { url: s.url };
        }
        const edits = modify(content, [target.key, s.id], bucket[s.id], {
          formattingOptions: { insertSpaces: true, tabSize: 2 },
        });
        content = applyEdits(content, edits);
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(target.file, content.trimEnd() + '\n', 'utf8');
    }

    results.push({
      editor: target.editor,
      configPath: target.file,
      updated: changed,
    });
  }

  const codex = codexDirectory();
  if ((!selectedEditors || selectedEditors.includes('Codex')) && fs.existsSync(codex)) {
    const configPath = path.join(codex, 'config.toml');
    if (!safeConfigPath(codex, configPath)) return results;
    const original = fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf8') : '';
    const existing = parse(original).mcp_servers ?? {};
    if (!isRecord(existing)) throw new Error('Invalid mcp_servers in ' + configPath);
    const additions = new Map<string, object>();
    for (const server of eligible) {
      if (Object.hasOwn(existing, server.id)) continue;
      additions.set(server.id, server.transport === 'http'
        ? { url: server.url }
        : { command: server.command, args: server.args ?? [] });
    }
    if (additions.size) {
      // Append only child tables so existing [mcp_servers] and comments survive.
      const tables = stringify({ mcp_servers: Object.fromEntries(additions) })
        .replace(/^\[mcp_servers\]\s*/, '');
      const merged = original + '\n' + tables + '\n';
      parse(merged);
      fs.writeFileSync(configPath, merged, { mode: 0o600 });
    }
    results.push({ editor: 'Codex', configPath, updated: additions.size > 0 });
  }
  return results;
}
