import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Plus, Wand2, Bot, Plug, ArrowRight, AlertCircle } from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { ExecutionRecord, NavSection, WorkflowRecord } from '../../types/app';

interface OverviewResponse {
  stats: {
    totalWorkflows: number;
    activeWorkflows: number;
    totalAgents: number;
    totalCredentials: number;
    connectedMcpServers: number;
    totalExecutions: number;
    waitingApproval: number;
    successRate: number | null;
    monthlyRunLimit: number;
  };
  chart: Array<{ day: string; succeeded: number; failed: number }>;
  recentExecutions: ExecutionRecord[];
  recentWorkflows: Array<{ id: number; name: string; status: string; updatedAt: string }>;
}

interface OverviewPageProps {
  onNavigate: (section: NavSection) => void;
  onOpenGenerator: () => void;
  onOpenWorkflowById: (id: number) => void;
  onOpenExecution: (id: number) => void;
  onWorkflowCreated: (wf: WorkflowRecord) => void;
}

export function OverviewPage({
  onNavigate,
  onOpenGenerator,
  onOpenWorkflowById,
  onOpenExecution,
  onWorkflowCreated,
}: OverviewPageProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    apiRequest<OverviewResponse>('/api/overview')
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load overview.'))
      .finally(() => setLoading(false));
  }, []);

  const handleQuickCreate = async () => {
    try {
      const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
        method: 'POST',
        body: {
          name: 'New Automation',
          description: 'Created from workspace overview',
          status: 'draft',
          nodesJson: [
            {
              id: 'trigger_1',
              type: 'flowNode',
              position: { x: 100, y: 180 },
              data: {
                nodeType: 'trigger_manual',
                label: 'Manual Trigger',
                config: { samplePayload: '{\n  "topic": "Automation test"\n}' },
                disabled: false,
              },
            },
          ],
          edgesJson: [],
        },
      });
      onWorkflowCreated(res.workflow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workflow.');
    }
  };

  if (loading) {
    return (
      <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
        <div className="h-8 w-48 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Workspace Overview</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Real-time metrics across your personal workflows, AI agents, and execution runs.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenGenerator}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 dark:hover:bg-blue-950/70 whitespace-nowrap cursor-pointer"
          >
            <Wand2 className="w-3.5 h-3.5" /> Generate with AI
          </button>
          <button
            type="button"
            onClick={handleQuickCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> New Workflow
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {stats && stats.waitingApproval > 0 && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{stats.waitingApproval}</strong> execution{stats.waitingApproval === 1 ? '' : 's'} paused waiting for your approval.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('executions')}
            className="text-xs font-medium text-amber-900 dark:text-amber-200 hover:underline whitespace-nowrap cursor-pointer"
          >
            Review now
          </button>
        </div>
      )}

      {/* 4-column metric strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Workflows</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats?.totalWorkflows ?? 0}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {stats?.activeWorkflows ?? 0} active
          </p>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">AI Agents</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats?.totalAgents ?? 0}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {stats?.connectedMcpServers ?? 0} MCP connected
          </p>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Executions</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats?.totalExecutions ?? 0}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            of {stats?.monthlyRunLimit ?? 500} limit
          </p>
        </div>
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Success Rate</p>
          <p className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {stats?.successRate !== null && stats?.successRate !== undefined ? `${stats.successRate}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
            {stats?.totalCredentials ?? 0} vault secrets
          </p>
        </div>
      </div>

      {/* Execution Activity Chart + Quick Navigation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
              Execution Activity (Last 7 Days)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">Live PostgreSQL records</span>
          </div>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.chart ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 8,
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="succeeded" name="Succeeded" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="failed" name="Failed" fill="#dc2626" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Quick Launch</h2>
            <button
              type="button"
              onClick={() => onNavigate('templates')}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 flex items-center justify-between text-left transition-colors cursor-pointer"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white">Browse Templates</div>
                <div className="text-[11px] text-slate-500">Clone ready-made automations</div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('agents')}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 flex items-center justify-between text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Bot className="w-4 h-4 text-blue-600" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">Open AI Agent Studio</div>
                  <div className="text-[11px] text-slate-500">Configure tools & RAG memory</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('mcp')}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 flex items-center justify-between text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Plug className="w-4 h-4 text-emerald-600" />
                <div>
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">Connect MCP Server</div>
                  <div className="text-[11px] text-slate-500">Discover external tool schemas</div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400" />
            </button>
          </div>
        </div>
      </div>

      {/* Recent lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Recent Workflows</h2>
            <button type="button" onClick={() => onNavigate('workflows')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              View all
            </button>
          </div>
          {!data?.recentWorkflows.length ? (
            <p className="p-6 text-xs text-slate-500 text-center">No workflows created yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentWorkflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => onOpenWorkflowById(wf.id)}
                  className="w-full px-5 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/40 text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{wf.name}</span>
                  <span className="text-xs text-slate-500 capitalize shrink-0 ml-3">{wf.status}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Recent Executions</h2>
            <button type="button" onClick={() => onNavigate('executions')} className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer">
              View all
            </button>
          </div>
          {!data?.recentExecutions.length ? (
            <p className="p-6 text-xs text-slate-500 text-center">No workflow executions yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.recentExecutions.map((ex) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => onOpenExecution(ex.id)}
                  className="w-full px-5 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-900/40 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ex.workflowName}
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Run #{ex.id} · {ex.durationMs}ms
                    </div>
                  </div>
                  <span className={`text-xs font-medium capitalize shrink-0 ml-3 ${
                    ex.status === 'succeeded'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : ex.status === 'failed'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}>
                    {ex.status.replace('_', ' ')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
