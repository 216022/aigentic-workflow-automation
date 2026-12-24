import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Wand2,
  Search,
  Copy,
  Trash2,
  Upload,
  Download,
  Play,
  GitBranch,
  Loader2,
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { WorkflowRecord } from '../../types/app';

interface WorkflowsPageProps {
  onOpenWorkflow: (wf: WorkflowRecord) => void;
  onOpenGenerator: () => void;
  onOpenExecution: (execId: number) => void;
  refreshSignal: number;
}

export function WorkflowsPage({ onOpenWorkflow, onOpenGenerator, onOpenExecution, refreshSignal }: WorkflowsPageProps) {
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft' | 'paused'>('all');
  const [creating, setCreating] = useState(false);
  const [runningId, setRunningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ workflows: WorkflowRecord[] }>('/api/workflows');
      setWorkflows(res.workflows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workflows.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal]);

  const handleCreate = async () => {
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
        method: 'POST',
        body: {
          name: 'Untitled Workflow',
          description: 'New automation workflow',
          status: 'draft',
          nodesJson: [
            {
              id: 'trigger_start',
              type: 'flowNode',
              position: { x: 100, y: 180 },
              data: {
                nodeType: 'trigger_manual',
                label: 'Manual Trigger',
                config: { samplePayload: '{\n  "message": "Hello from FlowForge AI"\n}' },
                disabled: false,
              },
            },
          ],
          edgesJson: [],
        },
      });
      onOpenWorkflow(res.workflow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workflow.');
    } finally {
      setCreating(false);
    }
  };

  const handleDuplicate = async (id: number) => {
    try {
      const res = await apiRequest<{ workflow: WorkflowRecord }>(`/api/workflows/${id}/duplicate`, {
        method: 'POST',
      });
      setWorkflows((prev) => [res.workflow, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to duplicate workflow.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiRequest(`/api/workflows/${id}`, { method: 'DELETE' });
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete workflow.');
    }
  };

  const handleQuickRun = async (id: number) => {
    setRunningId(id);
    setError(null);
    try {
      const res = await apiRequest<{ execution: { id: number } }>(`/api/workflows/${id}/run`, {
        method: 'POST',
        body: { wait: true },
      });
      onOpenExecution(res.execution.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunningId(null);
    }
  };

  const handleExport = (wf: WorkflowRecord) => {
    const blob = new Blob(
      [JSON.stringify({ name: wf.name, description: wf.description, nodes: wf.nodesJson, edges: wf.edgesJson }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
        method: 'POST',
        body: {
          name: parsed.name || file.name.replace(/\.json$/i, ''),
          description: parsed.description || 'Imported workflow',
          status: 'draft',
          nodesJson: Array.isArray(parsed.nodes) ? parsed.nodes : parsed.nodesJson ?? [],
          edgesJson: Array.isArray(parsed.edges) ? parsed.edges : parsed.edgesJson ?? [],
        },
      });
      setWorkflows((prev) => [res.workflow, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid workflow JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const filtered = workflows.filter((w) => {
    if (statusFilter !== 'all' && w.status !== statusFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return w.name.toLowerCase().includes(q) || w.description.toLowerCase().includes(q);
  });

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Workflows</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Build, validate, version, and execute your personal automation pipelines.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input ref={fileInputRef} type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Import JSON
          </button>
          <button
            type="button"
            onClick={onOpenGenerator}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" /> Generate with AI
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={creating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            New Workflow
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search workflows..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(['all', 'active', 'draft', 'paused'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-16 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-3">
          <GitBranch className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
            No workflows yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Create a blank visual workflow, describe one in plain English with AI, or clone a ready-made pipeline from Templates.
          </p>
          <div className="pt-2 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleCreate}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
            >
              Create First Workflow
            </button>
            <button
              type="button"
              onClick={onOpenGenerator}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Use AI Generator
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-xs font-medium text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3">Workflow</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Nodes</th>
                <th className="px-4 py-3 text-right">Version</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((wf) => (
                <tr key={wf.id} className="hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => onOpenWorkflow(wf)}
                      className="text-left group cursor-pointer"
                    >
                      <div className="font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {wf.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-md">
                        {wf.description || 'Visual automation workflow'}
                      </div>
                    </button>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize text-slate-700 dark:text-slate-300">
                    {wf.status}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {(wf.nodesJson ?? []).length}
                  </td>
                  <td className="px-4 py-3 text-right text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    v{wf.version}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-500 tabular-nums whitespace-nowrap">
                    {new Date(wf.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => handleQuickRun(wf.id)}
                        disabled={runningId === wf.id}
                        title="Run workflow"
                        className="p-1.5 rounded-md text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer disabled:opacity-50"
                      >
                        {runningId === wf.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button type="button" onClick={() => handleDuplicate(wf.id)} title="Duplicate" className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleExport(wf)} title="Export JSON" className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDelete(wf.id)} title="Delete" className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
