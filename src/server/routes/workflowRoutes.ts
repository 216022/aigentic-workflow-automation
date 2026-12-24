import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { executions, workflows, workflowVersions } from '../../db/schema.ts';
import { type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../lib/audit.ts';
import {
  executeWorkflowGraph,
  validateWorkflowGraph,
  type ExecutionLogEntry,
  type NodeExecutionResult,
  type WorkflowEdge,
  type WorkflowNode,
} from '../../lib/workflowEngine.ts';

export const workflowRouter = Router();

const workflowInputSchema = z.object({
  name: z.string().min(1).max(150),
  description: z.string().max(1000).optional().default(''),
  status: z.enum(['draft', 'active', 'paused']).optional().default('draft'),
  nodesJson: z.array(z.unknown()).optional().default([]),
  edgesJson: z.array(z.unknown()).optional().default([]),
  settingsJson: z.record(z.string(), z.unknown()).optional().default({}),
  tagsJson: z.array(z.string()).optional().default([]),
  createVersionSnapshot: z.boolean().optional().default(false),
  versionNote: z.string().max(200).optional(),
});

// List user workflows
workflowRouter.get('/workflows', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select()
      .from(workflows)
      .where(eq(workflows.userId, userId))
      .orderBy(desc(workflows.updatedAt));
    res.json({ workflows: rows });
  } catch (err) {
    console.error('Failed to list workflows:', err);
    res.status(500).json({ error: 'Unable to load workflows.' });
  }
});

// Get single workflow
workflowRouter.get('/workflows/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid workflow ID.' });
    return;
  }
  try {
    const [wf] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.userId, req.dbUser!.id)))
      .limit(1);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    res.json({ workflow: wf });
  } catch (err) {
    console.error('Failed to fetch workflow:', err);
    res.status(500).json({ error: 'Unable to load workflow.' });
  }
});

// Create workflow
workflowRouter.post('/workflows', async (req: AuthRequest, res) => {
  const parsed = workflowInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid workflow payload.', details: parsed.error.flatten() });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const d = parsed.data;
    const webhookToken = crypto.randomBytes(18).toString('base64url');
    const [created] = await db
      .insert(workflows)
      .values({
        userId,
        name: d.name,
        description: d.description,
        status: d.status,
        nodesJson: d.nodesJson,
        edgesJson: d.edgesJson,
        settingsJson: d.settingsJson,
        tagsJson: d.tagsJson,
        version: 1,
        webhookToken,
      })
      .returning();

    await db.insert(workflowVersions).values({
      workflowId: created.id,
      userId,
      version: 1,
      nodesJson: d.nodesJson,
      edgesJson: d.edgesJson,
      note: 'Initial version',
    });

    await writeAuditLog(userId, 'workflow.created', 'workflow', created.id, { name: created.name });
    res.status(201).json({ workflow: created });
  } catch (err) {
    console.error('Failed to create workflow:', err);
    res.status(500).json({ error: 'Unable to create workflow.' });
  }
});

// Update workflow
workflowRouter.put('/workflows/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid workflow ID.' });
    return;
  }
  const parsed = workflowInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid workflow update.', details: parsed.error.flatten() });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const [existing] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }

    const d = parsed.data;
    const nextVersion = d.createVersionSnapshot ? existing.version + 1 : existing.version;
    const [updated] = await db
      .update(workflows)
      .set({
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.nodesJson !== undefined ? { nodesJson: d.nodesJson } : {}),
        ...(d.edgesJson !== undefined ? { edgesJson: d.edgesJson } : {}),
        ...(d.settingsJson !== undefined ? { settingsJson: d.settingsJson } : {}),
        ...(d.tagsJson !== undefined ? { tagsJson: d.tagsJson } : {}),
        version: nextVersion,
        updatedAt: new Date(),
      })
      .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
      .returning();

    if (d.createVersionSnapshot) {
      await db.insert(workflowVersions).values({
        workflowId: id,
        userId,
        version: nextVersion,
        nodesJson: updated.nodesJson,
        edgesJson: updated.edgesJson,
        note: d.versionNote || `Snapshot v${nextVersion}`,
      });
    }

    res.json({ workflow: updated });
  } catch (err) {
    console.error('Failed to update workflow:', err);
    res.status(500).json({ error: 'Unable to save workflow.' });
  }
});

