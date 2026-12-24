import { useEffect, useState } from 'react';
import { Bot, Plus, Trash2, Send, Save, Loader2, BookOpen } from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { AgentRecord, McpServerRecord } from '../../types/app';

interface KnowledgeChunk {
  id: number;
  agentId: number | null;
  sourceTitle: string;
  content: string;
  createdAt: string;
}

const EMPTY_AGENT = {
  name: '',
  description: '',
  systemInstruction: 'You are a focused, helpful personal automation agent in FlowForge AI.',
  modelProvider: 'gemini',
  modelName: 'gemini-helium',
  thinkingLevel: 'medium' as 'minimal' | 'low' | 'medium' | 'high',
  temperature: 0.4,
  maxSteps: 6,
  timeoutSeconds: 45,
  retryCount: 1,
  outputFormat: 'text' as 'text' | 'json' | 'markdown',
  mcpServerIdsJson: [] as number[],
  memoryEnabled: true,
  knowledgeBase: '',
};

export function AgentsPage() {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerRecord[]>([]);
  const [chunks, setChunks] = useState<KnowledgeChunk[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_AGENT);
  const [tab, setTab] = useState<'config' | 'playground' | 'knowledge'>('config');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Playground state
  const [chatInput, setChatInput] = useState('');
  const [chatHistory, setChatHistory] = useState<Array<{ role: 'user' | 'assistant'; text: string; trace?: Array<{ step: string; detail: string }> }>>([]);
  const [testing, setTesting] = useState(false);

  // Knowledge indexer state
  const [chunkTitle, setChunkTitle] = useState('');
  const [chunkContent, setChunkContent] = useState('');
  const [indexing, setIndexing] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [aRes, mRes, kRes] = await Promise.all([
        apiRequest<{ agents: AgentRecord[] }>('/api/agents'),
        apiRequest<{ servers: McpServerRecord[] }>('/api/mcp/servers'),
        apiRequest<{ chunks: KnowledgeChunk[] }>('/api/knowledge'),
      ]);
      setAgents(aRes.agents);
      setMcpServers(mRes.servers);
      setChunks(kRes.chunks);
      if (aRes.agents.length > 0 && selectedId === null) {
        selectAgent(aRes.agents[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load agents.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const selectAgent = (ag: AgentRecord) => {
    setSelectedId(ag.id);
    setForm({
      name: ag.name,
      description: ag.description,
      systemInstruction: ag.systemInstruction,
      modelProvider: ag.modelProvider,
      modelName: ag.modelName,
      thinkingLevel: ag.thinkingLevel,
      temperature: ag.temperature,
      maxSteps: ag.maxSteps,
      timeoutSeconds: ag.timeoutSeconds,
      retryCount: ag.retryCount,
      outputFormat: ag.outputFormat,
      mcpServerIdsJson: ag.mcpServerIdsJson ?? [],
      memoryEnabled: ag.memoryEnabled,
      knowledgeBase: ag.knowledgeBase,
    });
    setChatHistory([]);
  };

  const handleNew = () => {
    setSelectedId(null);
    setForm({ ...EMPTY_AGENT, name: 'New AI Agent' });
    setTab('config');
    setChatHistory([]);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('Agent name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (selectedId) {
        const res = await apiRequest<{ agent: AgentRecord }>(`/api/agents/${selectedId}`, {
          method: 'PUT',
          body: form,
        });
        setAgents((prev) => prev.map((a) => (a.id === selectedId ? res.agent : a)));
        setNotice('Agent saved');
      } else {
        const res = await apiRequest<{ agent: AgentRecord }>('/api/agents', {
          method: 'POST',
          body: form,
        });
        setAgents((prev) => [res.agent, ...prev]);
        setSelectedId(res.agent.id);
        setNotice('Agent created');
      }
      setTimeout(() => setNotice(null), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save agent.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/agents/${id}`, { method: 'DELETE' });
      const next = agents.filter((a) => a.id !== id);
      setAgents(next);
      if (selectedId === id) {
        if (next.length > 0) selectAgent(next[0]);
        else handleNew();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete agent.');
    }
  };

  const handleTestSend = async () => {
    if (!selectedId) {
      setError('Save the agent first before testing in the playground.');
      return;
    }
    const msg = chatInput.trim();
    if (!msg) return;
    setChatInput('');
    setTesting(true);
    setError(null);
    const nextHistory = [...chatHistory, { role: 'user' as const, text: msg }];
    setChatHistory(nextHistory);
    try {
      const res = await apiRequest<{
        reply: string;
        model: string;
        stepsUsed: number;
        trace: Array<{ step: string; detail: string }>;
      }>(`/api/agents/${selectedId}/test`, {
        method: 'POST',
        body: {
          message: msg,
          history: chatHistory.map((h) => ({ role: h.role, text: h.text })),
        },
      });
      setChatHistory([...nextHistory, { role: 'assistant', text: res.reply, trace: res.trace }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Agent test failed.');
    } finally {
      setTesting(false);
    }
  };

  const handleIndexChunk = async () => {
    if (!chunkTitle.trim() || chunkContent.trim().length < 10) {
      setError('Enter a source title and at least 10 characters of text.');
      return;
    }
    setIndexing(true);
    setError(null);
    try {
      const res = await apiRequest<{ chunk: KnowledgeChunk }>('/api/knowledge', {
        method: 'POST',
        body: {
          sourceTitle: chunkTitle.trim(),
          content: chunkContent.trim(),
          agentId: selectedId,
        },
      });
      setChunks((prev) => [res.chunk, ...prev]);
      setChunkTitle('');
      setChunkContent('');
      setNotice('Embedded & indexed with gemini-embedding-2');
      setTimeout(() => setNotice(null), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to embed knowledge.');
    } finally {
      setIndexing(false);
    }
  };

  const toggleMcpServer = (serverId: number) => {
    setForm((prev) => {
      const exists = prev.mcpServerIdsJson.includes(serverId);
      return {
        ...prev,
        mcpServerIdsJson: exists
          ? prev.mcpServerIdsJson.filter((id) => id !== serverId)
          : [...prev.mcpServerIdsJson, serverId],
      };
    });
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">AI Agent Studio</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Configure personal AI agents with instructions, bounded step limits, MCP tool servers, and RAG knowledge.
          </p>
        </div>
        <button
          type="button"
          onClick={handleNew}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> New Agent
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Agent List */}
        <aside className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden self-start">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            Your Agents ({agents.length})
          </div>
          {loading ? (
            <div className="p-4 space-y-2">
              {[1, 2].map((i) => <div key={i} className="h-12 bg-slate-100 dark:bg-slate-800 rounded animate-pulse" />)}
            </div>
          ) : agents.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No agents saved yet. Configure one on the right and click Save Agent.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {agents.map((ag) => (
                <div
                  key={ag.id}
                  onClick={() => selectAgent(ag)}
                  className={`p-3.5 flex items-start justify-between gap-2 cursor-pointer transition-colors ${
                    selectedId === ag.id
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{ag.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {ag.modelName} · max {ag.maxSteps} steps
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(ag.id);
                    }}
                    className="p-1 text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Agent Studio Panel */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-5 text-xs font-medium">
              {(['config', 'playground', 'knowledge'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`py-3.5 border-b-2 transition-colors capitalize cursor-pointer ${
                    tab === t
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {t === 'knowledge' ? 'RAG Knowledge' : t}
                </button>
              ))}
            </div>
            {notice && <span className="text-xs text-emerald-600 font-medium">{notice}</span>}
          </div>

          {tab === 'config' && (
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Agent Name</label>
                  <input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="Research Analyst Agent"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Model</label>
                  <select
                    value={form.modelName}
                    onChange={(e) => setForm({ ...form, modelName: e.target.value })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="gemini-helium">Gemini Helium (Platform-managed)</option>
                    <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fast)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Description</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Triages incoming notes, checks tools, and outputs action items."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">System Instructions</label>
                <textarea
                  rows={5}
                  value={form.systemInstruction}
                  onChange={(e) => setForm({ ...form, systemInstruction: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Max Steps</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={form.maxSteps}
                    onChange={(e) => setForm({ ...form, maxSteps: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Timeout (s)</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={form.timeoutSeconds}
                    onChange={(e) => setForm({ ...form, timeoutSeconds: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Retries</label>
                  <input
                    type="number"
                    min={0}
                    max={3}
                    value={form.retryCount}
                    onChange={(e) => setForm({ ...form, retryCount: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Output Format</label>
                  <select
                    value={form.outputFormat}
                    onChange={(e) => setForm({ ...form, outputFormat: e.target.value as 'text' | 'json' | 'markdown' })}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm"
                  >
                    <option value="text">Text</option>
                    <option value="markdown">Markdown</option>
                    <option value="json">JSON</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Attached MCP Tool Servers (Approved servers expose discovered tools)
                </label>
                {mcpServers.length === 0 ? (
                  <p className="text-xs text-slate-500">No MCP servers registered yet. Add one in MCP Hub.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {mcpServers.map((srv) => {
                      const active = form.mcpServerIdsJson.includes(srv.id);
                      return (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => toggleMcpServer(srv.id)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                            active
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {srv.name} · {srv.discoveredToolsJson.length} tools
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.memoryEnabled}
                  onChange={(e) => setForm({ ...form, memoryEnabled: e.target.checked })}
                />
                Enable multi-turn conversation memory in Playground
              </label>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Inline Knowledge Context</label>
                <textarea
                  rows={3}
                  value={form.knowledgeBase}
                  onChange={(e) => setForm({ ...form, knowledgeBase: e.target.value })}
                  placeholder="Optional standing reference notes included in the agent context..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  {selectedId ? 'Save Changes' : 'Save Agent'}
                </button>
              </div>
            </div>
          )}

          {tab === 'playground' && (
            <div className="flex flex-col h-[500px]">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {!selectedId && (
                  <p className="text-xs text-amber-600">Save this agent in the Config tab before running live playground tests.</p>
                )}
                {chatHistory.length === 0 && (
                  <div className="text-center py-12 text-xs text-slate-500">
                    Send a message to test this agent live with Gemini, attached MCP tools, and indexed RAG chunks.
                  </div>
                )}
                {chatHistory.map((msg, i) => (
                  <div key={i} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {msg.text}
                    </div>
                    {msg.trace && msg.trace.length > 0 && (
                      <div className="mt-1.5 space-y-1 max-w-[85%]">
                        {msg.trace.map((tr, idx) => (
                          <div key={idx} className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {tr.step}: {tr.detail}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                {testing && (
                  <div className="text-xs text-slate-500 inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running agent...
                  </div>
                )}
              </div>
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleTestSend();
                    }
                  }}
                  placeholder="Ask this agent to perform a task..."
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={handleTestSend}
                  disabled={testing || !selectedId}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" /> Send
                </button>
              </div>
            </div>
          )}

          {tab === 'knowledge' && (
            <div className="p-5 space-y-5">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                  <BookOpen className="w-4 h-4 text-blue-600" /> Index New Knowledge Chunk (gemini-embedding-2)
                </div>
                <input
                  value={chunkTitle}
                  onChange={(e) => setChunkTitle(e.target.value)}
                  placeholder="Document or note title"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={chunkContent}
                  onChange={(e) => setChunkContent(e.target.value)}
                  placeholder="Paste text to embed and store in PostgreSQL for vector RAG retrieval..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={handleIndexChunk}
                  disabled={indexing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60"
                >
                  {indexing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                  Embed & Save Chunk
                </button>
              </div>

              <div className="space-y-2">
                {chunks.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">No embedded knowledge chunks yet.</p>
                ) : (
                  chunks.map((c) => (
                    <div key={c.id} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">{c.sourceTitle}</div>
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">{c.content}</div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/knowledge/${c.id}`, { method: 'DELETE' });
                          setChunks((prev) => prev.filter((x) => x.id !== c.id));
                        }}
                        className="p-1 text-slate-400 hover:text-red-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
