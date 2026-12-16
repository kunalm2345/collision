import { expect, it } from 'vitest';
import { toggleItem } from './plan.js';

it('keeps prerequisite chains complete while toggling a branch of the task graph', () => {
  const items = [
    { id: 'sdk', requires: [] },
    { id: 'config', requires: ['sdk'] },
    { id: 'verify', requires: ['config'] },
    { id: 'docs', requires: ['sdk'] },
    { id: 'editor', requires: [] },
  ].map(item => ({ ...item, label: item.id, group: 'Project', checked: true }));
  const selected = toggleItem(items, items[1]);
  expect(selected.filter(row => row.checked).map(row => row.id)).toEqual(['sdk', 'docs', 'editor']);
  const minimal = toggleItem(selected, selected[0]);
  expect(minimal.filter(row => row.checked).map(row => row.id)).toEqual(['editor']);
  const restored = toggleItem(minimal, minimal[2]);
  expect(restored.filter(row => row.checked).map(row => row.id)).toEqual(['sdk', 'config', 'verify', 'editor']);
});
