import vm from 'node:vm';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agents,
  credentials,
  executions,
  knowledgeChunks,
  mcpCallLogs,
  mcpServers,
  workspaceVariables,
} from '../db/schema.ts';
import { decryptSecret, redactSensitiveFields } from './crypto.ts';
import { assertSafeExternalUrl } from './ssrf.ts';
import {
  cosineSimilarity,
  generateEmbedding,
  generateStructuredJson,
  generateText,
} from './gemini.ts';
import { invokeMcpTool } from './mcpClient.ts';
import { NODE_MAP } from '../shared/nodeCatalog.ts';

export interface WorkflowNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: {
    nodeType: string;
    label: string;
    config?: Record<string, unknown>;
    disabled?: boolean;
  };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  sourceHandle?: string | null;
  target: string;
  targetHandle?: string | null;
}

export interface NodeExecutionResult {
  nodeId: string;
  label: string;
  nodeType: string;
  status: 'succeeded' | 'failed' | 'skipped' | 'waiting_approval';
  startedAt: string;
  completedAt: string;
  durationMs: number;
  input: unknown;
  output: unknown;
  error?: string;
  branchTaken?: string;
}

export interface ExecutionLogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  nodeId?: string;
  message: string;
}

export interface ValidationIssue {
  severity: 'error' | 'warning';
  nodeId?: string;
  message: string;
}

export function validateWorkflowGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): {
  valid: boolean;
  issues: ValidationIssue[];
  executionOrder: string[];
} {
  const issues: ValidationIssue[] = [];
  if (!nodes.length) {
    issues.push({ severity: 'error', message: 'Workflow has no nodes.' });
    return { valid: false, issues, executionOrder: [] };
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const triggerNodes = nodes.filter(
    (n) => NODE_MAP.get(n.data.nodeType)?.category === 'triggers' && !n.data.disabled,
  );
  if (!triggerNodes.length) {
    issues.push({
      severity: 'warning',
      message: 'No active trigger node found. Execution will start from root nodes.',
    });
  }

  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }

  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) {
      issues.push({ severity: 'warning', message: `Edge ${e.id} references a missing node.` });
      continue;
    }
    adj.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Kahn's topological sort for cycle detection & execution ordering
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const order: string[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    order.push(curr);
    for (const next of adj.get(curr) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (order.length < nodes.length) {
    issues.push({
      severity: 'error',
      message: 'Cycle detected in workflow graph. Remove circular connections before running.',
    });
  }

  for (const n of nodes) {
    if (n.data.disabled) continue;
    const def = NODE_MAP.get(n.data.nodeType);
    if (!def) {
      issues.push({
        severity: 'error',
        nodeId: n.id,
        message: `Unknown node type "${n.data.nodeType}".`,
      });
      continue;
    }
    for (const f of def.fields) {
      if (f.required) {
        const val = n.data.config?.[f.key];
        if (val === undefined || val === null || String(val).trim() === '') {
          issues.push({
            severity: 'warning',
            nodeId: n.id,
            message: `${n.data.label}: "${f.label}" is not configured.`,
          });
        }
      }
    }
  }

  return {
    valid: !issues.some((i) => i.severity === 'error'),
    issues,
    executionOrder: order,
  };
}

function getByPath(obj: unknown, pathExpr: string): unknown {
  if (!pathExpr) return obj;
  const parts = pathExpr.split('.').filter(Boolean);
  let curr: unknown = obj;
  for (const part of parts) {
    if (curr === null || curr === undefined) return undefined;
    if (typeof curr === 'object') {
      curr = (curr as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return curr;
}

function resolveTemplate(
  raw: string,
  context: Record<string, unknown>,
  triggerData: unknown,
  varsMap: Record<string, string>,
): string {
  return raw.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, expr: string) => {
    const trimmed = expr.trim();
    if (trimmed === 'trigger') {
      return typeof triggerData === 'string' ? triggerData : JSON.stringify(triggerData);
    }
    if (trimmed.startsWith('trigger.')) {
      const val = getByPath(triggerData, trimmed.slice(8));
      return val === undefined ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
    }
    if (trimmed.startsWith('vars.')) {
      return varsMap[trimmed.slice(5)] ?? '';
    }
    const val = getByPath(context, trimmed);
    if (val === undefined) return '';
    return typeof val === 'object' ? JSON.stringify(val) : String(val);
  });
}

function resolveExpressionValue(
  expr: string,
  context: Record<string, unknown>,
  triggerData: unknown,
  varsMap: Record<string, string>,
): unknown {
  const trimmed = String(expr ?? '').trim();
  const singleMatch = trimmed.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
  if (singleMatch) {
    const inner = singleMatch[1].trim();
    if (inner === 'trigger') return triggerData;
    if (inner.startsWith('trigger.')) return getByPath(triggerData, inner.slice(8));
    if (inner.startsWith('vars.')) return varsMap[inner.slice(5)] ?? '';
    return getByPath(context, inner);
  }
  return resolveTemplate(trimmed, context, triggerData, varsMap);
}

function safeJsonParse(str: unknown, fallback: unknown = {}): unknown {
  if (typeof str !== 'string') return str ?? fallback;
  const trimmed = str.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed);
  } catch {
    return fallback;
  }
}

