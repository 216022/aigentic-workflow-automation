import { useEffect, useState } from 'react';
import { KeyRound, Plus, Trash2, Download, ShieldAlert, Lock, Save, Check } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { NODE_CATALOG } from '../../shared/nodeCatalog';
import { logOut } from '../../lib/firebase';
import type {
  AuditLogRecord,
  CredentialRecord,
  UserProfile,
  VariableRecord,
} from '../../types/app';

export function CredentialsPage() {
  const [items, setItems] = useState<CredentialRecord[]>([]);
  const [name, setName] = useState('');
  const [serviceType, setServiceType] = useState('openai');
  const [authType, setAuthType] = useState<'api_key' | 'bearer' | 'webhook' | 'basic' | 'oauth2'>('bearer');
  const [secretValue, setSecretValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ credentials: CredentialRecord[] }>('/api/credentials');
      setItems(res.credentials);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load credentials.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ credential: CredentialRecord }>('/api/credentials', {
        method: 'POST',
        body: { name: name.trim(), serviceType, authType, secretValue },
      });
      setItems((prev) => [res.credential, ...prev]);
      setName('');
      setSecretValue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save credential.');
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Credential Vault</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Store external service keys encrypted at rest (AES-256-GCM). Secret values are never returned to the browser or written to execution logs. Google Gemini is platform-managed and does not require a vault entry.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">{error}</div>}

      <form onSubmit={handleCreate} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-600" /> Add Encrypted Credential
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Label (e.g. GitHub Personal Token)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          <input required value={serviceType} onChange={(e) => setServiceType(e.target.value)} placeholder="Service (e.g. github, slack, telegram)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          <select value={authType} onChange={(e) => setAuthType(e.target.value as 'api_key' | 'bearer' | 'webhook' | 'basic' | 'oauth2')} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
            <option value="bearer">Bearer Token</option>
            <option value="api_key">API Key Header (x-api-key)</option>
            <option value="webhook">Webhook URL</option>
            <option value="basic">Basic Auth</option>
            <option value="oauth2">OAuth 2.0 Token</option>
          </select>
          <input required type="password" value={secretValue} onChange={(e) => setSecretValue(e.target.value)} placeholder="Secret token value" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono" />
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Encrypt & Save
        </button>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading credentials...</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <KeyRound className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
            <p className="text-xs text-slate-500">No external credentials stored yet.</p>
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Service</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Preview</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{c.name}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{c.serviceType}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-400">{c.authType}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{c.maskedPreview}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/credentials/${c.id}`, { method: 'DELETE' });
                        setItems((prev) => prev.filter((x) => x.id !== c.id));
                      }}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function VariablesPage() {
  const [vars, setVars] = useState<VariableRecord[]>([]);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ variables: VariableRecord[] }>('/api/variables')
      .then((res) => setVars(res.variables))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load variables.'));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiRequest<{ variable: VariableRecord }>('/api/variables', {
        method: 'POST',
        body: { key: key.trim().toUpperCase(), value, isSecret, description },
      });
      setVars((prev) => {
        const rest = prev.filter((x) => x.key !== res.variable.key);
        return [...rest, res.variable].sort((a, b) => a.key.localeCompare(b.key));
      });
      setKey('');
      setValue('');
      setDescription('');
      setIsSecret(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save variable.');
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Workspace Variables</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Reference variables anywhere in your workflow nodes using <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{'{{vars.KEY}}'}</code>.
        </p>
      </div>

      {error && <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">{error}</div>}

      <form onSubmit={handleSave} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input required value={key} onChange={(e) => setKey(e.target.value)} placeholder="KEY_NAME" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono uppercase" />
          <input required value={value} onChange={(e) => setValue(e.target.value)} placeholder="Value" type={isSecret ? 'password' : 'text'} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" checked={isSecret} onChange={(e) => setIsSecret(e.target.checked)} />
            Encrypt as secret value
          </label>
          <button type="submit" className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer">Save Variable</button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        {vars.length === 0 ? (
          <p className="p-8 text-xs text-slate-500 text-center">No workspace variables configured yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <tr>
                <th className="px-4 py-3">Key</th>
                <th className="px-4 py-3">Value</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vars.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3 font-mono font-medium text-slate-900 dark:text-white">{v.key}</td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400 truncate max-w-xs">{v.valueText}</td>
                  <td className="px-4 py-3 text-slate-500">{v.description || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiRequest(`/api/variables/${v.id}`, { method: 'DELETE' });
                        setVars((prev) => prev.filter((x) => x.id !== v.id));
                      }}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export function DocsPage() {
  return (
    <div className="p-6 md:p-8 max-w-5xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Documentation</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Expression syntax, security architecture, MCP protocol integration, and full node catalog reference.
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2">
          <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Expression Syntax</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Pass upstream data into any downstream node field using double curly braces:
          </p>
          <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto">
{`{{trigger.field}}       // Trigger payload
{{ai_1.text}}           // Output from node id "ai_1"
{{vars.MY_API_BASE}}    // Workspace variable`}
          </pre>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-2">
          <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Webhook Triggers</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Each workflow receives an unguessable webhook token. Copy it from the editor toolbar and send HTTP POST JSON:
          </p>
          <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto">
{`POST /api/hooks/{webhookToken}
Content-Type: application/json
{ "event": "order.created", "id": 42 }`}
          </pre>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3">
        <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
          Node Reference ({NODE_CATALOG.length} Typed Nodes)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {NODE_CATALOG.map((n) => (
            <div key={n.type} className="p-3 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
              <div className="font-medium text-slate-900 dark:text-white">{n.label}</div>
              <div className="font-mono text-[10px] text-blue-600 dark:text-blue-400">{n.type}</div>
              <p className="text-[11px] text-slate-500 mt-1">{n.description}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

interface SettingsPageProps {
  profile: UserProfile;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onProfileUpdated: (p: UserProfile) => void;
}

export function SettingsPage({ profile, theme, onToggleTheme, onProfileUpdated }: SettingsPageProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    apiRequest<{ logs: AuditLogRecord[] }>('/api/audit-logs')
      .then((res) => setAuditLogs(res.logs))
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/me', {
        method: 'PUT',
        body: { displayName: displayName.trim(), bio: bio.trim(), theme },
      });
      onProfileUpdated(res.user);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    const data = await apiRequest('/api/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flowforge-workspace-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    await apiRequest('/api/account', { method: 'DELETE' });
    await logOut();
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Workspace Settings</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage your personal profile, appearance, audit trail, data export, and workspace lifecycle.
        </p>
      </div>

      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] space-y-4">
        <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Profile & Appearance</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Display Name</label>
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Email</label>
            <input disabled value={profile.email} className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-3 py-2 text-sm text-slate-500" />
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-400">Workspace Notes</label>
          <textarea rows={2} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button type="button" onClick={onToggleTheme} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
            Switch to {theme === 'dark' ? 'Light' : 'Dark'} Theme
          </button>
          <button type="button" onClick={handleSave} disabled={saving} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer">
            {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
            {saved ? 'Saved' : 'Save Profile'}
          </button>
        </div>
      </section>

      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-slate-900 dark:text-white">Export Workspace Data</h2>
          <p className="text-xs text-slate-500 mt-0.5">Download all workflows, agents, MCP metadata, variables, and execution history (encrypted secrets excluded).</p>
        </div>
        <button type="button" onClick={handleExport} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">
          <Download className="w-3.5 h-3.5" /> Download JSON
        </button>
      </section>

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200">
          Security Audit Log
        </div>
        {auditLogs.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 text-center">No audit events recorded yet.</p>
        ) : (
          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {auditLogs.map((l) => (
              <div key={l.id} className="px-5 py-2.5 flex items-center justify-between">
                <span className="font-mono text-slate-800 dark:text-slate-200">{l.action} · {l.resourceType} {l.resourceId}</span>
                <span className="text-slate-400 tabular-nums">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="p-6 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display font-semibold text-sm text-red-700 dark:text-red-400 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" /> Delete Personal Workspace
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">Permanently removes your workflows, agents, credentials, MCP configs, and execution history.</p>
        </div>
        {!confirmDelete ? (
          <button type="button" onClick={() => setConfirmDelete(true)} className="px-3.5 py-2 text-xs font-medium rounded-lg border border-red-300 dark:border-red-800 text-red-600 cursor-pointer">
            Delete Account
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 cursor-pointer">Cancel</button>
            <button type="button" onClick={handleDeleteAccount} className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-red-600 text-white cursor-pointer">Confirm Permanent Delete</button>
          </div>
        )}
      </section>
    </div>
  );
}
