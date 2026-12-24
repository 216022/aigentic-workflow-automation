import crypto from 'node:crypto';
import { Router } from 'express';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  agents,
  auditLogs,
  credentials,
  executions,
  mcpCallLogs,
  mcpServers,
  templates,
  userIntegrations,
  users,
  workflows,
  workspaceVariables,
} from '../../db/schema.ts';
import { type AuthRequest } from '../../middleware/auth.ts';
import { decryptSecret, encryptSecret, maskSecret, redactSensitiveFields } from '../../lib/crypto.ts';
import { assertSafeExternalUrl } from '../../lib/ssrf.ts';
import { discoverMcpTools, invokeMcpTool } from '../../lib/mcpClient.ts';
import { writeAuditLog } from '../../lib/audit.ts';
import { INITIAL_TEMPLATES } from '../../shared/templatesSeed.ts';
import { INTEGRATIONS_CATALOG } from '../../shared/integrationsCatalog.ts';

export const platformRouter = Router();

let templatesSeeded = false;
async function ensureTemplatesSeeded(): Promise<void> {
  if (templatesSeeded) return;
  try {
    for (const tpl of INITIAL_TEMPLATES) {
      await db
        .insert(templates)
        .values({
          authorName: 'FlowForge Team',
          title: tpl.title,
          description: tpl.description,
          category: tpl.category,
          tagsJson: tpl.tags,
          nodesJson: tpl.nodes,
          edgesJson: tpl.edges,
          requiredIntegrationsJson: tpl.requiredIntegrations,
          isPublic: true,
          shareToken: tpl.shareToken,
        })
        .onConflictDoNothing({ target: templates.shareToken });
    }
    templatesSeeded = true;
  } catch (err) {
    console.error('Template seeding check failed:', err);
  }
}

// Overview real PostgreSQL metrics
platformRouter.get('/overview', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [wfRows, agentRows, credRows, mcpRows, execRows] = await Promise.all([
      db.select({ id: workflows.id, status: workflows.status, name: workflows.name, updatedAt: workflows.updatedAt }).from(workflows).where(eq(workflows.userId, userId)).orderBy(desc(workflows.updatedAt)),
      db.select({ id: agents.id, name: agents.name }).from(agents).where(eq(agents.userId, userId)),
      db.select({ id: credentials.id }).from(credentials).where(eq(credentials.userId, userId)),
      db.select({ id: mcpServers.id, status: mcpServers.status }).from(mcpServers).where(eq(mcpServers.userId, userId)),
      db.select().from(executions).where(eq(executions.userId, userId)).orderBy(desc(executions.startedAt)).limit(50),
    ]);

    const succeeded = execRows.filter((e) => e.status === 'succeeded').length;
    const failed = execRows.filter((e) => e.status === 'failed').length;
    const waitingApproval = execRows.filter((e) => e.status === 'waiting_approval').length;
    const completedTotal = succeeded + failed;

    // Build real 7-day execution volume buckets from actual DB timestamps
    const buckets = new Map<string, { day: string; succeeded: number; failed: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      buckets.set(key, {
        day: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        succeeded: 0,
        failed: 0,
      });
    }
    for (const ex of execRows) {
      const key = new Date(ex.startedAt).toISOString().slice(0, 10);
      const b = buckets.get(key);
      if (b) {
        if (ex.status === 'succeeded') b.succeeded++;
        else if (ex.status === 'failed') b.failed++;
      }
    }

    res.json({
      stats: {
        totalWorkflows: wfRows.length,
        activeWorkflows: wfRows.filter((w) => w.status === 'active').length,
        totalAgents: agentRows.length,
        totalCredentials: credRows.length,
        connectedMcpServers: mcpRows.filter((m) => m.status === 'connected').length,
        totalExecutions: execRows.length,
        waitingApproval,
        successRate: completedTotal > 0 ? Math.round((succeeded / completedTotal) * 100) : null,
        monthlyRunLimit: req.dbUser!.monthlyRunLimit,
      },
      chart: Array.from(buckets.values()),
      recentExecutions: execRows.slice(0, 8),
      recentWorkflows: wfRows.slice(0, 6),
    });
  } catch (err) {
    console.error('Failed to load overview:', err);
    res.status(500).json({ error: 'Unable to load workspace overview.' });
  }
});