function evaluateCondition(left: unknown, op: string, right: unknown): boolean {
  const lStr = left === undefined || left === null ? '' : String(left);
  const rStr = right === undefined || right === null ? '' : String(right);
  switch (op) {
    case 'equals':
      return lStr.toLowerCase() === rStr.toLowerCase();
    case 'not_equals':
      return lStr.toLowerCase() !== rStr.toLowerCase();
    case 'contains':
      return lStr.toLowerCase().includes(rStr.toLowerCase());
    case 'gt':
      return Number(left) > Number(right);
    case 'lt':
      return Number(left) < Number(right);
    case 'exists':
      return left !== undefined && left !== null && lStr.trim() !== '' && lStr !== 'false';
    default:
      return false;
  }
}

export async function loadUserVarsAndSecrets(userId: number): Promise<{
  varsMap: Record<string, string>;
  secretsToRedact: string[];
}> {
  const rows = await db
    .select()
    .from(workspaceVariables)
    .where(eq(workspaceVariables.userId, userId));
  const varsMap: Record<string, string> = {};
  const secretsToRedact: string[] = [];

  for (const r of rows) {
    if (r.isSecret && r.encryptedValue && r.iv && r.authTag) {
      try {
        const val = decryptSecret({
          encryptedData: r.encryptedValue,
          iv: r.iv,
          authTag: r.authTag,
        });
        varsMap[r.key] = val;
        secretsToRedact.push(val);
      } catch {
        varsMap[r.key] = '';
      }
    } else {
      varsMap[r.key] = r.valueText;
    }
  }
  return { varsMap, secretsToRedact };
}

async function getDecryptedCredentialSecret(userId: number, credentialId: number): Promise<{
  secret: string;
  authType: string;
  serviceType: string;
}> {
  const rows = await db
    .select()
    .from(credentials)
    .where(and(eq(credentials.id, credentialId), eq(credentials.userId, userId)))
    .limit(1);
  if (!rows.length) {
    throw new Error(`Credential #${credentialId} not found in your workspace.`);
  }
  const c = rows[0];
  const secret = decryptSecret({
    encryptedData: c.encryptedData,
    iv: c.iv,
    authTag: c.authTag,
  });
  return { secret, authType: c.authType, serviceType: c.serviceType };
}

export interface RunWorkflowParams {
  executionId: number;
  userId: number;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  triggerPayload: unknown;
  resumeFromNodeId?: string | null;
  approved?: boolean;
  existingResults?: Record<string, NodeExecutionResult>;
  existingLogs?: ExecutionLogEntry[];
}

