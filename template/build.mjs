import fs from 'node:fs';
import { build } from 'esbuild';
import { loadConfigFile } from '../packages/cli/dist/index.js';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = read('template/package.json');
manifest.engines = read('package.json').engines;
manifest.dependencies ??= {};

// Bundle Collision's workspaces. Pi and Ink need their original npm package layout.
for (const name of ['detect', 'core', 'tui', 'cli']) {
  const { dependencies } = read(`packages/${name}/package.json`);
  for (const [dep, range] of Object.entries(dependencies ?? {})) {
    if (!range.startsWith('workspace:')) manifest.dependencies[dep] = range;
  }
}

await loadConfigFile('template/collision.config.json');
const output = 'dist/installer';
fs.rmSync(output, { recursive: true, force: true });
await build({
  entryPoints: ['template/install.mjs'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: Object.keys(manifest.dependencies),
  outfile: output + '/install.mjs',
});
fs.chmodSync(output + '/install.mjs', 0o755);
fs.writeFileSync(output + '/package.json', JSON.stringify(manifest, null, 2) + '\n');
fs.copyFileSync('LICENSE', output + '/LICENSE');
fs.copyFileSync('template/collision.config.json', output + '/collision.config.json');
fs.mkdirSync(output + '/skills');
for (const entry of fs.readdirSync('template/skills', { withFileTypes: true })) {
  if (entry.isFile() && entry.name.endsWith('.md')) {
    fs.copyFileSync('template/skills/' + entry.name, output + '/skills/' + entry.name);
  }
}
