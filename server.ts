import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { executions, workflows } from './src/db/schema.ts';
import { requireAuth } from './src/middleware/auth.ts';
import { workflowRouter } from './src/server/routes/workflowRoutes.ts';
import { aiRouter } from './src/server/routes/aiRoutes.ts';
import { platformRouter } from './src/server/routes/platformRoutes.ts';
import {
  executeWorkflowGraph,
  type WorkflowEdge,
  type WorkflowNode,
} from './src/lib/workflowEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env['PORT'] ?? 3000);
const isProd = process.env['NODE_ENV'] === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  // Basic security headers (never set X-Frame-Options so preview iframe works)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'flowforge-ai' });
  });

  // Public workflow webhook receiver keyed by unique unguessable webhookToken
  app.all('/api/hooks/:token', async (req, res) => {
    const token = String(req.params.token ?? '').trim();
    if (!token || token.length < 12) {
      res.status(404).json({ error: 'Webhook endpoint not found.' });
      return;
    }
    try {
      const [wf] = await db
        .select()
        .from(workflows)
        .where(eq(workflows.webhookToken, token))
        .limit(1);
      if (!wf) {
        res.status(404).json({ error: 'Webhook endpoint not found.' });
        return;
      }
      if (wf.status === 'paused') {
        res.status(409).json({ error: 'Workflow is currently paused.' });
        return;
      }

      const payload =
        req.method === 'GET' ? req.query : req.body && typeof req.body === 'object' ? req.body : {};

      const [execRow] = await db
        .insert(executions)
        .values({
          userId: wf.userId,
          workflowId: wf.id,
          workflowName: wf.name,
          triggerType: 'webhook',
          status: 'queued',
          inputJson: payload,
        })
        .returning();

      executeWorkflowGraph({
        executionId: execRow.id,
        userId: wf.userId,
        nodes: wf.nodesJson as WorkflowNode[],
        edges: wf.edgesJson as WorkflowEdge[],
        triggerPayload: payload,
      }).catch((err) => console.error('Webhook execution failed:', err));

      res.status(202).json({
        accepted: true,
        executionId: execRow.id,
        workflow: wf.name,
      });
    } catch (err) {
      console.error('Webhook handler error:', err);
      res.status(500).json({ error: 'Webhook processing error.' });
    }
  });

  // All workspace APIs strictly require verified Firebase ID token
  app.use('/api', requireAuth, workflowRouter);
  app.use('/api', requireAuth, aiRouter);
  app.use('/api', requireAuth, platformRouter);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FlowForge AI listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start FlowForge AI server:', err);
  process.exit(1);
});