export async function executeWorkflowGraph(params: RunWorkflowParams): Promise<void> {
  const startWall = Date.now();
  const { executionId, userId, nodes, edges } = params;
  const validation = validateWorkflowGraph(nodes, edges);

  const logs: ExecutionLogEntry[] = [...(params.existingLogs ?? [])];
  const nodeResults: Record<string, NodeExecutionResult> = {
    ...(params.existingResults ?? {}),
  };

  const addLog = (level: ExecutionLogEntry['level'], message: string, nodeId?: string) => {
    logs.push({ timestamp: new Date().toISOString(), level, nodeId, message });
  };

  if (!validation.valid) {
    const errMsg = validation.issues
      .filter((i) => i.severity === 'error')
      .map((i) => i.message)
      .join(' | ');
    addLog('error', `Validation failed: ${errMsg}`);
    await db
      .update(executions)
      .set({
        status: 'failed',
        errorMessage: errMsg,
        logsJson: logs,
        nodeResultsJson: nodeResults,
        durationMs: Date.now() - startWall,
        completedAt: new Date(),
      })
      .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
    return;
  }

  await db
    .update(executions)
    .set({ status: 'running', pausedNodeId: null })
    .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));

  const { varsMap, secretsToRedact } = await loadUserVarsAndSecrets(userId);
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const context: Record<string, unknown> = {};

  // Hydrate previously succeeded outputs when resuming from approval
  for (const [nid, res] of Object.entries(nodeResults)) {
    if (res.status === 'succeeded') {
      context[nid] = res.output;
    }
  }

  const triggerData = params.triggerPayload ?? {};
  context['trigger'] = triggerData;

  const incomingEdges = new Map<string, WorkflowEdge[]>();
  for (const e of edges) {
    const list = incomingEdges.get(e.target) ?? [];
    list.push(e);
    incomingEdges.set(e.target, list);
  }

  // Track which node IDs are skipped due to branch routing
  const activeNodeSet = new Set<string>();
  let triggerSeen = false;
  let resumeSkipping = Boolean(params.resumeFromNodeId);
  let lastOutput: unknown = triggerData;

  try {
    for (const nodeId of validation.executionOrder) {
      // Check if execution was cancelled in PostgreSQL
      const [statusCheck] = await db
        .select({ status: executions.status })
        .from(executions)
        .where(and(eq(executions.id, executionId), eq(executions.userId, userId)))
        .limit(1);
      if (statusCheck?.status === 'cancelled') {
        addLog('warn', 'Execution cancelled by user.');
        return;
      }

      const node = nodeById.get(nodeId);
      if (!node) continue;

      if (resumeSkipping) {
        if (nodeId === params.resumeFromNodeId) {
          resumeSkipping = false;
          if (!params.approved) {
            addLog('warn', `Human approval rejected at "${node.data.label}".`, nodeId);
            nodeResults[nodeId] = {
              ...(nodeResults[nodeId] ?? {
                nodeId,
                label: node.data.label,
                nodeType: node.data.nodeType,
                startedAt: new Date().toISOString(),
                durationMs: 0,
                input: {},
              }),
              status: 'failed',
              completedAt: new Date().toISOString(),
              output: { approved: false },
              error: 'Rejected by human reviewer',
            };
            await db
              .update(executions)
              .set({
                status: 'cancelled',
                errorMessage: `Approval rejected at ${node.data.label}`,
                nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
                logsJson: redactSensitiveFields(logs, secretsToRedact),
                durationMs: Date.now() - startWall,
                completedAt: new Date(),
              })
              .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
            return;
          }
          addLog('success', `Human approval granted at "${node.data.label}".`, nodeId);
          const approvedOut = { approved: true, approvedAt: new Date().toISOString() };
          context[nodeId] = approvedOut;
          nodeResults[nodeId] = {
            ...(nodeResults[nodeId] ?? {
              nodeId,
              label: node.data.label,
              nodeType: node.data.nodeType,
              startedAt: new Date().toISOString(),
              durationMs: 0,
              input: {},
            }),
            status: 'succeeded',
            completedAt: new Date().toISOString(),
            output: approvedOut,
          };
          activeNodeSet.add(nodeId);
          lastOutput = approvedOut;
          continue;
        }
        if (nodeResults[nodeId]?.status === 'succeeded') {
          activeNodeSet.add(nodeId);
        }
        continue;
      }

      const incoming = incomingEdges.get(nodeId) ?? [];
      if (incoming.length > 0) {
        const shouldRun = incoming.some((edge) => {
          if (!activeNodeSet.has(edge.source)) return false;
          const srcRes = nodeResults[edge.source];
          if (srcRes?.branchTaken && edge.sourceHandle && edge.sourceHandle !== 'out') {
            return edge.sourceHandle === srcRes.branchTaken;
          }
          return true;
        });
        if (!shouldRun) {
          nodeResults[nodeId] = {
            nodeId,
            label: node.data.label,
            nodeType: node.data.nodeType,
            status: 'skipped',
            startedAt: new Date().toISOString(),
            completedAt: new Date().toISOString(),
            durationMs: 0,
            input: null,
            output: { skipped: true, reason: 'Branch not taken' },
          };
          continue;
        }
      }

      if (node.data.disabled) {
        addLog('info', `Skipped disabled node "${node.data.label}".`, nodeId);
        nodeResults[nodeId] = {
          nodeId,
          label: node.data.label,
          nodeType: node.data.nodeType,
          status: 'skipped',
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: 0,
          input: null,
          output: { skipped: true, reason: 'Node disabled' },
        };
        continue;
      }

      const nodeStart = Date.now();
      const startedAtIso = new Date().toISOString();
      const cfg = node.data.config ?? {};

      // Gather upstream inputs
      const upstreamInput: Record<string, unknown> = {};
      for (const e of incoming) {
        if (activeNodeSet.has(e.source)) {
          upstreamInput[e.source] = context[e.source];
        }
      }
      const primaryInput =
        incoming.length === 1 ? context[incoming[0].source] : Object.keys(upstreamInput).length ? upstreamInput : triggerData;

      addLog('info', `Executing "${node.data.label}" (${node.data.nodeType})`, nodeId);

      // Pause cleanly on Human Approval node
      if (node.data.nodeType === 'ai_human_approval') {
        const promptTitle = resolveTemplate(String(cfg.title ?? 'Approval Required'), context, triggerData, varsMap);
        const promptContext = resolveTemplate(String(cfg.context ?? ''), context, triggerData, varsMap);
        nodeResults[nodeId] = {
          nodeId,
          label: node.data.label,
          nodeType: node.data.nodeType,
          status: 'waiting_approval',
          startedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - nodeStart,
          input: redactSensitiveFields(primaryInput, secretsToRedact),
          output: { title: promptTitle, context: promptContext, awaiting: true },
        };
        addLog('warn', `Paused waiting for human approval: "${promptTitle}"`, nodeId);
        await db
          .update(executions)
          .set({
            status: 'waiting_approval',
            pausedNodeId: nodeId,
            nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
            logsJson: redactSensitiveFields(logs, secretsToRedact),
            durationMs: Date.now() - startWall,
          })
          .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
        return;
      }

      try {
        const { output, branchTaken } = await executeSingleNode({
          userId,
          node,
          cfg,
          context,
          triggerData,
          primaryInput,
          upstreamInput,
          varsMap,
          secretsToRedact,
        });

        context[nodeId] = output;
        if (!triggerSeen && NODE_MAP.get(node.data.nodeType)?.category === 'triggers') {
          triggerSeen = true;
          context['trigger'] = output;
        }
        activeNodeSet.add(nodeId);
        lastOutput = output;

        nodeResults[nodeId] = {
          nodeId,
          label: node.data.label,
          nodeType: node.data.nodeType,
          status: 'succeeded',
          startedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - nodeStart,
          input: redactSensitiveFields(primaryInput, secretsToRedact),
          output: redactSensitiveFields(output, secretsToRedact),
          ...(branchTaken ? { branchTaken } : {}),
        };
        addLog('success', `Completed "${node.data.label}" in ${Date.now() - nodeStart}ms`, nodeId);
      } catch (err) {
        const errMessage = err instanceof Error ? err.message : 'Node execution failed';
        nodeResults[nodeId] = {
          nodeId,
          label: node.data.label,
          nodeType: node.data.nodeType,
          status: 'failed',
          startedAt: startedAtIso,
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - nodeStart,
          input: redactSensitiveFields(primaryInput, secretsToRedact),
          output: null,
          error: String(redactSensitiveFields(errMessage, secretsToRedact)),
        };
        addLog('error', `Node "${node.data.label}" failed: ${errMessage}`, nodeId);
        await db
          .update(executions)
          .set({
            status: 'failed',
            errorMessage: `${node.data.label}: ${String(redactSensitiveFields(errMessage, secretsToRedact))}`,
            nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
            logsJson: redactSensitiveFields(logs, secretsToRedact),
            durationMs: Date.now() - startWall,
            completedAt: new Date(),
          })
          .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
        return;
      }

      // Persist progressive status snapshot after each node
      await db
        .update(executions)
        .set({
          nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
          logsJson: redactSensitiveFields(logs, secretsToRedact),
          durationMs: Date.now() - startWall,
        })
        .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
    }

    await db
      .update(executions)
      .set({
        status: 'succeeded',
        outputJson: redactSensitiveFields(lastOutput, secretsToRedact),
        nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
        logsJson: redactSensitiveFields(logs, secretsToRedact),
        durationMs: Date.now() - startWall,
        completedAt: new Date(),
      })
      .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
  } catch (fatalErr) {
    const msg = fatalErr instanceof Error ? fatalErr.message : 'Unexpected workflow failure';
    addLog('error', msg);
    await db
      .update(executions)
      .set({
        status: 'failed',
        errorMessage: msg,
        nodeResultsJson: redactSensitiveFields(nodeResults, secretsToRedact),
        logsJson: redactSensitiveFields(logs, secretsToRedact),
        durationMs: Date.now() - startWall,
        completedAt: new Date(),
      })
      .where(and(eq(executions.id, executionId), eq(executions.userId, userId)));
  }
}

