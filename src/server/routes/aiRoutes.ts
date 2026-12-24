import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { agents, credentials, knowledgeChunks, mcpCallLogs, mcpServers } from '../../db/schema.ts';
import { type AuthRequest } from '../../middleware/auth.ts';
import {
  cosineSimilarity,
  generateEmbedding,
  generateStructuredJson,
  getGeminiClient,
  resolveSafeModel,
} from '../../lib/gemini.ts';
import { NODE_CATALOG, NODE_MAP } from '../../shared/nodeCatalog.ts';
import { decryptSecret, redactSensitiveFields } from '../../lib/crypto.ts';
import { invokeMcpTool, type McpToolSchema } from '../../lib/mcpClient.ts';
import { writeAuditLog } from '../../lib/audit.ts';
import { validateWorkflowGraph, type WorkflowEdge, type WorkflowNode } from '../../lib/workflowEngine.ts';

export const aiRouter = Router();

const agentSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).optional().default(''),
  systemInstruction: z.string().max(8000).optional().default(''),
  modelProvider: z.string().max(60).optional().default('gemini'),
  modelName: z.string().max(80).optional().default('gemini-helium'),
  thinkingLevel: z.enum(['minimal', 'low', 'medium', 'high']).optional().default('medium'),
  temperature: z.number().min(0).max(2).optional().default(0.4),
  maxSteps: z.number().int().min(1).max(12).optional().default(6),
  timeoutSeconds: z.number().int().min(5).max(120).optional().default(45),
  retryCount: z.number().int().min(0).max(3).optional().default(1),
  outputFormat: z.enum(['text', 'json', 'markdown']).optional().default('text'),
  outputSchemaJson: z.unknown().optional(),
  toolsJson: z.array(z.string()).optional().default([]),
  mcpServerIdsJson: z.array(z.number().int()).optional().default([]),
  memoryEnabled: z.boolean().optional().default(true),
  knowledgeBase: z.string().max(20000).optional().default(''),
});

// List agents
aiRouter.get('/agents', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select()
      .from(agents)
      .where(eq(agents.userId, userId))
      .orderBy(desc(agents.updatedAt));
    res.json({ agents: rows });
  } catch (err) {
    console.error('Failed to list agents:', err);
    res.status(500).json({ error: 'Unable to load AI agents.' });
  }
});

// Create agent
aiRouter.post('/agents', async (req: AuthRequest, res) => {
  const parsed = agentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid agent configuration.', details: parsed.error.flatten() });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const data = parsed.data;
    const [created] = await db
      .insert(agents)
      .values({
        userId,
        name: data.name,
        description: data.description,
        systemInstruction: data.systemInstruction,
        modelProvider: data.modelProvider,
        modelName: resolveSafeModel(data.modelName),
        thinkingLevel: data.thinkingLevel,
        temperature: data.temperature,
        maxSteps: data.maxSteps,
        timeoutSeconds: data.timeoutSeconds,
        retryCount: data.retryCount,
        outputFormat: data.outputFormat,
        outputSchemaJson: data.outputSchemaJson ?? null,
        toolsJson: data.toolsJson,
        mcpServerIdsJson: data.mcpServerIdsJson,
        memoryEnabled: data.memoryEnabled,
        knowledgeBase: data.knowledgeBase,
      })
      .returning();

    await writeAuditLog(userId, 'agent.created', 'agent', created.id, { name: created.name });
    res.status(201).json({ agent: created });
  } catch (err) {
    console.error('Failed to create agent:', err);
    res.status(500).json({ error: 'Unable to create AI agent.' });
  }
});

// Update agent
aiRouter.put('/agents/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid agent ID.' });
    return;
  }
  const parsed = agentSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid agent update.', details: parsed.error.flatten() });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const data = parsed.data;
    const [updated] = await db
      .update(agents)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.systemInstruction !== undefined ? { systemInstruction: data.systemInstruction } : {}),
        ...(data.modelProvider !== undefined ? { modelProvider: data.modelProvider } : {}),
        ...(data.modelName !== undefined ? { modelName: resolveSafeModel(data.modelName) } : {}),
        ...(data.thinkingLevel !== undefined ? { thinkingLevel: data.thinkingLevel } : {}),
        ...(data.temperature !== undefined ? { temperature: data.temperature } : {}),
        ...(data.maxSteps !== undefined ? { maxSteps: data.maxSteps } : {}),
        ...(data.timeoutSeconds !== undefined ? { timeoutSeconds: data.timeoutSeconds } : {}),
        ...(data.retryCount !== undefined ? { retryCount: data.retryCount } : {}),
        ...(data.outputFormat !== undefined ? { outputFormat: data.outputFormat } : {}),
        ...(data.outputSchemaJson !== undefined ? { outputSchemaJson: data.outputSchemaJson } : {}),
        ...(data.toolsJson !== undefined ? { toolsJson: data.toolsJson } : {}),
        ...(data.mcpServerIdsJson !== undefined ? { mcpServerIdsJson: data.mcpServerIdsJson } : {}),
        ...(data.memoryEnabled !== undefined ? { memoryEnabled: data.memoryEnabled } : {}),
        ...(data.knowledgeBase !== undefined ? { knowledgeBase: data.knowledgeBase } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(agents.id, id), eq(agents.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    res.json({ agent: updated });
  } catch (err) {
    console.error('Failed to update agent:', err);
    res.status(500).json({ error: 'Unable to update AI agent.' });
  }
});