// Profile & settings
platformRouter.get('/me', async (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

platformRouter.put('/me', async (req: AuthRequest, res) => {
  const schema = z.object({
    displayName: z.string().min(1).max(120).optional(),
    bio: z.string().max(400).optional(),
    theme: z.enum(['light', 'dark']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.displayName !== undefined ? { displayName: parsed.data.displayName } : {}),
        ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio } : {}),
        ...(parsed.data.theme !== undefined ? { theme: parsed.data.theme } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    res.json({ user: updated });
  } catch (err) {
    console.error('Failed to update profile:', err);
    res.status(500).json({ error: 'Unable to save profile.' });
  }
});

// Credentials Vault (AES-256-GCM; NEVER returns decrypted secret values)
platformRouter.get('/credentials', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: credentials.id,
        name: credentials.name,
        serviceType: credentials.serviceType,
        authType: credentials.authType,
        maskedPreview: credentials.maskedPreview,
        createdAt: credentials.createdAt,
        updatedAt: credentials.updatedAt,
      })
      .from(credentials)
      .where(eq(credentials.userId, req.dbUser!.id))
      .orderBy(desc(credentials.updatedAt));
    res.json({ credentials: rows });
  } catch (err) {
    console.error('Failed to list credentials:', err);
    res.status(500).json({ error: 'Unable to load credentials.' });
  }
});

platformRouter.post('/credentials', async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120),
    serviceType: z.string().min(1).max(80),
    authType: z.enum(['api_key', 'bearer', 'webhook', 'basic', 'oauth2']),
    secretValue: z.string().min(1).max(4000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide credential name, service, type, and secret value.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const encrypted = encryptSecret(parsed.data.secretValue);
    const [created] = await db
      .insert(credentials)
      .values({
        userId,
        name: parsed.data.name,
        serviceType: parsed.data.serviceType,
        authType: parsed.data.authType,
        encryptedData: encrypted.encryptedData,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        maskedPreview: maskSecret(parsed.data.secretValue),
      })
      .returning({
        id: credentials.id,
        name: credentials.name,
        serviceType: credentials.serviceType,
        authType: credentials.authType,
        maskedPreview: credentials.maskedPreview,
        createdAt: credentials.createdAt,
        updatedAt: credentials.updatedAt,
      });

    await writeAuditLog(userId, 'credential.created', 'credential', created.id, {
      name: created.name,
      serviceType: created.serviceType,
    });
    res.status(201).json({ credential: created });
  } catch (err) {
    console.error('Failed to store credential:', err);
    res.status(500).json({ error: 'Unable to save encrypted credential.' });
  }
});

platformRouter.delete('/credentials/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    const userId = req.dbUser!.id;
    const deleted = await db
      .delete(credentials)
      .where(and(eq(credentials.id, id), eq(credentials.userId, userId)))
      .returning({ id: credentials.id });
    if (!deleted.length) {
      res.status(404).json({ error: 'Credential not found.' });
      return;
    }
    await writeAuditLog(userId, 'credential.deleted', 'credential', id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete credential:', err);
    res.status(500).json({ error: 'Unable to delete credential.' });
  }
});

// Workspace Variables
platformRouter.get('/variables', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: workspaceVariables.id,
        key: workspaceVariables.key,
        valueText: workspaceVariables.valueText,
        isSecret: workspaceVariables.isSecret,
        description: workspaceVariables.description,
        updatedAt: workspaceVariables.updatedAt,
      })
      .from(workspaceVariables)
      .where(eq(workspaceVariables.userId, req.dbUser!.id))
      .orderBy(workspaceVariables.key);
    res.json({
      variables: rows.map((r) => ({
        ...r,
        valueText: r.isSecret ? '••••••••' : r.valueText,
      })),
    });
  } catch (err) {
    console.error('Failed to list variables:', err);
    res.status(500).json({ error: 'Unable to load variables.' });
  }
});

