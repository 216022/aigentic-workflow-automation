import { assertSafeExternalUrl } from './ssrf.ts';

export interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
}

export interface McpCallOptions {
  endpointUrl: string;
  authType?: string;
  secretValue?: string | null;
  timeoutMs?: number;
}

function buildAuthHeaders(authType?: string, secretValue?: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (secretValue) {
    if (authType === 'api_key_header') {
      headers['x-api-key'] = secretValue;
    } else if (authType === 'bearer') {
      headers['Authorization'] = `Bearer ${secretValue}`;
    }
  }
  return headers;
}

async function parseJsonRpcResponse(res: Response): Promise<Record<string, unknown>> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`MCP server returned HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  if (contentType.includes('text/event-stream')) {
    const lines = text.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.startsWith('data:')) {
        const jsonPart = trimmed.slice(5).trim();
        if (jsonPart && jsonPart !== '[DONE]') {
          try {
            return JSON.parse(jsonPart) as Record<string, unknown>;
          } catch {
            // keep scanning SSE lines
          }
        }
      }
    }
    throw new Error('MCP SSE stream did not contain a valid JSON-RPC payload.');
  }

  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`MCP server returned invalid JSON: ${text.slice(0, 200)}`);
  }
}

async function sendJsonRpc(
  opts: McpCallOptions,
  method: string,
  params: Record<string, unknown> = {},
  sessionId?: string | null,
): Promise<{ payload: Record<string, unknown>; sessionId: string | null }> {
  const safeUrl = await assertSafeExternalUrl(opts.endpointUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);

  const headers = buildAuthHeaders(opts.authType, opts.secretValue);
  if (sessionId) {
    headers['mcp-session-id'] = sessionId;
  }

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
      signal: controller.signal,
      redirect: 'error',
    });
    const nextSession = res.headers.get('mcp-session-id') || sessionId || null;
    const payload = await parseJsonRpcResponse(res);
    if (payload.error && typeof payload.error === 'object') {
      const errObj = payload.error as { message?: string; code?: number };
      throw new Error(errObj.message || `JSON-RPC error (${errObj.code ?? 'unknown'})`);
    }
    return { payload, sessionId: nextSession };
  } finally {
    clearTimeout(timer);
  }
}

export async function discoverMcpTools(opts: McpCallOptions): Promise<{
  serverInfo: Record<string, unknown>;
  tools: McpToolSchema[];
}> {
  let sessionId: string | null = null;
  let serverInfo: Record<string, unknown> = {};

  try {
    const initRes = await sendJsonRpc(opts, 'initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'FlowForgeAI', version: '1.0.0' },
    });
    sessionId = initRes.sessionId;
    const resObj = (initRes.payload.result ?? {}) as Record<string, unknown>;
    serverInfo = (resObj.serverInfo as Record<string, unknown>) ?? {};
  } catch {
    // Some stateless MCP endpoints expose tools/list directly without stateful initialize
  }

  const listRes = await sendJsonRpc(opts, 'tools/list', {}, sessionId);
  const resultObj = (listRes.payload.result ?? {}) as Record<string, unknown>;
  const rawTools = Array.isArray(resultObj.tools) ? resultObj.tools : [];
  const tools: McpToolSchema[] = rawTools
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object' && typeof (t as Record<string, unknown>).name === 'string'))
    .map((t) => ({
      name: String(t.name),
      description: typeof t.description === 'string' ? t.description : '',
      inputSchema: (t.inputSchema as Record<string, unknown>) ?? {},
    }));

  return { serverInfo, tools };
}

export async function invokeMcpTool(
  opts: McpCallOptions,
  toolName: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const callRes = await sendJsonRpc(opts, 'tools/call', {
    name: toolName,
    arguments: args,
  });
  return callRes.payload.result ?? callRes.payload;
}