// Delete agent
aiRouter.delete('/agents/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid agent ID.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const deleted = await db
      .delete(agents)
      .where(and(eq(agents.id, id), eq(agents.userId, userId)))
      .returning({ id: agents.id });
    if (!deleted.length) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }
    await writeAuditLog(userId, 'agent.deleted', 'agent', id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete agent:', err);
    res.status(500).json({ error: 'Unable to delete AI agent.' });
  }
});

// Test agent playground (supports real MCP tool calling + RAG retrieval + multi-turn history)
aiRouter.post('/agents/:id/test', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const bodySchema = z.object({
    message: z.string().min(1).max(6000),
    history: z
      .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(6000) }))
      .optional()
      .default([]),
  });
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success || !Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Provide a valid agent ID and message.' });
    return;
  }

  try {
    const userId = req.dbUser!.id;
    const [agent] = await db
      .select()
      .from(agents)
      .where(and(eq(agents.id, id), eq(agents.userId, userId)))
      .limit(1);
    if (!agent) {
      res.status(404).json({ error: 'Agent not found.' });
      return;
    }

    const ai = getGeminiClient();
    const model = resolveSafeModel(agent.modelName);
    const trace: Array<{ step: string; detail: string; data?: unknown }> = [];

    // Retrieve top RAG knowledge chunks if present
    let ragContext = agent.knowledgeBase ? agent.knowledgeBase.slice(0, 4000) : '';
    const chunks = await db
      .select()
      .from(knowledgeChunks)
      .where(and(eq(knowledgeChunks.userId, userId), eq(knowledgeChunks.agentId, agent.id)));

    if (chunks.length > 0) {
      try {
        const qVec = await generateEmbedding(parsed.data.message);
        const top = chunks
          .map((c) => ({
            title: c.sourceTitle,
            content: c.content,
            score: cosineSimilarity(qVec, Array.isArray(c.embeddingJson) ? (c.embeddingJson as number[]) : []),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);
        ragContext +=
          '\n\nRetrieved Knowledge Chunks:\n' +
          top.map((t) => `[${t.title} | score=${t.score.toFixed(3)}]: ${t.content}`).join('\n\n');
        trace.push({ step: 'rag_retrieval', detail: `Retrieved ${top.length} matching chunk(s).`, data: top.map((t) => ({ title: t.title, score: Number(t.score.toFixed(3)) })) });
      } catch (ragErr) {
        trace.push({ step: 'rag_warning', detail: ragErr instanceof Error ? ragErr.message : 'RAG lookup skipped' });
      }
    }

    // Collect enabled MCP tools from approved attached servers
    const serverIds = Array.isArray(agent.mcpServerIdsJson) ? (agent.mcpServerIdsJson as number[]) : [];
    const functionTools: Array<{
      type: 'function';
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    }> = [];
    const toolRoute = new Map<string, { server: typeof mcpServers.$inferSelect; toolName: string }>();

    if (serverIds.length > 0) {
      const userServers = await db
        .select()
        .from(mcpServers)
        .where(eq(mcpServers.userId, userId));
      for (const srv of userServers) {
        if (!serverIds.includes(srv.id) || !srv.trustApproved) continue;
        const enabled = new Set(Array.isArray(srv.enabledToolsJson) ? (srv.enabledToolsJson as string[]) : []);
        const discovered = Array.isArray(srv.discoveredToolsJson) ? (srv.discoveredToolsJson as McpToolSchema[]) : [];
        for (const t of discovered) {
          if (enabled.size > 0 && !enabled.has(t.name)) continue;
          const safeFnName = `mcp_${srv.id}_${t.name}`.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 60);
          functionTools.push({
            type: 'function',
            name: safeFnName,
            description: t.description || `MCP tool ${t.name} from ${srv.name}`,
            parameters:
              t.inputSchema && typeof t.inputSchema === 'object' && Object.keys(t.inputSchema).length
                ? t.inputSchema
                : { type: 'object', properties: {} },
          });
          toolRoute.set(safeFnName, { server: srv, toolName: t.name });
        }
      }
    }

    const systemInstruction = [
      agent.systemInstruction || `You are ${agent.name}, a personal AI agent in FlowForge AI.`,
      ragContext ? `\nKnowledge Context:\n${ragContext}` : '',
      agent.outputFormat === 'json' ? '\nRespond strictly with valid JSON.' : '',
    ]
      .filter(Boolean)
      .join('\n');

    const historyText =
      agent.memoryEnabled && parsed.data.history.length > 0
        ? parsed.data.history
            .slice(-8)
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
            .join('\n') + '\n\n'
        : '';

    let turnPrompt = `${historyText}User: ${parsed.data.message}`;
    const maxSteps = Math.min(Math.max(agent.maxSteps, 1), 8);
    let currentInteraction = await ai.interactions.create({
      model,
      input: turnPrompt,
      system_instruction: systemInstruction,
      ...(functionTools.length > 0 ? { tools: functionTools } : {}),
      store: false,
    });

    // Bounded tool calling loop
    let step = 0;
    const accumulatedSteps: unknown[] = [
      { type: 'user_input', content: [{ type: 'text', text: turnPrompt }] },
    ];

    while (step < maxSteps) {
      step++;
      const calls = (currentInteraction.steps ?? []).filter(
        (s) => s.type === 'function_call',
      ) as Array<{ type: 'function_call'; id: string; name: string; arguments: Record<string, unknown> }>;

      if (!calls.length) break;
      accumulatedSteps.push(...(currentInteraction.steps ?? []));

      const resultSteps = [];
      for (const call of calls) {
        const target = toolRoute.get(call.name);
        if (!target) {
          resultSteps.push({
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ error: `Tool ${call.name} not found` }),
          });
          continue;
        }
        const t0 = Date.now();
        try {
          let secretValue: string | null = null;
          if (target.server.credentialId) {
            const [cred] = await db
              .select()
              .from(credentials)
              .where(and(eq(credentials.id, target.server.credentialId), eq(credentials.userId, userId)))
              .limit(1);
            if (cred) {
              secretValue = decryptSecret({
                encryptedData: cred.encryptedData,
                iv: cred.iv,
                authTag: cred.authTag,
              });
            }
          }
          const out = await invokeMcpTool(
            { endpointUrl: target.server.endpointUrl, authType: target.server.authType, secretValue },
            target.toolName,
            call.arguments ?? {},
          );
          trace.push({
            step: `mcp_call:${target.toolName}`,
            detail: `Called ${target.server.name}.${target.toolName} in ${Date.now() - t0}ms`,
            data: redactSensitiveFields(out),
          });
          await db.insert(mcpCallLogs).values({
            userId,
            serverId: target.server.id,
            toolName: target.toolName,
            argsJson: redactSensitiveFields(call.arguments ?? {}),
            responseJson: redactSensitiveFields(out),
            status: 'success',
            durationMs: Date.now() - t0,
          });
          resultSteps.push({
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(out),
          });
        } catch (toolErr) {
          const msg = toolErr instanceof Error ? toolErr.message : 'Tool error';
          trace.push({ step: `mcp_error:${target.toolName}`, detail: msg });
          resultSteps.push({
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({ error: msg }),
          });
        }
      }

      accumulatedSteps.push(...resultSteps);
      currentInteraction = await ai.interactions.create({
        model,
        input: accumulatedSteps as never,
        system_instruction: systemInstruction,
        tools: functionTools,
        store: false,
      });
    }

    res.json({
      reply: currentInteraction.output_text?.trim() || 'No response text generated.',
      model,
      stepsUsed: step,
      trace,
    });
  } catch (err) {
    console.error('Agent test failed:', err);
    const msg = err instanceof Error ? err.message : 'Failed to run agent test.';
    res.status(500).json({ error: msg });
  }
});