async function executeSingleNode(args: {
  userId: number;
  node: WorkflowNode;
  cfg: Record<string, unknown>;
  context: Record<string, unknown>;
  triggerData: unknown;
  primaryInput: unknown;
  upstreamInput: Record<string, unknown>;
  varsMap: Record<string, string>;
  secretsToRedact: string[];
}): Promise<{ output: unknown; branchTaken?: string }> {
  const { userId, node, cfg, context, triggerData, primaryInput, upstreamInput, varsMap, secretsToRedact } = args;
  const type = node.data.nodeType;

  switch (type) {
    // TRIGGERS
    case 'trigger_manual':
    case 'trigger_email':
    case 'trigger_form':
    case 'trigger_schedule': {
      const hasExternal = triggerData && typeof triggerData === 'object' && Object.keys(triggerData as object).length > 0;
      if (hasExternal) return { output: triggerData };
      const parsed = safeJsonParse(cfg.samplePayload ?? cfg.payload, {});
      return { output: parsed };
    }
    case 'trigger_webhook':
    case 'trigger_app_event': {
      return {
        output:
          triggerData && typeof triggerData === 'object' && Object.keys(triggerData as object).length > 0
            ? triggerData
            : { event: cfg.eventName ?? 'webhook', source: cfg.sourceApp ?? 'http', receivedAt: new Date().toISOString() },
      };
    }

    // LOGIC
    case 'logic_if': {
      const left = resolveExpressionValue(String(cfg.leftValue ?? ''), context, triggerData, varsMap);
      const right = resolveExpressionValue(String(cfg.rightValue ?? ''), context, triggerData, varsMap);
      const result = evaluateCondition(left, String(cfg.operator ?? 'equals'), right);
      return { output: { matched: result, left, right }, branchTaken: result ? 'true' : 'false' };
    }
    case 'logic_switch': {
      const val = String(resolveExpressionValue(String(cfg.expression ?? ''), context, triggerData, varsMap) ?? '');
      let branch = 'default';
      if (cfg.caseA && val.toLowerCase() === String(cfg.caseA).toLowerCase()) branch = 'case_a';
      else if (cfg.caseB && val.toLowerCase() === String(cfg.caseB).toLowerCase()) branch = 'case_b';
      return { output: { value: val, matchedCase: branch }, branchTaken: branch };
    }
    case 'logic_filter': {
      const listVal = resolveExpressionValue(String(cfg.itemsPath ?? ''), context, triggerData, varsMap);
      const arr = Array.isArray(listVal) ? listVal : [];
      const field = String(cfg.field ?? '');
      const op = String(cfg.operator ?? 'exists');
      const cmp = cfg.value;
      const filtered = arr.filter((item) => {
        const target = field ? getByPath(item, field) : item;
        return evaluateCondition(target, op, cmp);
      });
      return { output: { count: filtered.length, items: filtered } };
    }
    case 'logic_merge': {
      if (cfg.mode === 'array') {
        return { output: { items: Object.values(upstreamInput) } };
      }
      return { output: { ...upstreamInput } };
    }
    case 'logic_loop': {
      const listVal = resolveExpressionValue(String(cfg.itemsPath ?? ''), context, triggerData, varsMap);
      const arr = Array.isArray(listVal) ? listVal : [];
      const cap = Math.min(Math.max(Number(cfg.maxIterations ?? 20), 1), 50);
      const processed = arr.slice(0, cap).map((item, idx) => ({ index: idx, item }));
      return { output: { total: arr.length, processedCount: processed.length, items: processed } };
    }
    case 'logic_split': {
      const listVal = resolveExpressionValue(String(cfg.itemsPath ?? ''), context, triggerData, varsMap);
      const arr = Array.isArray(listVal) ? listVal : [listVal];
      const size = Math.min(Math.max(Number(cfg.batchSize ?? 5), 1), 100);
      const batches: unknown[][] = [];
      for (let i = 0; i < arr.length; i += size) {
        batches.push(arr.slice(i, i + size));
      }
      return { output: { batchCount: batches.length, batches } };
    }
    case 'logic_wait': {
      const seconds = Math.min(Math.max(Number(cfg.seconds ?? 1), 0), 10);
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      return { output: { waitedSeconds: seconds, resumedAt: new Date().toISOString(), input: primaryInput } };
    }
    case 'logic_transform': {
      const rendered = resolveTemplate(String(cfg.template ?? '{}'), context, triggerData, varsMap);
      return { output: safeJsonParse(rendered, { raw: rendered }) };
    }
    case 'logic_code': {
      const code = String(cfg.code ?? 'return input;');
      const sandbox = {
        input: JSON.parse(JSON.stringify(primaryInput ?? {})),
        trigger: JSON.parse(JSON.stringify(triggerData ?? {})),
        vars: { ...varsMap },
        JSON,
        Math,
        Date,
        Array,
        Object,
        String,
        Number,
        Boolean,
        RegExp,
      };
      const vmContext = vm.createContext(sandbox, {
        codeGeneration: { strings: false, wasm: false },
      });
      const wrapped = `(function() { ${code}\n })()`;
      const script = new vm.Script(wrapped, { filename: `workflow-node-${node.id}.js` });
      const result = script.runInContext(vmContext, { timeout: 1500 });
      return { output: result === undefined ? { ok: true } : result };
    }

    // AI NODES (real Gemini Interactions API)
    case 'ai_prompt_template': {
      const prompt = resolveTemplate(String(cfg.template ?? ''), context, triggerData, varsMap);
      return { output: { prompt } };
    }
    case 'ai_llm_chat': {
      const prompt = resolveTemplate(String(cfg.prompt ?? ''), context, triggerData, varsMap);
      const sys = cfg.systemInstruction
        ? resolveTemplate(String(cfg.systemInstruction), context, triggerData, varsMap)
        : undefined;
      const level = ['minimal', 'low', 'medium', 'high'].includes(String(cfg.thinkingLevel))
        ? (String(cfg.thinkingLevel) as 'minimal' | 'low' | 'medium' | 'high')
        : 'low';
      const res = await generateText({
        prompt,
        systemInstruction: sys,
        model: String(cfg.model ?? 'gemini-helium'),
        thinkingLevel: level,
      });
      return { output: { text: res.text, model: res.model } };
    }
    case 'ai_agent': {
      let sys = cfg.systemInstruction ? String(cfg.systemInstruction) : 'You are a helpful AI agent.';
      let model = String(cfg.model ?? 'gemini-helium');
      let agentName = node.data.label;
      if (cfg.agentId && Number(cfg.agentId) > 0) {
        const [ag] = await db
          .select()
          .from(agents)
          .where(and(eq(agents.id, Number(cfg.agentId)), eq(agents.userId, userId)))
          .limit(1);
        if (ag) {
          agentName = ag.name;
          sys = ag.systemInstruction || sys;
          model = ag.modelName || model;
          if (ag.knowledgeBase) {
            sys += `\n\nKnowledge Base Context:\n${ag.knowledgeBase.slice(0, 4000)}`;
          }
        }
      }
      const prompt = resolveTemplate(String(cfg.prompt ?? ''), context, triggerData, varsMap);
      const res = await generateText({
        prompt,
        systemInstruction: sys,
        model,
        thinkingLevel: 'low',
      });
      return { output: { agent: agentName, model: res.model, text: res.text } };
    }
    case 'ai_structured': {
      const prompt = resolveTemplate(String(cfg.prompt ?? ''), context, triggerData, varsMap);
      const schema = safeJsonParse(cfg.schemaJson, {
        type: 'object',
        properties: { summary: { type: 'string' } },
      }) as Record<string, unknown>;
      const res = await generateStructuredJson(prompt, schema, undefined, String(cfg.model ?? 'gemini-helium'));
      return { output: { data: res.data, model: res.model } };
    }
    case 'ai_classifier': {
      const text = resolveTemplate(String(cfg.text ?? ''), context, triggerData, varsMap);
      const labels = String(cfg.labels ?? 'positive, neutral, negative')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const schema = {
        type: 'object',
        properties: {
          label: { type: 'string', description: `One of: ${labels.join(', ')}` },
          confidence: { type: 'string', description: 'high, medium, or low' },
          reason: { type: 'string' },
        },
        required: ['label', 'confidence', 'reason'],
      };
      const res = await generateStructuredJson<{ label: string; confidence: string; reason: string }>(
        `Classify the following text into strictly one of these labels [${labels.join(', ')}]:\n\n${text}`,
        schema,
      );
      return { output: res.data };
    }
    case 'ai_summarizer': {
      const text = resolveTemplate(String(cfg.text ?? ''), context, triggerData, varsMap);
      const styleMap: Record<string, string> = {
        bullets: 'Return 3-5 concise bullet points capturing the core facts.',
        executive: 'Return a single crisp executive summary paragraph.',
        tldr: 'Return a single sentence TL;DR under 28 words.',
      };
      const styleHint = styleMap[String(cfg.style ?? 'bullets')] ?? styleMap.bullets;
      const res = await generateText({
        prompt: `${styleHint}\n\nContent:\n${text}`,
        systemInstruction: 'You are a sharp technical summarizer. Avoid filler.',
        thinkingLevel: 'minimal',
      });
      return { output: { summary: res.text, style: cfg.style ?? 'bullets', model: res.model } };
    }
    case 'ai_embedding': {
      const text = resolveTemplate(String(cfg.text ?? ''), context, triggerData, varsMap);
      const vector = await generateEmbedding(text);
      return {
        output: {
          model: 'gemini-embedding-2',
          dimensions: vector.length,
          preview: vector.slice(0, 8),
        },
      };
    }
    case 'ai_vector_search': {
      const queryText = resolveTemplate(String(cfg.query ?? ''), context, triggerData, varsMap);
      const topK = Math.min(Math.max(Number(cfg.topK ?? 3), 1), 10);
      const chunks = await db
        .select()
        .from(knowledgeChunks)
        .where(
          cfg.agentId && Number(cfg.agentId) > 0
            ? and(eq(knowledgeChunks.userId, userId), eq(knowledgeChunks.agentId, Number(cfg.agentId)))
            : eq(knowledgeChunks.userId, userId),
        );
      if (!chunks.length) {
        return { output: { query: queryText, matches: [], note: 'No knowledge chunks indexed yet.' } };
      }
      const qVec = await generateEmbedding(queryText);
      const scored = chunks
        .map((c) => ({
          id: c.id,
          sourceTitle: c.sourceTitle,
          content: c.content,
          score: Number(cosineSimilarity(qVec, Array.isArray(c.embeddingJson) ? (c.embeddingJson as number[]) : []).toFixed(4)),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);
      return { output: { query: queryText, matches: scored } };
    }

    // INTEGRATIONS
    case 'int_http': {
      const rawUrl = resolveTemplate(String(cfg.url ?? ''), context, triggerData, varsMap);
      const safeUrl = await assertSafeExternalUrl(rawUrl);
      const method = String(cfg.method ?? 'GET').toUpperCase();
      const headersRaw = safeJsonParse(resolveTemplate(String(cfg.headers ?? '{}'), context, triggerData, varsMap), {}) as Record<string, string>;
      const headers: Record<string, string> = { ...headersRaw };

      if (cfg.credentialId && Number(cfg.credentialId) > 0) {
        const cred = await getDecryptedCredentialSecret(userId, Number(cfg.credentialId));
        secretsToRedact.push(cred.secret);
        if (cred.authType === 'bearer') headers['Authorization'] = `Bearer ${cred.secret}`;
        else if (cred.authType === 'api_key') headers['x-api-key'] = cred.secret;
      }

      const fetchInit: RequestInit = { method, headers, redirect: 'error' };
      if (!['GET', 'HEAD'].includes(method) && cfg.body && String(cfg.body).trim()) {
        const renderedBody = resolveTemplate(String(cfg.body), context, triggerData, varsMap);
        if (!headers['Content-Type']) headers['Content-Type'] = 'application/json';
        fetchInit.body = renderedBody;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(safeUrl.toString(), { ...fetchInit, signal: controller.signal });
        const text = await res.text();
        let body: unknown = text;
        try {
          body = JSON.parse(text);
        } catch {
          // keep plain text
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}: ${typeof text === 'string' ? text.slice(0, 240) : ''}`);
        }
        return { output: { status: res.status, url: safeUrl.toString(), data: body } };
      } finally {
        clearTimeout(timer);
      }
    }
    case 'int_mcp_tool': {
      const serverId = Number(cfg.serverId);
      const toolName = String(cfg.toolName ?? '').trim();
      if (!serverId || !toolName) {
        throw new Error('MCP Tool node requires both a server and a tool name.');
      }
      const [srv] = await db
        .select()
        .from(mcpServers)
        .where(and(eq(mcpServers.id, serverId), eq(mcpServers.userId, userId)))
        .limit(1);
      if (!srv) throw new Error('Selected MCP server was not found.');
      if (!srv.trustApproved) throw new Error(`MCP server "${srv.name}" is not approved for execution in MCP Hub.`);

      let secretValue: string | null = null;
      if (srv.credentialId) {
        const cred = await getDecryptedCredentialSecret(userId, srv.credentialId);
        secretValue = cred.secret;
        secretsToRedact.push(cred.secret);
      }

      const argsObj = safeJsonParse(
        resolveTemplate(String(cfg.argumentsJson ?? '{}'), context, triggerData, varsMap),
        {},
      ) as Record<string, unknown>;
      const t0 = Date.now();
      try {
        const response = await invokeMcpTool(
          { endpointUrl: srv.endpointUrl, authType: srv.authType, secretValue },
          toolName,
          argsObj,
        );
        await db.insert(mcpCallLogs).values({
          userId,
          serverId: srv.id,
          toolName,
          argsJson: redactSensitiveFields(argsObj, secretsToRedact),
          responseJson: redactSensitiveFields(response, secretsToRedact),
          status: 'success',
          durationMs: Date.now() - t0,
        });
        return { output: response };
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'MCP invocation failed';
        await db.insert(mcpCallLogs).values({
          userId,
          serverId: srv.id,
          toolName,
          argsJson: redactSensitiveFields(argsObj, secretsToRedact),
          status: 'error',
          durationMs: Date.now() - t0,
          errorMessage: errMsg,
        });
        throw err;
      }
    }
    case 'int_app_action': {
      const endpoint = resolveTemplate(String(cfg.endpoint ?? ''), context, triggerData, varsMap).trim();
      const message = resolveTemplate(String(cfg.message ?? ''), context, triggerData, varsMap);
      const service = String(cfg.service ?? 'custom');
      if (!endpoint) {
        throw new Error(`App Action (${service}) requires a valid HTTPS webhook/endpoint URL.`);
      }
      let targetUrl = endpoint;
      let payload: Record<string, unknown> = { text: message };
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      if (service === 'discord') payload = { content: message };
      if (service === 'telegram' && cfg.credentialId) {
        const cred = await getDecryptedCredentialSecret(userId, Number(cfg.credentialId));
        secretsToRedact.push(cred.secret);
        targetUrl = `https://api.telegram.org/bot${cred.secret}/sendMessage`;
        payload = { chat_id: endpoint, text: message };
      } else if (cfg.credentialId && Number(cfg.credentialId) > 0) {
        const cred = await getDecryptedCredentialSecret(userId, Number(cfg.credentialId));
        secretsToRedact.push(cred.secret);
        if (cred.authType === 'bearer') headers['Authorization'] = `Bearer ${cred.secret}`;
      }

      const safeUrl = await assertSafeExternalUrl(targetUrl);
      const res = await fetch(safeUrl.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        redirect: 'error',
      });
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`${service} returned HTTP ${res.status}: ${txt.slice(0, 200)}`);
      }
      return { output: { service, status: res.status, sent: true } };
    }
    case 'int_database': {
      const op = String(cfg.operation ?? 'list');
      const key = String(cfg.key ?? '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
      if (op === 'list') {
        const rows = await db
          .select({ key: workspaceVariables.key, valueText: workspaceVariables.valueText, isSecret: workspaceVariables.isSecret })
          .from(workspaceVariables)
          .where(eq(workspaceVariables.userId, userId));
        return {
          output: rows.map((r) => ({ key: r.key, value: r.isSecret ? '[SECRET]' : r.valueText })),
        };
      }
      if (!key) throw new Error('Workspace Store node requires a variable key.');
      if (op === 'get') {
        return { output: { key, value: varsMap[key] ?? null } };
      }
      const val = resolveTemplate(String(cfg.value ?? ''), context, triggerData, varsMap);
      await db
        .insert(workspaceVariables)
        .values({ userId, key, valueText: val, isSecret: false, description: 'Updated by workflow run' })
        .onConflictDoUpdate({
          target: [workspaceVariables.userId, workspaceVariables.key],
          set: { valueText: val, updatedAt: new Date() },
        });
      varsMap[key] = val;
      return { output: { saved: true, key, length: val.length } };
    }
    case 'int_file': {
      const filename = String(cfg.filename ?? 'output.md');
      const content = resolveTemplate(String(cfg.content ?? ''), context, triggerData, varsMap);
      const format = String(cfg.format ?? 'markdown');
      let formatted = content;
      if (format === 'json') {
        const parsed = safeJsonParse(content, primaryInput);
        formatted = JSON.stringify(parsed, null, 2);
      }
      return { output: { filename, format, bytes: formatted.length, content: formatted } };
    }
    case 'int_notification': {
      const title = resolveTemplate(String(cfg.title ?? 'Notification'), context, triggerData, varsMap);
      const message = resolveTemplate(String(cfg.message ?? ''), context, triggerData, varsMap);
      return {
        output: {
          notification: true,
          title,
          message,
          severity: String(cfg.severity ?? 'info'),
          createdAt: new Date().toISOString(),
        },
      };
    }

    default:
      throw new Error(`Unsupported node type: ${type}`);
  }
}
