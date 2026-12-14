import type { CollisionConfig, TaskDefinition } from '../config.js';
import type { PlanItem, ReviewPlan } from '../events.js';
import { availableMcpEditors } from '../mcp/client.js';
import { planTaskWaves } from '../tasks/graph.js';

export async function reviewInstallation(
  review: ReviewPlan,
  config: CollisionConfig,
  tasks: TaskDefinition[],
  skills: string[],
  projectDir: string,
  signIn: boolean,
  registerEditors: boolean,
) {
  const servers = config.mcp.servers;
  const items: PlanItem[] = planTaskWaves(tasks).flat().map(task => ({
    id: 'task:' + task.id,
    group: 'Project',
    label: task.label,
    checked: true,
    requires: task.dependsOn.map(id => 'task:' + id),
  }));
  const editors = registerEditors && servers.some(server => server.installInEditors && (server.url || server.command))
    ? availableMcpEditors(projectDir)
    : [];
  for (const editor of editors) {
    items.push({ id: 'editor:' + editor, group: 'Register MCP in', label: editor, checked: true });
  }
  const context = (id: string, label: string, value: string) =>
    items.push({ id, group: 'Installer', label, value });
  if (signIn) context('auth', 'Sign in', config.vendor.name + ' via browser');
  context('model', 'Model', config.provider.model);
  if (skills.length) context('skills', 'Skills', skills.join(', '));
  if (servers.length) context('servers', 'MCP servers', servers.map(server => server.name).join(', '));

  const selection = await review({
    title: 'Installation plan',
    action: 'install',
    items,
    validate: rows => tasks.length && !rows.some(row => row.id.startsWith('task:') && row.checked)
      ? 'Select at least one project task'
      : undefined,
  });
  if (!selection) throw new Error('Setup cancelled');
  const enabled = new Set(selection.filter(row => row.checked).map(row => row.id));
  return {
    tasks: tasks.filter(task => enabled.has('task:' + task.id)),
    editors: editors.filter(editor => enabled.has('editor:' + editor)),
  };
}
