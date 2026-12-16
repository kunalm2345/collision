#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { createInstaller, loadConfigFile } from '../packages/cli/dist/index.js';

try {
  const { values } = parseArgs({ options: {
    dir: { type: 'string' },
    'dry-run': { type: 'boolean' },
    headless: { type: 'boolean' },
    json: { type: 'boolean' },
    'no-mcp-install': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log('Install in the current project [--dir path] [--dry-run] [--headless] [--json] [--no-mcp-install]');
  } else {
    const config = await loadConfigFile(import.meta.dirname + '/collision.config.json');
    const result = await createInstaller(config).run({
      projectDir: values.dir,
      headless: values.headless,
      json: values.json,
      dryRun: values['dry-run'],
      installEditorMcp: values['no-mcp-install'] ? false : undefined,
    });
    process.exitCode = result.ok ? 0 : 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
