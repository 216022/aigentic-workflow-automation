import { useEffect, useState } from 'react';
import {
  RotateCcw,
  StopCircle,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Clock,
  Activity,
} from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { ExecutionRecord } from '../../types/app';

interface ExecutionsPageProps {
  initialExecutionId: number | null;
  onClearInitial: () => void;
}

export function ExecutionsPage({ initialExecutionId, onClearInitial }: ExecutionsPageProps) {
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [selected, setSelected] = useState<ExecutionRecord | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const res = await apiRequest<{ executions: ExecutionRecord[] }>(`/api/executions${qs}`);
      setExecutions(res.executions);
      if (initialExecutionId) {
        const hit = res.executions.find((e) => e.id === initialExecutionId);
        if (hit) setSelected(hit);
        onClearInitial();
      } else if (selected) {
        const fresh = res.executions.find((e) => e.id === selected.id);
        if (fresh) setSelected(fresh);
      } else if (res.executions.length > 0) {
        setSelected(res.executions[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load executions.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [statusFilter]);

  const handleAction = async (path: string, body?: unknown) => {
    setActionBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ execution: ExecutionRecord }>(path, { method: 'POST', body });
      setSelected(res.execution);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const filtered = executions.filter((e) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return e.workflowName.toLowerCase().includes(q) || String(e.id).includes(q);
  });

  const statusColor = (st: string) => {
    if (st === 'succeeded') return 'text-emerald-600 dark:text-emerald-400';
    if (st === 'failed') return 'text-red-600 dark:text-red-400';
    if (st === 'waiting_approval') return 'text-amber-600 dark:text-amber-400';
    return 'text-slate-500 dark:text-slate-400';
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Executions</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Inspect every real workflow run, node-level outputs, logs, retries, and human approval checkpoints.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by workflow name or run ID..."
          className="max-w-xs w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
        />
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {['all', 'succeeded', 'failed', 'waiting_approval', 'cancelled'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {st.replace('_', ' ')}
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
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-12 text-center space-y-2">
          <Activity className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">No executions found</p>
          <p className="text-xs text-slate-500">Run any workflow to see real execution traces and outputs here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Runs list */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden self-start max-h-[640px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((ex) => (
              <button
                key={ex.id}
                type="button"
                onClick={() => setSelected(ex)}
                className={`w-full p-4 text-left transition-colors cursor-pointer ${
                  selected?.id === ex.id
                    ? 'bg-blue-50/70 dark:bg-blue-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {ex.workflowName}
                  </span>
                  <span className={`text-xs font-medium capitalize shrink-0 ${statusColor(ex.status)}`}>
                    {ex.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 tabular-nums mt-1">
                  Run #{ex.id} · {ex.triggerType} · {ex.durationMs}ms · {new Date(ex.startedAt).toLocaleString()}
                </div>
              </button>
            ))}
          </div>

          {/* Detail inspector */}
          <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-5">
            {selected ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                      {selected.workflowName} · Run #{selected.id}
                    </h2>
                    <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                      Trigger: {selected.triggerType} · Duration: {selected.durationMs}ms · Status:{' '}
                      <span className={`font-medium capitalize ${statusColor(selected.status)}`}>
                        {selected.status.replace('_', ' ')}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {selected.status === 'waiting_approval' && (
                      <>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleAction(`/api/executions/${selected.id}/approve`, { approved: true })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => handleAction(`/api/executions/${selected.id}/approve`, { approved: false })}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-red-300 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {(selected.status === 'running' || selected.status === 'queued') && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleAction(`/api/executions/${selected.id}/cancel`)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <StopCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                    {(selected.status === 'failed' || selected.status === 'cancelled') && selected.workflowId && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleAction(`/api/executions/${selected.id}/retry`)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Retry
                      </button>
                    )}
                  </div>
                </div>

                {selected.errorMessage && (
                  <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                    {selected.errorMessage}
                  </div>
                )}

                <div className="space-y-3">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Node Results</h3>
                  {Object.values(selected.nodeResultsJson ?? {}).map((nr) => (
                    <details key={nr.nodeId} open={nr.status === 'failed' || nr.status === 'waiting_approval'} className="rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
                      <summary className="px-3.5 py-2.5 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-xs cursor-pointer">
                        <span className="font-medium text-slate-900 dark:text-white">
                          {nr.label} <span className="font-mono text-[11px] text-slate-400">({nr.nodeType})</span>
                        </span>
                        <span className={`font-medium capitalize tabular-nums ${statusColor(nr.status)}`}>
                          {nr.status.replace('_', ' ')} · {nr.durationMs}ms
                        </span>
                      </summary>
                      <div className="p-3 space-y-2 text-[11px] font-mono">
                        {nr.error && <div className="text-red-600 dark:text-red-400">Error: {nr.error}</div>}
                        <div>
                          <div className="text-slate-500 mb-1">Output</div>
                          <pre className="p-2 rounded bg-slate-950 text-slate-100 overflow-x-auto max-h-48">
                            {JSON.stringify(nr.output, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </details>
                  ))}
                </div>

                {selected.logsJson?.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Execution Log
                    </h3>
                    <div className="p-3 rounded-lg bg-slate-950 text-slate-200 font-mono text-[11px] space-y-1 max-h-48 overflow-y-auto">
                      {selected.logsJson.map((l, idx) => (
                        <div key={idx} className={l.level === 'error' ? 'text-red-400' : l.level === 'warn' ? 'text-amber-300' : l.level === 'success' ? 'text-emerald-400' : 'text-slate-300'}>
                          [{new Date(l.timestamp).toLocaleTimeString()}] {l.message}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-slate-500">Select an execution on the left to inspect its trace.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