platformRouter.post('/variables', async (req: AuthRequest, res) => {
  const schema = z.object({
    key: z.string().min(1).max(80).regex(/^[A-Za-z_][A-Za-z0-9_]*$/),
    value: z.string().max(4000),
    isSecret: z.boolean().optional().default(false),
    description: z.string().max(300).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Variable keys must use letters, numbers, and underscores only.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const keyUpper = parsed.data.key.toUpperCase();
    const enc = parsed.data.isSecret ? encryptSecret(parsed.data.value) : null;
    const [saved] = await db
      .insert(workspaceVariables)
      .values({
        userId,
        key: keyUpper,
        valueText: parsed.data.isSecret ? '' : parsed.data.value,
        isSecret: parsed.data.isSecret,
        encryptedValue: enc?.encryptedData ?? null,
        iv: enc?.iv ?? null,
        authTag: enc?.authTag ?? null,
        description: parsed.data.description,
      })
      .onConflictDoUpdate({
        target: [workspaceVariables.userId, workspaceVariables.key],
        set: {
          valueText: parsed.data.isSecret ? '' : parsed.data.value,
          isSecret: parsed.data.isSecret,
          encryptedValue: enc?.encryptedData ?? null,
          iv: enc?.iv ?? null,
          authTag: enc?.authTag ?? null,
          description: parsed.data.description,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: workspaceVariables.id,
        key: workspaceVariables.key,
        valueText: workspaceVariables.valueText,
        isSecret: workspaceVariables.isSecret,
        description: workspaceVariables.description,
        updatedAt: workspaceVariables.updatedAt,
      });

    res.status(201).json({
      variable: { ...saved, valueText: saved.isSecret ? '••••••••' : saved.valueText },
    });
  } catch (err) {
    console.error('Failed to save variable:', err);
    res.status(500).json({ error: 'Unable to save variable.' });
  }
});

platformRouter.delete('/variables/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .delete(workspaceVariables)
      .where(and(eq(workspaceVariables.id, id), eq(workspaceVariables.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete variable:', err);
    res.status(500).json({ error: 'Unable to delete variable.' });
  }
});

// MCP Hub
platformRouter.get('/mcp/servers', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [servers, logs] = await Promise.all([
      db.select().from(mcpServers).where(eq(mcpServers.userId, userId)).orderBy(desc(mcpServers.updatedAt)),
      db.select().from(mcpCallLogs).where(eq(mcpCallLogs.userId, userId)).orderBy(desc(mcpCallLogs.createdAt)).limit(40),
    ]);
    res.json({ servers, logs });
  } catch (err) {
    console.error('Failed to load MCP servers:', err);
    res.status(500).json({ error: 'Unable to load MCP servers.' });
  }
});

platformRouter.post('/mcp/servers', async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(1).max(120),
    description: z.string().max(400).optional().default(''),
    transport: z.enum(['http_jsonrpc', 'sse']).optional().default('http_jsonrpc'),
    endpointUrl: z.string().url().max(500),
    authType: z.enum(['none', 'bearer', 'api_key_header']).optional().default('none'),
    credentialId: z.number().int().positive().nullable().optional(),
    trustApproved: z.boolean().optional().default(false),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid server name and HTTPS endpoint URL.' });
    return;
  }
  try {
    await assertSafeExternalUrl(parsed.data.endpointUrl);
    const userId = req.dbUser!.id;
    const [created] = await db
      .insert(mcpServers)
      .values({
        userId,
        name: parsed.data.name,
        description: parsed.data.description,
        transport: parsed.data.transport,
        endpointUrl: parsed.data.endpointUrl,
        authType: parsed.data.authType,
        credentialId: parsed.data.credentialId ?? null,
        trustApproved: parsed.data.trustApproved,
        status: 'disconnected',
      })
      .returning();
    await writeAuditLog(userId, 'mcp.server_added', 'mcp_server', created.id, { name: created.name });
    res.status(201).json({ server: created });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add MCP server.' });
  }
});