// Duplicate workflow
workflowRouter.post('/workflows/:id/duplicate', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const userId = req.dbUser!.id;
    const [orig] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
      .limit(1);
    if (!orig) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    const [copy] = await db
      .insert(workflows)
      .values({
        userId,
        name: `${orig.name} (Copy)`,
        description: orig.description,
        status: 'draft',
        nodesJson: orig.nodesJson,
        edgesJson: orig.edgesJson,
        settingsJson: orig.settingsJson,
        tagsJson: orig.tagsJson,
        version: 1,
        webhookToken: crypto.randomBytes(18).toString('base64url'),
      })
      .returning();
    res.status(201).json({ workflow: copy });
  } catch (err) {
    console.error('Failed to duplicate workflow:', err);
    res.status(500).json({ error: 'Unable to duplicate workflow.' });
  }
});

// Delete workflow
workflowRouter.delete('/workflows/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const userId = req.dbUser!.id;
    const deleted = await db
      .delete(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
      .returning({ id: workflows.id });
    if (!deleted.length) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    await writeAuditLog(userId, 'workflow.deleted', 'workflow', id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete workflow:', err);
    res.status(500).json({ error: 'Unable to delete workflow.' });
  }
});

// Version history
workflowRouter.get('/workflows/:id/versions', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const rows = await db
      .select()
      .from(workflowVersions)
      .where(and(eq(workflowVersions.workflowId, id), eq(workflowVersions.userId, req.dbUser!.id)))
      .orderBy(desc(workflowVersions.version));
    res.json({ versions: rows });
  } catch (err) {
    console.error('Failed to load versions:', err);
    res.status(500).json({ error: 'Unable to load version history.' });
  }
});

// Validate workflow graph
workflowRouter.post('/workflows/validate', (req: AuthRequest, res) => {
  const nodes = Array.isArray(req.body?.nodes) ? (req.body.nodes as WorkflowNode[]) : [];
  const edges = Array.isArray(req.body?.edges) ? (req.body.edges as WorkflowEdge[]) : [];
  res.json(validateWorkflowGraph(nodes, edges));
});

// Run workflow (creates execution row immediately and runs DAG engine asynchronously/inline)
workflowRouter.post('/workflows/:id/run', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid workflow ID.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const [wf] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, id), eq(workflows.userId, userId)))
      .limit(1);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }

    const triggerPayload = req.body?.payload ?? {};
    const wait = req.body?.wait !== false;
    const nodes = Array.isArray(req.body?.nodesOverride)
      ? (req.body.nodesOverride as WorkflowNode[])
      : (wf.nodesJson as WorkflowNode[]);
    const edges = Array.isArray(req.body?.edgesOverride)
      ? (req.body.edgesOverride as WorkflowEdge[])
      : (wf.edgesJson as WorkflowEdge[]);

    const [execRow] = await db
      .insert(executions)
      .values({
        userId,
        workflowId: wf.id,
        workflowName: wf.name,
        triggerType: 'manual',
        status: 'queued',
        inputJson: triggerPayload,
      })
      .returning();

    await writeAuditLog(userId, 'workflow.executed', 'execution', execRow.id, { workflowId: wf.id });

    const jobPromise = executeWorkflowGraph({
      executionId: execRow.id,
      userId,
      nodes,
      edges,
      triggerPayload,
    });

    if (wait) {
      await jobPromise;
      const [fresh] = await db
        .select()
        .from(executions)
        .where(and(eq(executions.id, execRow.id), eq(executions.userId, userId)))
        .limit(1);
      res.json({ execution: fresh });
    } else {
      jobPromise.catch((err) => console.error('Background workflow run error:', err));
      res.status(202).json({ execution: execRow });
    }
  } catch (err) {
    console.error('Failed to run workflow:', err);
    res.status(500).json({ error: 'Unable to execute workflow.' });
  }
});

// Executions list
workflowRouter.get('/executions', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const workflowIdFilter = req.query.workflowId ? Number(req.query.workflowId) : 0;

    const conditions = [eq(executions.userId, userId)];
    if (statusFilter && statusFilter !== 'all') conditions.push(eq(executions.status, statusFilter));
    if (workflowIdFilter > 0) conditions.push(eq(executions.workflowId, workflowIdFilter));

    const rows = await db
      .select()
      .from(executions)
      .where(and(...conditions))
      .orderBy(desc(executions.startedAt))
      .limit(100);
    res.json({ executions: rows });
  } catch (err) {
    console.error('Failed to list executions:', err);
    res.status(500).json({ error: 'Unable to load executions.' });
  }
});

