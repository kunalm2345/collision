import React, { useEffect, useState } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import type { InstallPlan, PlanItem } from '@collision/core';

export interface PendingPlan {
  plan: InstallPlan;
  resolve: (items: PlanItem[] | null) => void;
}

// Selecting a task includes its prerequisites. Removing it drops dependent tasks.
export function toggleItem(items: PlanItem[], target: PlanItem): PlanItem[] {
  if (target.checked === undefined) return items;
  const changed = new Set([target.id]);
  const byId = new Map(items.map(item => [item.id, item]));
  for (const id of changed) {
    if (target.checked) {
      for (const item of items) {
        if (item.requires?.includes(id)) changed.add(item.id);
      }
    } else {
      for (const dependency of byId.get(id)?.requires ?? []) changed.add(dependency);
    }
  }
  return items.map(item => changed.has(item.id) ? { ...item, checked: !target.checked } : item);
}

export function PlanMenu({ plan, resolve }: PendingPlan) {
  const { stdout } = useStdout();
  const [size, setSize] = useState({ rows: stdout.rows, columns: stdout.columns });
  useEffect(() => {
    const resize = () => setSize({ rows: stdout.rows, columns: stdout.columns });
    stdout.on('resize', resize);
    return () => { stdout.off('resize', resize); };
  }, [stdout]);
  const { rows = 24, columns = 80 } = size;
  const [items, setItems] = useState(plan.items);
  const [cursor, setCursor] = useState(0);
  const [draft, setDraft] = useState<string | null>(null);
  const [warning, setWarning] = useState('');
  const active = items[cursor];
  const editing = draft !== null;
  const hasCheckboxes = items.some(item => item.checked !== undefined);
  const hasFields = items.some(item => item.editable);

  // Reserve space for the header, group headings, controls and validation.
  const groups = new Set(items.map(item => item.group)).size;
  const capacity = Math.max(3, rows - 9 - groups - (warning ? 1 : 0));
  const start = Math.max(0, Math.min(cursor - Math.floor(capacity / 2), items.length - capacity));
  const visible = items.slice(start, start + capacity);
  const width = Math.min(24, Math.max(12, Math.floor(columns / 3)));

  useInput((input, key) => {
    setWarning('');
    if (draft !== null) {
      if (key.escape) setDraft(null);
      else if (key.return) {
        const value = draft.trim();
        setItems(items.map(item => item === active
          ? { ...item, value, checked: item.checked === undefined ? undefined : Boolean(value) }
          : item));
        setDraft(null);
      } else if (key.backspace || key.delete) setDraft(previous => previous?.slice(0, -1) ?? '');
      else if (key.ctrl && input === 'u') setDraft('');
      else if (!key.ctrl && !key.meta && input) setDraft(previous => (previous ?? '') + input);
      return;
    }
    if (key.escape) return resolve(null);
    if (key.return) {
      const error = plan.validate?.(items);
      if (error) setWarning(error);
      else resolve(items);
      return;
    }
    if (key.upArrow || key.downArrow) {
      const step = key.upArrow ? -1 : 1;
      setCursor(previous => (previous + step + items.length) % items.length);
    } else if (input.toLowerCase() === 'e' && active.editable) {
      setDraft(active.value ?? '');
    } else if (input === ' ') {
      if (active.editable && (active.checked === undefined || !active.value)) setDraft(active.value ?? '');
      else setItems(current => toggleItem(current, current[cursor]));
    }
  });

  return (
    <Box flexDirection="column">
      <Text><Text color="cyan">◆  </Text><Text bold>{plan.title}</Text>
        {items.length > capacity && <Text dimColor>  {cursor + 1}/{items.length}</Text>}
      </Text>
      {visible.map((item, index) => {
        const focused = item === active;
        const heading = item.group !== visible[index - 1]?.group;
        const checkbox = item.checked === undefined ? ' ' : item.checked ? '◼' : '◻';
        const value = focused && editing ? draft + '▏' : item.value;
        return (
          <Box key={item.id} flexDirection="column">
            {heading && <Text><Text color="cyan">│</Text><Text dimColor>  {item.group}</Text></Text>}
            <Box>
              <Text color="cyan">│  {focused ? '❯ ' : '  '}</Text>
              <Text color={item.checked ? 'green' : 'gray'}>{checkbox} </Text>
              <Box width={item.value !== undefined ? width : undefined} flexShrink={item.value !== undefined ? 0 : 1}>
                <Text bold={focused} color={focused ? 'cyan' : undefined} wrap={focused ? 'wrap' : 'truncate-end'}>{item.label}</Text>
              </Box>
              {item.value !== undefined && (
                <Text dimColor={!focused} wrap={focused ? 'wrap' : 'truncate-end'}>
                  {value || (item.checked === false ? 'Add URL' : 'Required')}
                </Text>
              )}
            </Box>
          </Box>
        );
      })}
      {warning && <Text color="yellow">│  {warning}</Text>}
      <Text><Text color="cyan">└  </Text><Text dimColor>
        {editing
          ? 'Enter save · Ctrl+U clear · Esc back'
          : '↑↓ move' + (hasCheckboxes ? ' · Space toggle' : '') +
            (hasFields ? ' · E edit' : '') + ' · Enter ' + plan.action + ' · Esc cancel'}
      </Text></Text>
    </Box>
  );
}
