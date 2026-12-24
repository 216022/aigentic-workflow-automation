import { useState } from 'react';
import { X, Wand2, ArrowRight, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import type { WorkflowEdgeDTO, WorkflowNodeDTO, WorkflowRecord } from '../types/app';

interface WorkflowGeneratorModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (workflow: WorkflowRecord) => void;
}

interface GeneratedResult {
  workflow: {
    name: string;
    description: string;
    requiredCredentials: string[];
    nodes: WorkflowNodeDTO[];
    edges: WorkflowEdgeDTO[];
  };
  validation: {
    valid: boolean;
    issues: Array<{ severity: 'error' | 'warning'; message: string }>;
  };
}

const EXAMPLE_PROMPTS = [
  'Whenever I receive an email with a report, classify its urgency, summarize the key findings with AI, and notify me in my inbox.',
  'Take a research topic from a manual trigger, extract structured insights and a bullet summary in parallel, merge them, and save a Markdown file.',
  'Process an intake form submission, ask an AI agent to qualify priority, pause for human approval, and send a formatted alert.',
];

export function WorkflowGeneratorModal({ open, onClose, onCreated }: WorkflowGeneratorModalProps) {
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<GeneratedResult | null>(null);

  if (!open) return null;

  const handleGenerate = async () => {
    if (prompt.trim().length < 8) {
      setError('Describe the workflow in at least a short sentence.');
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const data = await apiRequest<GeneratedResult>('/api/ai/generate-workflow', {
        method: 'POST',
        body: { prompt: prompt.trim() },
      });
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate workflow.');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmCreate = async () => {
    if (!preview) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<{ workflow: WorkflowRecord }>('/api/workflows', {
        method: 'POST',
        body: {
          name: preview.workflow.name,
          description: preview.workflow.description,
          status: 'draft',
          nodesJson: preview.workflow.nodes,
          edgesJson: preview.workflow.edges,
          tagsJson: ['ai-generated'],
        },
      });
      setPreview(null);
      setPrompt('');
      onCreated(res.workflow);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save workflow.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] shadow-xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Wand2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display font-semibold text-base text-slate-900 dark:text-white">
              Generate Workflow from Natural Language
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close generator"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Describe what you want to automate
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="Whenever I receive an email with a PDF summary request, extract key insights using AI, ask for approval, and save the brief..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {EXAMPLE_PROMPTS.map((ex, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPrompt(ex)}
                  className="text-left text-xs px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                >
                  Example {i + 1}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {preview && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    {preview.workflow.name}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    {preview.workflow.description}
                  </p>
                </div>
                <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap inline-flex items-center gap-1">
                  {preview.validation.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" /> Valid graph
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Needs review
                    </>
                  )}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Generated pipeline ({preview.workflow.nodes.length} nodes · {preview.workflow.edges.length} connections)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {preview.workflow.nodes.map((node, idx) => (
                    <div key={node.id} className="flex items-center gap-2">
                      <div className="px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs">
                        <span className="font-medium text-slate-900 dark:text-slate-100">{node.data.label}</span>
                        <span className="text-slate-400 mx-1">·</span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{node.data.nodeType}</span>
                      </div>
                      {idx < preview.workflow.nodes.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {preview.workflow.requiredCredentials.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  External credentials suggested: {preview.workflow.requiredCredentials.join(', ')}
                </p>
              )}

              {preview.validation.issues.length > 0 && (
                <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
                  {preview.validation.issues.slice(0, 4).map((iss, i) => (
                    <li key={i}>• {iss.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3 bg-slate-50 dark:bg-slate-900/40">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          {!preview ? (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              {generating ? 'Generating graph...' : 'Generate Preview'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={generating}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Regenerate
              </button>
              <button
                type="button"
                onClick={handleConfirmCreate}
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                {saving ? 'Saving...' : 'Create & Open in Editor'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
