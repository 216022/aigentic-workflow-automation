import { useEffect, useMemo, useState } from 'react';
import { Search, Plus, CheckCircle2, X, Plug } from 'lucide-react';
import { apiRequest } from '../../api/client';
import {
  INTEGRATION_CATEGORIES,
  INTEGRATIONS_CATALOG,
  type IntegrationItem,
  type IntegrationSupportLevel,
} from '../../shared/integrationsCatalog';
import { NODE_MAP } from '../../shared/nodeCatalog';
import type { CredentialRecord, UserIntegrationState, WorkflowRecord } from '../../types/app';

const SUPPORT_LABEL: Record<IntegrationSupportLevel, string> = {
  native_runtime: 'Native runtime',
  http_webhook: 'HTTP / Webhook',
  mcp_compatible: 'MCP compatible',
  planned_connector: 'Planned connector',
};

interface IntegrationsPageProps {
  onWorkflowCreated: (wf: WorkflowRecord) => void;
}

export function IntegrationsPage({ onWorkflowCreated }: IntegrationsPageProps) {
  const [userStates, setUserStates] = useState<UserIntegrationState[]>([]);
  const [creds, setCreds] = useState<CredentialRecord[]>([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [supportFilter, setSupportFilter] = useState<'all' | IntegrationSupportLevel>('all');
  const [selected, setSelected] = useState<IntegrationItem | null>(null);
  const [selectedCredId, setSelectedCredId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ userIntegrations: UserIntegrationState[] }>('/api/integrations'),
      apiRequest<{ credentials: CredentialRecord[] }>('/api/credentials'),
    ])
      .then(([intRes, cRes]) => {
        setUserStates(intRes.userIntegrations);
        setCreds(cRes.credentials);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load integrations.'));
  }, []);

  const stateMap = useMemo(
    () => new Map(userStates.map((u) => [u.integrationId, u])),
    [userStates],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return INTEGRATIONS_CATALOG.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (supportFilter !== 'all' && item.supportLevel !== supportFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.includes(q))
      );
    });
  }, [category, search, supportFilter]);

  const handleAddToWorkflow = async (item: IntegrationItem) => {
    setBusy(true);
    setError(null);
    try {
      const def = NODE_MAP.get(item.defaultNodeType) ?? NODE_MAP.get('int_http')!;
      const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
        method: 'POST',
        body: {
          name: `${item.name} Automation`,
          description: item.description,
          status: 'draft',
          nodesJson: [
            {
              id: 'trigger_1',
              type: 'flowNode',
              position: { x: 80, y: 180 },
              data: {
                nodeType: 'trigger_manual',
                label: 'Manual Trigger',
                config: { samplePayload: '{}' },
                disabled: false,
              },
            },
            {
              id: 'int_1',
              type: 'flowNode',
              position: { x: 380, y: 180 },
              data: {
                nodeType: def.type,
                label: item.name,
                config: { ...def.defaultConfig, ...(selectedCredId ? { credentialId: selectedCredId } : {}) },
                disabled: false,
              },
            },
          ],
          edgesJson: [{ id: 'e1', source: 'trigger_1', sourceHandle: 'out', target: 'int_1' }],
        },
      });
      onWorkflowCreated(res.workflow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create workflow.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConnection = async (item: IntegrationItem) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await apiRequest<{ integration: UserIntegrationState }>(
        `/api/integrations/${item.id}/connect`,
        {
          method: 'POST',
          body: { credentialId: selectedCredId ? Number(selectedCredId) : null },
        },
      );
      setUserStates((prev) => {
        const rest = prev.filter((x) => x.integrationId !== item.id);
        return [...rest, res.integration];
      });
      setMessage(`${item.name} marked as ${res.integration.status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Connection update failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Integration Marketplace
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 tabular-nums">
          {INTEGRATIONS_CATALOG.length} cataloged connectors across {INTEGRATION_CATEGORIES.length} categories with transparent runtime support levels.
        </p>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search integrations (Slack, GitHub, Gemini...)"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm text-slate-700 dark:text-slate-300"
        >
          <option value="All">All Categories</option>
          {INTEGRATION_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(['all', 'native_runtime', 'http_webhook', 'mcp_compatible', 'planned_connector'] as const).map((lv) => (
            <button
              key={lv}
              type="button"
              onClick={() => setSupportFilter(lv)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                supportFilter === lv
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {lv === 'all' ? 'All' : SUPPORT_LABEL[lv]}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.slice(0, 90).map((item) => {
          const st = stateMap.get(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelected(item);
                setSelectedCredId(st?.credentialId ? String(st.credentialId) : '');
                setMessage(null);
              }}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:border-blue-400 dark:hover:border-blue-600 text-left transition-colors flex flex-col justify-between gap-3 cursor-pointer"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    {item.name}
                  </h3>
                  {st?.status === 'connected' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {item.category} · {SUPPORT_LABEL[item.supportLevel]} · v{item.version}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {item.description}
                </p>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
                Auth: {item.authRequirement}
              </div>
            </button>
          );
        })}
      </div>

      {filtered.length > 90 && (
        <p className="text-xs text-slate-500 text-center tabular-nums">
          Showing first 90 of {filtered.length} matching integrations. Refine search or category to narrow results.
        </p>
      )}

      {/* Detail modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plug className="w-4 h-4 text-blue-600" />
                <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">{selected.name}</h2>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <p className="text-xs text-slate-500">
                {selected.category} · {SUPPORT_LABEL[selected.supportLevel]} · Version {selected.version}
              </p>
              <p className="text-slate-700 dark:text-slate-300 text-xs leading-relaxed">{selected.description}</p>
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">Setup Instructions</div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{selected.setupGuide}</p>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">Link Vault Credential (Optional)</label>
                <select
                  value={selectedCredId}
                  onChange={(e) => setSelectedCredId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                >
                  <option value="">None / Platform-managed</option>
                  {creds.map((c) => <option key={c.id} value={String(c.id)}>{c.name} ({c.maskedPreview})</option>)}
                </select>
              </div>
              {message && <p className="text-xs text-emerald-600">{message}</p>}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 bg-slate-50 dark:bg-slate-900/40">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSaveConnection(selected)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer"
              >
                Save Configuration
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleAddToWorkflow(selected)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add to Workflow
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