platformRouter.put('/mcp/servers/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(1).max(120).optional(),
    description: z.string().max(400).optional(),
    trustApproved: z.boolean().optional(),
    enabledToolsJson: z.array(z.string()).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid MCP update payload.' });
    return;
  }
  try {
    const [updated] = await db
      .update(mcpServers)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, req.dbUser!.id)))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'MCP server not found.' });
      return;
    }
    res.json({ server: updated });
  } catch (err) {
    console.error('Failed to update MCP server:', err);
    res.status(500).json({ error: 'Unable to update MCP server.' });
  }
});

platformRouter.post('/mcp/servers/:id/discover', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.dbUser!.id;
  try {
    const [srv] = await db
      .select()
      .from(mcpServers)
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, userId)))
      .limit(1);
    if (!srv) {
      res.status(404).json({ error: 'MCP server not found.' });
      return;
    }

    let secretValue: string | null = null;
    if (srv.credentialId) {
      const [cred] = await db
        .select()
        .from(credentials)
        .where(and(eq(credentials.id, srv.credentialId), eq(credentials.userId, userId)))
        .limit(1);
      if (cred) {
        secretValue = decryptSecret({ encryptedData: cred.encryptedData, iv: cred.iv, authTag: cred.authTag });
      }
    }

    const { serverInfo, tools } = await discoverMcpTools({
      endpointUrl: srv.endpointUrl,
      authType: srv.authType,
      secretValue,
    });
    const enabledNames = tools.map((t) => t.name);
    const [updated] = await db
      .update(mcpServers)
      .set({
        status: 'connected',
        lastTestedAt: new Date(),
        lastError: null,
        discoveredToolsJson: tools,
        enabledToolsJson:
          Array.isArray(srv.enabledToolsJson) && srv.enabledToolsJson.length > 0
            ? srv.enabledToolsJson
            : enabledNames,
        updatedAt: new Date(),
      })
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, userId)))
      .returning();

    res.json({ server: updated, serverInfo, tools });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Discovery failed.';
    await db
      .update(mcpServers)
      .set({ status: 'error', lastTestedAt: new Date(), lastError: msg, updatedAt: new Date() })
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, userId)));
    res.status(502).json({ error: msg });
  }
});

platformRouter.post('/mcp/servers/:id/invoke', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    toolName: z.string().min(1),
    args: z.record(z.string(), z.unknown()).optional().default({}),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a tool name and JSON arguments.' });
    return;
  }
  const userId = req.dbUser!.id;
  const t0 = Date.now();
  try {
    const [srv] = await db
      .select()
      .from(mcpServers)
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, userId)))
      .limit(1);
    if (!srv) {
      res.status(404).json({ error: 'MCP server not found.' });
      return;
    }
    if (!srv.trustApproved) {
      res.status(403).json({ error: 'Approve this MCP server in MCP Hub before invoking tools.' });
      return;
    }
    let secretValue: string | null = null;
    if (srv.credentialId) {
      const [cred] = await db
        .select()
        .from(credentials)
        .where(and(eq(credentials.id, srv.credentialId), eq(credentials.userId, userId)))
        .limit(1);
      if (cred) {
        secretValue = decryptSecret({ encryptedData: cred.encryptedData, iv: cred.iv, authTag: cred.authTag });
      }
    }
    const response = await invokeMcpTool(
      { endpointUrl: srv.endpointUrl, authType: srv.authType, secretValue },
      parsed.data.toolName,
      parsed.data.args,
    );
    await db.insert(mcpCallLogs).values({
      userId,
      serverId: srv.id,
      toolName: parsed.data.toolName,
      argsJson: redactSensitiveFields(parsed.data.args),
      responseJson: redactSensitiveFields(response),
      status: 'success',
      durationMs: Date.now() - t0,
    });
    res.json({ response, durationMs: Date.now() - t0 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Tool invocation failed.';
    await db.insert(mcpCallLogs).values({
      userId,
      serverId: id,
      toolName: parsed.data.toolName,
      argsJson: redactSensitiveFields(parsed.data.args),
      status: 'error',
      durationMs: Date.now() - t0,
      errorMessage: msg,
    });
    res.status(502).json({ error: msg });
  }
});

