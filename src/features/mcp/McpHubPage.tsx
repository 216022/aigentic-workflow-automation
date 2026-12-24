import { useEffect, useState } from 'react';
import { Plug, Plus, Trash2, RefreshCw, Play, ShieldCheck, Loader2 } from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { CredentialRecord, McpCallLogRecord, McpServerRecord } from '../../types/app';

export function McpHubPage() {
  const [servers, setServers] = useState<McpServerRecord[]>([]);
  const [logs, setLogs] = useState<McpCallLogRecord[]>([]);
  const [creds, setCreds] = useState<CredentialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [transport, setTransport] = useState<'http_jsonrpc' | 'sse'>('http_jsonrpc');
  const [authType, setAuthType] = useState<'none' | 'bearer' | 'api_key_header'>('none');
  const [credentialId, setCredentialId] = useState<string>('');
  const [trustApproved, setTrustApproved] = useState(false);

  const [discoveringId, setDiscoveringId] = useState<number | null>(null);
  const [invokeServerId, setInvokeServerId] = useState<number | null>(null);
  const [invokeToolName, setInvokeToolName] = useState('');
  const [invokeArgs, setInvokeArgs] = useState('{}');
  const [invokeResult, setInvokeResult] = useState<string | null>(null);
  const [invoking, setInvoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [m, c] = await Promise.all([
        apiRequest<{ servers: McpServerRecord[]; logs: McpCallLogRecord[] }>('/api/mcp/servers'),
        apiRequest<{ credentials: CredentialRecord[] }>('/api/credentials'),
      ]);
      setServers(m.servers);
      setLogs(m.logs);
      setCreds(c.credentials);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load MCP Hub.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAdd = async () => {
    setError(null);
    try {
      const res = await apiRequest<{ server: McpServerRecord }>('/api/mcp/servers', {
        method: 'POST',
        body: {
          name: name.trim(),
          description: description.trim(),
          transport,
          endpointUrl: endpointUrl.trim(),
          authType,
          credentialId: credentialId ? Number(credentialId) : null,
          trustApproved,
        },
      });
      setServers((prev) => [res.server, ...prev]);
      setShowAdd(false);
      setName('');
      setDescription('');
      setEndpointUrl('');
      setCredentialId('');
      setTrustApproved(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add MCP server.');
    }
  };

  const handleDiscover = async (id: number) => {
    setDiscoveringId(id);
    setError(null);
    try {
      const res = await apiRequest<{ server: McpServerRecord }>(`/api/mcp/servers/${id}/discover`, {
        method: 'POST',
      });
      setServers((prev) => prev.map((s) => (s.id === id ? res.server : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MCP discovery failed.');
      await load();
    } finally {
      setDiscoveringId(null);
    }
  };

  const handleToggleTrust = async (srv: McpServerRecord) => {
    try {
      const res = await apiRequest<{ server: McpServerRecord }>(`/api/mcp/servers/${srv.id}`, {
        method: 'PUT',
        body: { trustApproved: !srv.trustApproved },
      });
      setServers((prev) => prev.map((s) => (s.id === srv.id ? res.server : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update trust setting.');
    }
  };

  const handleToggleTool = async (srv: McpServerRecord, toolName: string) => {
    const enabled = new Set(srv.enabledToolsJson ?? []);
    if (enabled.has(toolName)) enabled.delete(toolName);
    else enabled.add(toolName);
    try {
      const res = await apiRequest<{ server: McpServerRecord }>(`/api/mcp/servers/${srv.id}`, {
        method: 'PUT',
        body: { enabledToolsJson: Array.from(enabled) },
      });
      setServers((prev) => prev.map((s) => (s.id === srv.id ? res.server : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update tools.');
    }
  };

  const handleInvoke = async () => {
    if (!invokeServerId || !invokeToolName) return;
    setInvoking(true);
    setInvokeResult(null);
    setError(null);
    try {
      const parsedArgs = JSON.parse(invokeArgs || '{}');
      const res = await apiRequest<{ response: unknown; durationMs: number }>(
        `/api/mcp/servers/${invokeServerId}/invoke`,
        {
          method: 'POST',
          body: { toolName: invokeToolName, args: parsedArgs },
        },
      );
      setInvokeResult(JSON.stringify(res.response, null, 2));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tool call failed.');
    } finally {
      setInvoking(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">MCP Hub</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Connect external Model Context Protocol (HTTP/SSE JSON-RPC 2.0) servers, discover real tools, and control execution trust.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Add MCP Server
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {showAdd && (
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
          <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Register External MCP Server</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Server Name (e.g. Docs MCP)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
            <input value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} placeholder="https://mcp.example.com/rpc" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono" />
            <select value={transport} onChange={(e) => setTransport(e.target.value as 'http_jsonrpc' | 'sse')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="http_jsonrpc">Streamable HTTP (JSON-RPC 2.0)</option>
              <option value="sse">SSE Endpoint</option>
            </select>
            <select value={authType} onChange={(e) => setAuthType(e.target.value as 'none' | 'bearer' | 'api_key_header')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="none">No Auth</option>
              <option value="bearer">Bearer Token</option>
              <option value="api_key_header">x-api-key Header</option>
            </select>
            <select value={credentialId} onChange={(e) => setCredentialId(e.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="">No Vault Credential</option>
              {creds.map((c) => <option key={c.id} value={String(c.id)}>{c.name} ({c.maskedPreview})</option>)}
            </select>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={trustApproved} onChange={(e) => setTrustApproved(e.target.checked)} />
            Approve this server for tool invocation in workflows and AI agents
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-3.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
            <button type="button" onClick={handleAdd} className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer">Save Server</button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="h-40 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : servers.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-2">
          <Plug className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No MCP servers connected</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Register any public HTTPS MCP server implementing JSON-RPC 2.0 (`tools/list`, `tools/call`) to discover live tools. Local/private IPs are blocked for workspace safety.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {servers.map((srv) => (
            <div key={srv.id} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white flex items-center gap-2">
                    {srv.name}
                    <span className={`text-xs font-normal capitalize ${
                      srv.status === 'connected' ? 'text-emerald-600' : srv.status === 'error' ? 'text-red-600' : 'text-slate-400'
                    }`}>
                      · {srv.status}
                    </span>
                  </h3>
                  <p className="text-xs font-mono text-slate-500 mt-0.5">{srv.endpointUrl}</p>
                  {srv.lastError && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{srv.lastError}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleTrust(srv)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border cursor-pointer ${
                      srv.trustApproved
                        ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30'
                        : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> {srv.trustApproved ? 'Trusted' : 'Approve Trust'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDiscover(srv.id)}
                    disabled={discoveringId === srv.id}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    {discoveringId === srv.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    Test & Discover
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/mcp/servers/${srv.id}`, { method: 'DELETE' });
                      setServers((prev) => prev.filter((x) => x.id !== srv.id));
                    }}
                    className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {srv.discoveredToolsJson?.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Discovered Tools ({srv.discoveredToolsJson.length})
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {srv.discoveredToolsJson.map((t) => {
                      const isOn = (srv.enabledToolsJson ?? []).includes(t.name);
                      return (
                        <div key={t.name} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-mono font-semibold text-slate-900 dark:text-white">{t.name}</div>
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{t.description || 'No description'}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleTool(srv, t.name)}
                              className={`text-[10px] font-medium px-2 py-0.5 rounded border cursor-pointer ${
                                isOn ? 'border-blue-500 text-blue-600' : 'border-slate-300 text-slate-400'
                              }`}
                            >
                              {isOn ? 'Enabled' : 'Off'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setInvokeServerId(srv.id);
                                setInvokeToolName(t.name);
                                setInvokeArgs('{}');
                                setInvokeResult(null);
                              }}
                              className="p-1 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded cursor-pointer"
                              title="Test tool"
                            >
                              <Play className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {invokeServerId && (
        <div className="p-5 rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-[#0F172A] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
              Invoke MCP Tool: <span className="font-mono text-blue-600">{invokeToolName}</span>
            </h3>
            <button type="button" onClick={() => setInvokeServerId(null)} className="text-xs text-slate-500 cursor-pointer">Close</button>
          </div>
          <textarea rows={4} value={invokeArgs} onChange={(e) => setInvokeArgs(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-2.5 font-mono text-xs" />
          <button type="button" onClick={handleInvoke} disabled={invoking} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer">
            {invoking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run Tool
          </button>
          {invokeResult && (
            <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-60">{invokeResult}</pre>
          )}
        </div>
      )}

      {logs.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Recent MCP Call History
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Tool</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Duration</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-white">{l.toolName}</td>
                  <td className={`px-4 py-2.5 capitalize ${l.status === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>{l.status}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-500">{l.durationMs}ms</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{new Date(l.createdAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