// Knowledge Base chunks for RAG
aiRouter.get('/knowledge', async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select({
        id: knowledgeChunks.id,
        agentId: knowledgeChunks.agentId,
        sourceTitle: knowledgeChunks.sourceTitle,
        content: knowledgeChunks.content,
        createdAt: knowledgeChunks.createdAt,
      })
      .from(knowledgeChunks)
      .where(eq(knowledgeChunks.userId, userId))
      .orderBy(desc(knowledgeChunks.createdAt));
    res.json({ chunks: rows });
  } catch (err) {
    console.error('Failed to list knowledge chunks:', err);
    res.status(500).json({ error: 'Unable to load knowledge chunks.' });
  }
});

aiRouter.post('/knowledge', async (req: AuthRequest, res) => {
  const schema = z.object({
    sourceTitle: z.string().min(1).max(200),
    content: z.string().min(10).max(8000),
    agentId: z.number().int().positive().nullable().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a title and at least 10 characters of text.' });
    return;
  }
  try {
    const userId = req.dbUser!.id;
    const vector = await generateEmbedding(parsed.data.content);
    const [created] = await db
      .insert(knowledgeChunks)
      .values({
        userId,
        agentId: parsed.data.agentId ?? null,
        sourceTitle: parsed.data.sourceTitle,
        content: parsed.data.content,
        embeddingJson: vector,
      })
      .returning({
        id: knowledgeChunks.id,
        agentId: knowledgeChunks.agentId,
        sourceTitle: knowledgeChunks.sourceTitle,
        content: knowledgeChunks.content,
        createdAt: knowledgeChunks.createdAt,
      });
    res.status(201).json({ chunk: created });
  } catch (err) {
    console.error('Failed to index knowledge chunk:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to embed knowledge chunk.' });
  }
});