platformRouter.delete('/mcp/servers/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .delete(mcpServers)
      .where(and(eq(mcpServers.id, id), eq(mcpServers.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete MCP server:', err);
    res.status(500).json({ error: 'Unable to disconnect server.' });
  }
});

// Integrations Marketplace state
platformRouter.get('/integrations', async (req: AuthRequest, res) => {
  try {
    const connected = await db
      .select()
      .from(userIntegrations)
      .where(eq(userIntegrations.userId, req.dbUser!.id));
    res.json({ catalog: INTEGRATIONS_CATALOG, userIntegrations: connected });
  } catch (err) {
    console.error('Failed to load integrations:', err);
    res.status(500).json({ error: 'Unable to load integrations.' });
  }
});

platformRouter.post('/integrations/:integrationId/connect', async (req: AuthRequest, res) => {
  const integrationId = req.params.integrationId;
  const schema = z.object({
    credentialId: z.number().int().positive().nullable().optional(),
    testUrl: z.string().url().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid integration connection request.' });
    return;
  }
  const userId = req.dbUser!.id;
  try {
    let status = 'configured';
    let lastError: string | null = null;
    if (parsed.data.testUrl) {
      const safe = await assertSafeExternalUrl(parsed.data.testUrl);
      const r = await fetch(safe.toString(), { method: 'HEAD', redirect: 'error' });
      status = r.ok || r.status === 405 ? 'connected' : 'error';
      if (status === 'error') lastError = `Endpoint returned HTTP ${r.status}`;
    } else if (integrationId === 'google-gemini' || integrationId === 'webhooks' || integrationId === 'http-rest') {
      status = 'connected';
    }

    const [saved] = await db
      .insert(userIntegrations)
      .values({
        userId,
        integrationId,
        status,
        credentialId: parsed.data.credentialId ?? null,
        lastTestedAt: new Date(),
        lastError,
      })
      .onConflictDoUpdate({
        target: [userIntegrations.userId, userIntegrations.integrationId],
        set: {
          status,
          credentialId: parsed.data.credentialId ?? null,
          lastTestedAt: new Date(),
          lastError,
          updatedAt: new Date(),
        },
      })
      .returning();
    res.json({ integration: saved });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to test integration.' });
  }
});

// Templates Marketplace
platformRouter.get('/templates', async (req: AuthRequest, res) => {
  try {
    await ensureTemplatesSeeded();
    const userId = req.dbUser!.id;
    const rows = await db
      .select()
      .from(templates)
      .where(or(eq(templates.isPublic, true), eq(templates.authorUserId, userId)))
      .orderBy(desc(templates.cloneCount), desc(templates.createdAt));
    res.json({ templates: rows });
  } catch (err) {
    console.error('Failed to load templates:', err);
    res.status(500).json({ error: 'Unable to load templates.' });
  }
});

platformRouter.post('/templates/:id/clone', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.dbUser!.id;
  try {
    const [tpl] = await db
      .select()
      .from(templates)
      .where(and(eq(templates.id, id), or(eq(templates.isPublic, true), eq(templates.authorUserId, userId))))
      .limit(1);
    if (!tpl) {
      res.status(404).json({ error: 'Template not found.' });
      return;
    }

    const [created] = await db
      .insert(workflows)
      .values({
        userId,
        name: tpl.title,
        description: tpl.description,
        status: 'draft',
        nodesJson: tpl.nodesJson,
        edgesJson: tpl.edgesJson,
        tagsJson: tpl.tagsJson,
        version: 1,
        webhookToken: crypto.randomBytes(18).toString('base64url'),
      })
      .returning();

    await db
      .update(templates)
      .set({ cloneCount: sql`${templates.cloneCount} + 1` })
      .where(eq(templates.id, tpl.id));

    res.status(201).json({ workflow: created });
  } catch (err) {
    console.error('Failed to clone template:', err);
    res.status(500).json({ error: 'Unable to clone template.' });
  }
});

platformRouter.post('/templates/publish', async (req: AuthRequest, res) => {
  const schema = z.object({
    workflowId: z.number().int().positive(),
    title: z.string().min(3).max(120),
    description: z.string().min(10).max(500),
    category: z.string().min(2).max(60),
    isPublic: z.boolean().optional().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide title, description, category, and workflow ID.' });
    return;
  }
  const userId = req.dbUser!.id;
  try {
    const [wf] = await db
      .select()
      .from(workflows)
      .where(and(eq(workflows.id, parsed.data.workflowId), eq(workflows.userId, userId)))
      .limit(1);
    if (!wf) {
      res.status(404).json({ error: 'Workflow not found.' });
      return;
    }
    const [created] = await db
      .insert(templates)
      .values({
        authorUserId: userId,
        authorName: req.dbUser!.displayName || 'FlowForge Creator',
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        tagsJson: wf.tagsJson,
        nodesJson: wf.nodesJson,
        edgesJson: wf.edgesJson,
        requiredIntegrationsJson: [],
        isPublic: parsed.data.isPublic,
        shareToken: `tpl-${crypto.randomBytes(6).toString('hex')}`,
      })
      .returning();
    res.status(201).json({ template: created });
  } catch (err) {
    console.error('Failed to publish template:', err);
    res.status(500).json({ error: 'Unable to publish template.' });
  }
});

// Audit logs
platformRouter.get('/audit-logs', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.userId, req.dbUser!.id))
      .orderBy(desc(auditLogs.createdAt))
      .limit(50);
    res.json({ logs: rows });
  } catch (err) {
    console.error('Failed to load audit logs:', err);
    res.status(500).json({ error: 'Unable to load audit logs.' });
  }
});

