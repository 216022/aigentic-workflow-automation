import { useEffect, useState } from 'react';
import { Copy, Share2, Download, Plus, ArrowRight, Loader2, X } from 'lucide-react';
import { apiRequest } from '../../api/client';
import type { TemplateRecord, WorkflowRecord } from '../../types/app';

interface TemplatesPageProps {
  onCloned: (wf: WorkflowRecord) => void;
}

export function TemplatesPage({ onCloned }: TemplatesPageProps) {
  const [templates, setTemplates] = useState<TemplateRecord[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowRecord[]>([]);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [cloningId, setCloningId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [showPublish, setShowPublish] = useState(false);
  const [pubWfId, setPubWfId] = useState('');
  const [pubTitle, setPubTitle] = useState('');
  const [pubDesc, setPubDesc] = useState('');
  const [pubCat, setPubCat] = useState('AI Assistants');
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [tRes, wRes] = await Promise.all([
        apiRequest<{ templates: TemplateRecord[] }>('/api/templates'),
        apiRequest<{ workflows: WorkflowRecord[] }>('/api/workflows'),
      ]);
      setTemplates(tRes.templates);
      setWorkflows(wRes.workflows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load templates.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const categories = ['All', ...Array.from(new Set(templates.map((t) => t.category)))];
  const filtered = templates.filter((t) => {
    if (category !== 'All' && t.category !== category) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
  });

  const handleClone = async (id: number) => {
    setCloningId(id);
    setError(null);
    try {
      const res = await apiRequest<{ workflow: WorkflowRecord }>(`/api/templates/${id}/clone`, {
        method: 'POST',
      });
      onCloned(res.workflow);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to clone template.');
    } finally {
      setCloningId(null);
    }
  };

  const handleShare = async (tpl: TemplateRecord) => {
    const link = `${window.location.origin}/?template=${tpl.shareToken}`;
    await navigator.clipboard.writeText(link);
    setCopiedId(tpl.id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleDownload = (tpl: TemplateRecord) => {
    const blob = new Blob(
      [JSON.stringify({ name: tpl.title, description: tpl.description, nodes: tpl.nodesJson, edges: tpl.edgesJson }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.shareToken}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublish = async () => {
    setError(null);
    try {
      const res = await apiRequest<{ template: TemplateRecord }>('/api/templates/publish', {
        method: 'POST',
        body: {
          workflowId: Number(pubWfId),
          title: pubTitle.trim(),
          description: pubDesc.trim(),
          category: pubCat,
          isPublic: true,
        },
      });
      setTemplates((prev) => [res.template, ...prev]);
      setShowPublish(false);
      setPubTitle('');
      setPubDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish template.');
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Template Marketplace</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Preview, clone, customize, and publish reusable automation blueprints.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowPublish(true)}
          disabled={workflows.length === 0}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" /> Publish Workflow
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search templates..."
          className="max-w-xs w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-3 py-2 text-sm"
        >
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((tpl) => (
            <div key={tpl.id} className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="text-[11px] text-slate-500">
                  {tpl.category} · {tpl.authorName} · <span className="tabular-nums">{tpl.cloneCount} clones</span>
                </div>
                <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                  {tpl.title}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {tpl.description}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {(tpl.nodesJson ?? []).slice(0, 5).map((n, idx) => (
                    <div key={n.id} className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">{n.data.label}</span>
                      {idx < Math.min((tpl.nodesJson ?? []).length, 5) - 1 && <ArrowRight className="w-3 h-3 text-slate-400" />}
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleShare(tpl)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer">
                    <Share2 className="w-3.5 h-3.5" /> {copiedId === tpl.id ? 'Copied' : 'Share'}
                  </button>
                  <button type="button" onClick={() => handleDownload(tpl)} className="p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer" title="Download JSON">
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  disabled={cloningId === tpl.id}
                  onClick={() => handleClone(tpl.id)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
                >
                  {cloningId === tpl.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />}
                  Clone Template
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showPublish && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm">Publish Template</h2>
              <button type="button" onClick={() => setShowPublish(false)} className="p-1 text-slate-400 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3">
              <select value={pubWfId} onChange={(e) => setPubWfId(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                <option value="">Select workflow to publish...</option>
                {workflows.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
              </select>
              <input value={pubTitle} onChange={(e) => setPubTitle(e.target.value)} placeholder="Template Title" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
              <textarea rows={3} value={pubDesc} onChange={(e) => setPubDesc(e.target.value)} placeholder="What does this automation solve?" className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm" />
              <select value={pubCat} onChange={(e) => setPubCat(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
                {['AI Assistants', 'Research Automation', 'Email Automation', 'Software Development', 'Student Productivity', 'Data Processing', 'Content Creation', 'Business Productivity'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setShowPublish(false)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 cursor-pointer">Cancel</button>
              <button type="button" onClick={handlePublish} className="px-4 py-1.5 text-xs font-medium rounded-lg bg-blue-600 text-white cursor-pointer">Publish</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