aiRouter.delete('/knowledge/:id', async (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  try {
    await db
      .delete(knowledgeChunks)
      .where(and(eq(knowledgeChunks.id, id), eq(knowledgeChunks.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete knowledge chunk:', err);
    res.status(500).json({ error: 'Unable to delete knowledge chunk.' });
  }
});

// Natural-language AI Workflow Generator
aiRouter.post('/ai/generate-workflow', async (req: AuthRequest, res) => {
  const schema = z.object({ prompt: z.string().min(8).max(2000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Describe the workflow you want to build (at least 8 characters).' });
    return;
  }

  try {
    const availableNodeTypes = NODE_CATALOG.map((n) => `${n.type}: ${n.label} (${n.description})`).join('\n');
    const outputSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        description: { type: 'string' },
        requiredCredentials: {
          type: 'array',
          items: { type: 'string' },
        },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              nodeType: { type: 'string' },
              label: { type: 'string' },
              configJson: { type: 'string', description: 'JSON string of node config fields' },
            },
            required: ['id', 'nodeType', 'label'],
          },
        },
        edges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string' },
              target: { type: 'string' },
              sourceHandle: { type: 'string' },
            },
            required: ['source', 'target'],
          },
        },
      },
      required: ['name', 'description', 'nodes', 'edges'],
    };

    const result = await generateStructuredJson<{
      name: string;
      description: string;
      requiredCredentials?: string[];
      nodes: Array<{ id: string; nodeType: string; label: string; configJson?: string }>;
      edges: Array<{ source: string; target: string; sourceHandle?: string }>;
    }>(
      `Design a clean, linear or branching FlowForge AI automation workflow for this user request:\n\n"${parsed.data.prompt}"\n\nStrictly use ONLY nodeType values from this catalog:\n${availableNodeTypes}\n\nKeep the graph practical (3 to 7 nodes), starting with one trigger node. Ensure all edge source/target IDs match node IDs. Never create cycles.`,
      outputSchema,
      'You are the FlowForge AI workflow architect. Output valid DAG workflows using only the provided node catalog.',
    );

    const rawNodes = result.data.nodes ?? [];
    const formattedNodes: WorkflowNode[] = rawNodes.map((n, idx) => {
      const def = NODE_MAP.get(n.nodeType) ?? NODE_MAP.get('ai_llm_chat')!;
      let parsedCfg: Record<string, unknown> = { ...def.defaultConfig };
      if (n.configJson) {
        try {
          const extra = JSON.parse(n.configJson);
          if (extra && typeof extra === 'object') {
            parsedCfg = { ...parsedCfg, ...extra };
          }
        } catch {
          // keep defaults
        }
      }
      return {
        id: n.id || `node_${idx + 1}`,
        type: 'flowNode',
        position: { x: 80 + idx * 290, y: 180 + (idx % 2 === 1 ? -40 : 40) },
        data: {
          nodeType: def.type,
          label: n.label || def.label,
          config: parsedCfg,
          disabled: false,
        },
      };
    });

    const nodeIds = new Set(formattedNodes.map((n) => n.id));
    const formattedEdges: WorkflowEdge[] = (result.data.edges ?? [])
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target) && e.source !== e.target)
      .map((e, idx) => ({
        id: `e_${idx + 1}`,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle || 'out',
      }));

    const validation = validateWorkflowGraph(formattedNodes, formattedEdges);
    res.json({
      workflow: {
        name: result.data.name || 'Generated Workflow',
        description: result.data.description || parsed.data.prompt,
        requiredCredentials: result.data.requiredCredentials ?? [],
        nodes: formattedNodes,
        edges: formattedEdges,
      },
      validation,
    });
  } catch (err) {
    console.error('AI workflow generation failed:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to generate workflow.' });
  }
});