// Notifications derived from real executions & pending approvals
platformRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: executions.id,
        workflowName: executions.workflowName,
        status: executions.status,
        errorMessage: executions.errorMessage,
        startedAt: executions.startedAt,
      })
      .from(executions)
      .where(eq(executions.userId, req.dbUser!.id))
      .orderBy(desc(executions.startedAt))
      .limit(12);
    const items = rows.map((r) => ({
      id: r.id,
      type: r.status === 'waiting_approval' ? 'approval' : r.status === 'failed' ? 'error' : 'info',
      title:
        r.status === 'waiting_approval'
          ? `Approval required: ${r.workflowName}`
          : r.status === 'failed'
            ? `Failed: ${r.workflowName}`
            : `${r.status === 'succeeded' ? 'Completed' : 'Running'}: ${r.workflowName}`,
      detail: r.errorMessage || `Execution #${r.id}`,
      timestamp: r.startedAt,
    }));
    res.json({ notifications: items });
  } catch (err) {
    console.error('Failed to load notifications:', err);
    res.status(500).json({ error: 'Unable to load notifications.' });
  }
});

// Full workspace data export (excludes encrypted raw key material!)
platformRouter.get('/export', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [wfRows, agentRows, varRows, mcpRows, execRows] = await Promise.all([
      db.select().from(workflows).where(eq(workflows.userId, userId)),
      db.select().from(agents).where(eq(agents.userId, userId)),
      db.select({ key: workspaceVariables.key, description: workspaceVariables.description, isSecret: workspaceVariables.isSecret }).from(workspaceVariables).where(eq(workspaceVariables.userId, userId)),
      db.select({ id: mcpServers.id, name: mcpServers.name, endpointUrl: mcpServers.endpointUrl, transport: mcpServers.transport }).from(mcpServers).where(eq(mcpServers.userId, userId)),
      db.select().from(executions).where(eq(executions.userId, userId)).limit(200),
    ]);
    res.json({
      exportedAt: new Date().toISOString(),
      workspace: req.dbUser!.email,
      workflows: wfRows,
      agents: agentRows,
      variables: varRows,
      mcpServers: mcpRows,
      executions: execRows,
    });
  } catch (err) {
    console.error('Export failed:', err);
    res.status(500).json({ error: 'Unable to export workspace data.' });
  }
});

// Delete account & cascade all isolated workspace records
platformRouter.delete('/account', async (req: AuthRequest, res) => {
  try {
    await db.delete(users).where(eq(users.id, req.dbUser!.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Account deletion failed:', err);
    res.status(500).json({ error: 'Unable to delete account.' });
  }
});
