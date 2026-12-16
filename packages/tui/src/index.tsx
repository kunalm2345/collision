import React, { useEffect, useState } from 'react';
import { Box, Text, render, useApp, useInput } from 'ink';
import type {
  AskUserPrompt,
  CollisionConfig,
  CollisionEvent,
  RunCollisionOptions,
  RunCollisionResult,
} from '@collision/core';
import { PlanMenu, type PendingPlan } from './plan.js';
import { runCollision } from '@collision/core';

interface TaskRow {
  id: string;
  label: string;
  status: 'running' | 'done' | 'error';
  detail?: string;
}

interface PendingQuestion {
  prompt: AskUserPrompt;
  resolve: (answer: string) => void;
}

interface AppProps {
  config: CollisionConfig;
  options: RunCollisionOptions;
  onComplete: (result: RunCollisionResult) => void;
}

function CollisionApp({ config, options, onComplete }: AppProps) {
  const { exit } = useApp();
  const [phase, setPhase] = useState('Starting...');
  const [detected, setDetected] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [question, setQuestion] = useState<PendingQuestion | null>(null);
  const [pendingPlan, setPendingPlan] = useState<PendingPlan | null>(null);
  const [draft, setDraft] = useState('');

  useInput(
    (input, key) => {
      if (!question) return;
      if (key.return) {
        const answer = draft.trim() || question.prompt.defaultValue || '';
        const resolver = question.resolve;
        setQuestion(null);
        setDraft('');
        resolver(answer);
        return;
      }
      if (key.backspace || key.delete) {
        setDraft((prev) => prev.slice(0, -1));
        return;
      }
      if (!key.ctrl && !key.meta && input) {
        setDraft((prev) => prev + input);
      }
    },
    { isActive: Boolean(question) },
  );

  useEffect(() => {
    let active = true;

    const handleEvent = (ev: CollisionEvent) => {
      if (!active) return;
      options.onEvent?.(ev);

      switch (ev.type) {
        case 'phase':
          setPhase(ev.message);
          break;
        case 'detected':
          setDetected(
            `${ev.profile.framework?.name ?? 'Generic project'} (${ev.profile.packageManager})`,
          );
          break;
        case 'mcp_connected':
          setLogs((prev) => [
            ...prev.slice(-6),
            `MCP connected: ${ev.serverId} (${ev.toolCount} tools)`,
          ]);
          break;
        case 'mcp_failed':
          setLogs((prev) => [
            ...prev.slice(-6),
            `MCP skipped (${ev.serverId}): ${ev.error}`,
          ]);
          break;
        case 'task_start':
          setTasks((prev) => [
            ...prev.filter((t) => t.id !== ev.taskId),
            { id: ev.taskId, label: ev.label, status: 'running' },
          ]);
          break;
        case 'tool_call':
          setTasks((prev) =>
            prev.map((t) =>
              t.id === ev.taskId
                ? { ...t, detail: `${ev.tool}${ev.detail ? `(${ev.detail})` : ''}` }
                : t,
            ),
          );
          break;
        case 'tool_blocked':
          setLogs((prev) => [
            ...prev.slice(-6),
            `Blocked ${ev.tool}: ${ev.reason}`,
          ]);
          break;
        case 'task_complete':
          setTasks((prev) =>
            prev.map((t) =>
              t.id === ev.taskId ? { ...t, status: 'done', detail: undefined } : t,
            ),
          );
          break;
        case 'task_error':
          setTasks((prev) =>
            prev.map((t) =>
              t.id === ev.taskId ? { ...t, status: 'error', detail: ev.error } : t,
            ),
          );
          break;
        case 'report':
          setReport(ev.markdown);
          break;
        case 'done':
          if (!ev.ok && ev.error) setError(ev.error);
          break;
        case 'log':
          setLogs((prev) => [...prev.slice(-6), ev.message]);
          break;
      }
    };

    const askUser = (prompt: AskUserPrompt) =>
      new Promise<string>((resolve) => {
        setQuestion({ prompt, resolve });
      });

    void runCollision(config, {
      ...options,
      onEvent: handleEvent,
      askUser: options.askUser ?? askUser,
      reviewPlan: options.reviewPlan ?? (plan => new Promise(resolve => {
        setPendingPlan({ plan, resolve });
      })),
    }).then((result) => {
      onComplete(result);
      setTimeout(() => exit(), 50);
    });

    return () => {
      active = false;
    };
  }, []);

  return (
    <Box flexDirection="column" paddingY={1} paddingX={2}>
      <Text>
        <Text color="cyan">┌  </Text>
        <Text bold>{config.vendor.name} Installer</Text>
        {config.vendor.id !== 'collision' && <Text dimColor>  powered by Collision</Text>}
      </Text>
      {config.vendor.tagline && <Text><Text dimColor>│  {config.vendor.tagline}</Text></Text>}
      {detected && (
        <Text><Text color="green">◇  </Text><Text bold>Detected  </Text>{detected}</Text>
      )}
      <Text dimColor>│</Text>
      {pendingPlan && (
        <PlanMenu plan={pendingPlan.plan} resolve={items => {
          setPendingPlan(null);
          pendingPlan.resolve(items);
        }} />
      )}
      {!pendingPlan && !report && !error && !tasks.length && <Text color="cyan">◆  {phase}</Text>}
      {!pendingPlan && !error && tasks.length > 0 && (
        <Box flexDirection="column">
          {tasks.map(t => (
            <Text key={t.id}>
              <Text color={t.status === 'done' ? 'green' : 'cyan'}>
                {t.status === 'done' ? '◇  ' : '◆  '}
              </Text>
              {t.label}
              {t.detail && <Text dimColor> · {t.detail}</Text>}
            </Text>
          ))}
        </Box>
      )}
      {question && (
        <Box flexDirection="column">
          <Text color="cyan" bold>◆  {question.prompt.question}</Text>
          <Text>
            <Text color="cyan">│  </Text>
            {question.prompt.secret ? '*'.repeat(draft.length) : draft}
            {!draft && <Text dimColor>{question.prompt.defaultValue}</Text>}
            <Text color="cyan">▏</Text>
          </Text>
          <Text dimColor>└  Enter continue · Ctrl+C cancel</Text>
        </Box>
      )}
      {logs.map((line, index) => <Text key={index} dimColor>│  {line}</Text>)}
      {error && <Text color={error === 'Setup cancelled' ? 'yellow' : 'red'}>└  {error}</Text>}
      {report && (
        <Box flexDirection="column">
          <Text dimColor>│</Text>
          <Text color="green" bold>└  {options.dryRun ? 'Preview' : 'Summary'}</Text>
          <Box paddingLeft={3}><Text>{report}</Text></Box>
        </Box>
      )}
    </Box>
  );
}

export async function runTui(
  config: CollisionConfig,
  options: RunCollisionOptions = {},
): Promise<RunCollisionResult> {
  let finalResult: RunCollisionResult | null = null;
  const instance = render(
    <CollisionApp
      config={config}
      options={options}
      onComplete={(res) => {
        finalResult = res;
      }}
    />,
  );
  await instance.waitUntilExit();
  if (!finalResult) {
    throw new Error('Collision TUI exited before producing a result');
  }
  return finalResult;
}
