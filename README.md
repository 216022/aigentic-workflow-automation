# FlowForge AI

**Build Agents. Connect Anything. Automate Everything.**

FlowForge AI is a personal AI agent and visual workflow automation platform backed by PostgreSQL (Cloud SQL + Drizzle ORM), Firebase Authentication, a real backend DAG execution engine, server-side Gemini AI via `@google/genai`, and an MCP (Model Context Protocol) tool hub.

## Key Capabilities

- **Visual Workflow Builder**: Interactive `@xyflow/react` node canvas with 30 typed node definitions across Triggers, Logic & Data, AI & Agents, and Integrations. Includes drag-and-drop creation, typed handles, zoom/pan/minimap, undo/redo, auto-layout, DAG validation, autosave, version history snapshots, import/export JSON, and per-node execution output inspection.
- **Backend Execution Engine**: Dependency-aware DAG execution with Kahn's topological sort and cycle detection, conditional branch routing (`IF`, `Switch`), isolated VM JavaScript execution (`node:vm`), SSRF-protected outbound HTTP/REST calls, pause/resume Human Approval checkpoints, cancellation, retries, and recursive secret redaction in execution logs.
- **AI Agent Studio**: Configure personal AI agents with system instructions, Gemini model selection (`gemini-helium`, `gemini-3.5-flash-lite`), bounded step/timeout/retry limits, attached approved MCP tool servers, PostgreSQL RAG knowledge chunks (`gemini-embedding-2` cosine similarity), and a live testing playground.
- **AI Workflow Generator**: Natural-language workflow drafting powered by server-side Gemini structured JSON output, validated against the same node catalog and graph validator as the visual editor.
- **MCP Hub**: Register external Streamable HTTP/SSE JSON-RPC 2.0 MCP servers, test connections, discover live tools via `tools/list`, approve server trust, toggle individual tools, invoke tools directly, and inspect call logs.
- **Integration Marketplace**: 204 searchable catalog entries across 12 categories with transparent support tiers (`native_runtime`, `http_webhook`, `mcp_compatible`, `planned_connector`).
- **Template Marketplace**: 8 curated starter workflows with preview, one-click cloning into your isolated workspace, community publishing, share links, and JSON import/export.
- **Encrypted Credential Vault & Variables**: AES-256-GCM encryption at rest with masked previews only; secrets are never returned to the browser or logged.

## Architecture

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4 (class-based light/dark mode), `@xyflow/react`, Recharts, Lucide icons.
- **Backend**: Express + TypeScript (`server.ts`), Drizzle ORM + PostgreSQL (`pg`), Firebase Admin ID token verification, `@google/genai` server-side Interactions API.
- **Security**: Per-user PostgreSQL row ownership checks on every route, outbound URL SSRF checks blocking loopback/private/metadata IPs, sandboxed JS execution without network/filesystem access, AES-256-GCM secret encryption, and immutable security headers.

## Environment Variables

See `.env.example` for required environment keys:
- `GEMINI_API_KEY`: Server-side Gemini API key (automatically injected in AI Studio).
- `CREDENTIALS_ENCRYPTION_KEY`: Passphrase used to derive the AES-256-GCM vault key.
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`: PostgreSQL connection parameters.

## Commands

```bash
npm install
npm run dev      # Runs Express + Vite dev server on port 3000
npm run build    # Builds production frontend bundle to dist/
npm run lint     # TypeScript type check
npm start        # Runs Express server serving dist/
```

## Database Migrations

Schema definitions live in `src/db/schema.ts` and push via Drizzle Kit using `src/db/drizzle.config.ts`:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts --force
```