// Single execution detail
workflowRouter.get('/executions/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const [row] = await db
      .select()
      .from(executions)
      .where(and(eq(executions.id, id), eq(executions.userId, req.dbUser!.id)))
      .limit(1);
    if (!row) {
      res.status(404).json({ error: 'Execution not found.' });
      return;
    }
    res.json({ execution: row });
  } catch (err) {
    console.error('Failed to load execution:', err);
    res.status(500).json({ error: 'Unable to load execution.' });
  }
});

// Cancel running/waiting execution
workflowRouter.post('/executions/:id/cancel', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const [updated] = await db
      .update(executions)
      .set({ status: 'cancelled', completedAt: new Date(), errorMessage: 'Cancelled by user.' })
      .where(and(eq(executions.id, id), eq(executions.userId, req.dbUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Execution not found.' });
      return;
    }
    res.json({ execution: updated });
  } catch (err) {
    console.error('Failed to cancel execution:', err);
    res.status(500).json({ error: 'Unable to cancel execution.' });
  }
});

// Retry failed/cancelled execution
workflowRouter.post('/executions/:id/retry', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const userId = req.dbUser!.id;
    const [orig] = await db
      .select()
      .from(executions)
      .where(and(eq(executions.id, id), eq(executions.userId, userId)))
      .limit(1);
    if (!orig || !orig.workflowId) {
      res.status(404).json({ error: 'Original workflow no longer exists.' });
      return;
    }
    const [wf] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, orig.workflowId), eq(workflows.userId, userId)))
      .limit(1);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    const [retryRow] = await db
      .insert(executions)
      .values({
        userId,
        workflowId: wf.id,
        workflowName: wf.name,
        triggerType: 'manual',
        status: 'queued',
        inputJson: orig.inputJson,
      })
      .returning();
    await executeWorkflowGraph({
      executionId: retryRow.id,
      userId,
      nodes: wf.nodesJson as WorkflowNode[],
      edges: wf.edgesJson as WorkflowEdge[],
      triggerPayload: orig.inputJson,
    });
    const [fresh] = await db
      .select()
      .from(executions)
      .where(and(eq(executions.id, retryRow.id), eq(executions.userId, userId)))
      .limit(1);
    res.json({ execution: fresh });
  } catch (err) {
    console.error('Failed to retry execution:', err);
    res.status(500).json({ error: 'Unable to retry execution.' });
  }
});

// Approve or Reject paused Human Approval execution
workflowRouter.post('/executions/:id/approve', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const approved = Boolean(req.body?.approved);
  try {
    const userId = req.dbUser!.id;
    const [execRow] = await db
      .select()
      .from(executions)
      .where(and(eq(executions.id, id), eq(executions.userId, userId)))
      .limit(1);
    if (!execRow || execRow.status !== 'waiting_approval' || !execRow.pausedNodeId || !execRow.workflowId) {
      res.status(400).json({ error: 'Execution is not waiting for approval.' });
      return;
    }
    const [wf] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, execRow.workflowId), eq(workflows.userId, userId)))
      .limit(1);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }

    await executeWorkflowGraph({
      executionId: execRow.id,
      userId,
      nodes: wf.nodesJson as WorkflowNode[],
      edges: wf.edgesJson as WorkflowEdge[],
      triggerPayload: execRow.inputJson,
      resumeFromNodeId: execRow.pausedNodeId,
      approved,
      existingResults: (execRow.nodeResultsJson as Record<string, NodeExecutionResult>) ?? {},
      existingLogs: (execRow.logsJson as ExecutionLogEntry[]) ?? [],
    });

    const [fresh] = await db
      .select()
      .from(executions)
      .where(and(eq(executions.id, execRow.id), eq(executions.userId, userId)))
      .limit(1);
    res.json({ execution: fresh });
  } catch (err) {
    console.error('Approval resume failed:', err);
    res.status(500).json({ error: 'Unable to process approval.' });
  }
});
