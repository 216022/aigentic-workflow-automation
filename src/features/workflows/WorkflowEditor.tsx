import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  type Connection,
  type Edge,
  type Node,
  BackgroundVariant,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import {
  ArrowLeft,
  Save,
  Play,
  Undo2,
  Redo2,
  LayoutGrid,
  CheckCircle2,
  AlertTriangle,
  Download,
  Copy,
  Trash2,
  Search,
  History,
  Settings2,
  Terminal,
  Power,
  Loader2,
  X,
  Plus,
} from 'lucide-react';
import { FlowNode } from './FlowNode';
import { NODE_CATALOG, NODE_CATEGORY_META, NODE_MAP, type NodeCategory } from '../../shared/nodeCatalog';
import { NodeIcon } from '../../components/IconMap';
import { apiRequest } from '../../api/client';
import type {
  AgentRecord,
  CredentialRecord,
  ExecutionRecord,
  FlowNodeData,
  McpServerRecord,
  WorkflowEdgeDTO,
  WorkflowNodeDTO,
  WorkflowRecord,
  WorkflowVersionRecord,
} from '../../types/app';

const nodeTypes = { flowNode: FlowNode };

interface WorkflowEditorProps {
  workflow: WorkflowRecord;
  theme: 'light' | 'dark';
  onBack: () => void;
  onUpdated: (wf: WorkflowRecord) => void;
  onOpenExecution: (execId: number) => void;
}

function EditorInner({ workflow, theme, onBack, onUpdated, onOpenExecution }: WorkflowEditorProps) {
  const { screenToFlowPosition, fitView } = useReactFlow();
  const [name, setName] = useState(workflow.name);
  const [status, setStatus] = useState<'draft' | 'active' | 'paused'>(workflow.status);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(
    (workflow.nodesJson ?? []).map((n) => ({
      ...n,
      type: 'flowNode',
      data: { ...n.data, config: n.data?.config ?? {} },
    })) as Node[],
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    (workflow.edgesJson ?? []).map((e) => ({
      ...e,
      id: e.id || `e_${e.source}_${e.target}`,
      style: { stroke: theme === 'dark' ? '#64748b' : '#94a3b8' },
    })) as Edge[],
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [paletteSearch, setPaletteSearch] = useState('');
  const [paletteCategory, setPaletteCategory] = useState<'all' | NodeCategory>('all');
  const [rightTab, setRightTab] = useState<'config' | 'output' | 'versions'>('config');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [autosave, setAutosave] = useState(true);
  const [running, setRunning] = useState(false);
  const [lastExecution, setLastExecution] = useState<ExecutionRecord | null>(null);
  const [validationResult, setValidationResult] = useState<{
    valid: boolean;
    issues: Array<{ severity: 'error' | 'warning'; message: string; nodeId?: string }>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webhookCopied, setWebhookCopied] = useState(false);

  // Lookup data for node selects
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [creds, setCreds] = useState<CredentialRecord[]>([]);
  const [mcpServers, setMcpServers] = useState<McpServerRecord[]>([]);
  const [versions, setVersions] = useState<WorkflowVersionRecord[]>([]);

  // Undo / redo history stacks
  const [past, setPast] = useState<Array<{ nodes: Node[]; edges: Edge[] }>>([]);
  const [future, setFuture] = useState<Array<{ nodes: Node[]; edges: Edge[] }>>([]);
  const isDirtyRef = useRef(false);

  const pushHistory = useCallback(() => {
    setPast((prev) => [...prev.slice(-24), { nodes, edges }]);
    setFuture([]);
    isDirtyRef.current = true;
  }, [nodes, edges]);

  const handleUndo = () => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setFuture((f) => [{ nodes, edges }, ...f.slice(0, 24)]);
    setPast((p) => p.slice(0, -1));
    setNodes(prev.nodes);
    setEdges(prev.edges);
  };

  const handleRedo = () => {
    if (!future.length) return;
    const next = future[0];
    setPast((p) => [...p.slice(-24), { nodes, edges }]);
    setFuture((f) => f.slice(1));
    setNodes(next.nodes);
    setEdges(next.edges);
  };

  useEffect(() => {
    Promise.all([
      apiRequest<{ agents: AgentRecord[] }>('/api/agents').catch(() => ({ agents: [] })),
      apiRequest<{ credentials: CredentialRecord[] }>('/api/credentials').catch(() => ({ credentials: [] })),
      apiRequest<{ servers: McpServerRecord[] }>('/api/mcp/servers').catch(() => ({ servers: [] })),
      apiRequest<{ versions: WorkflowVersionRecord[] }>(`/api/workflows/${workflow.id}/versions`).catch(() => ({ versions: [] })),
    ]).then(([a, c, m, v]) => {
      setAgents(a.agents);
      setCreds(c.credentials);
      setMcpServers(m.servers);
      setVersions(v.versions);
    });
  }, [workflow.id]);

  const saveWorkflow = useCallback(
    async (createSnapshot = false) => {
      setSaving(true);
      setErrorMsg(null);
      try {
        const cleanNodes: WorkflowNodeDTO[] = nodes.map((n) => {
          const d = n.data as unknown as FlowNodeData;
          return {
            id: n.id,
            type: 'flowNode',
            position: n.position,
            data: {
              nodeType: d.nodeType,
              label: d.label,
              config: d.config ?? {},
              disabled: Boolean(d.disabled),
            },
          };
        });
        const cleanEdges: WorkflowEdgeDTO[] = edges.map((e) => ({
          id: e.id,
          source: e.source,
          sourceHandle: e.sourceHandle ?? 'out',
          target: e.target,
          targetHandle: e.targetHandle ?? null,
        }));

        const res = await apiRequest<{ workflow: WorkflowRecord }>(`/api/workflows/${workflow.id}`, {
          method: 'PUT',
          body: {
            name: name.trim() || 'Untitled Workflow',
            status,
            nodesJson: cleanNodes,
            edgesJson: cleanEdges,
            createVersionSnapshot: createSnapshot,
            versionNote: createSnapshot ? `Manual save snapshot` : undefined,
          },
        });
        onUpdated(res.workflow);
        isDirtyRef.current = false;
        setSavedNotice(createSnapshot ? `Saved v${res.workflow.version}` : 'Saved');
        setTimeout(() => setSavedNotice(null), 2200);
        if (createSnapshot) {
          const v = await apiRequest<{ versions: WorkflowVersionRecord[] }>(`/api/workflows/${workflow.id}/versions`);
          setVersions(v.versions);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save workflow.');
      } finally {
        setSaving(false);
      }
    },
    [edges, name, nodes, onUpdated, status, workflow.id],
  );

  // Debounced autosave
  useEffect(() => {
    if (!autosave || !isDirtyRef.current) return;
    const t = setTimeout(() => {
      saveWorkflow(false);
    }, 2200);
    return () => clearTimeout(t);
  }, [nodes, edges, name, status, autosave, saveWorkflow]);

  const onConnect = useCallback(
    (params: Connection) => {
      pushHistory();
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e_${params.source}_${params.sourceHandle ?? 'out'}_${params.target}_${Date.now()}`,
            animated: true,
            style: { stroke: theme === 'dark' ? '#60a5fa' : '#2563eb' },
          },
          eds,
        ),
      );
    },
    [pushHistory, setEdges, theme],
  );

  const addNodeAt = useCallback(
    (nodeType: string, position?: { x: number; y: number }) => {
      const def = NODE_MAP.get(nodeType);
      if (!def) return;
      pushHistory();
      const id = `${nodeType.split('_')[0]}_${Date.now().toString(36).slice(-4)}`;
      const pos = position ?? {
        x: 120 + (nodes.length % 4) * 260,
        y: 120 + Math.floor(nodes.length / 4) * 140,
      };
      const newNode: Node = {
        id,
        type: 'flowNode',
        position: pos,
        data: {
          nodeType: def.type,
          label: def.label,
          config: { ...def.defaultConfig },
          disabled: false,
        },
      };
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(id);
      setRightTab('config');
    },
    [nodes.length, pushHistory, setNodes],
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const nodeType = event.dataTransfer.getData('application/flowforge-node');
      if (!nodeType) return;
      const position = screenToFlowPosition({ x: event.clientX, y: event.clientY });
      addNodeAt(nodeType, position);
    },
    [addNodeAt, screenToFlowPosition],
  );

  const handleAutoLayout = () => {
    pushHistory();
    const inDeg = new Map<string, number>();
    const adj = new Map<string, string[]>();
    nodes.forEach((n) => {
      inDeg.set(n.id, 0);
      adj.set(n.id, []);
    });
    edges.forEach((e) => {
      if (adj.has(e.source) && inDeg.has(e.target)) {
        adj.get(e.source)!.push(e.target);
        inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
      }
    });
    const level = new Map<string, number>();
    const queue = nodes.filter((n) => (inDeg.get(n.id) ?? 0) === 0).map((n) => n.id);
    queue.forEach((id) => level.set(id, 0));
    while (queue.length) {
      const curr = queue.shift()!;
      const lvl = level.get(curr) ?? 0;
      for (const next of adj.get(curr) ?? []) {
        level.set(next, Math.max(level.get(next) ?? 0, lvl + 1));
        inDeg.set(next, (inDeg.get(next) ?? 1) - 1);
        if (inDeg.get(next) === 0) queue.push(next);
      }
    }
    const cols = new Map<number, Node[]>();
    nodes.forEach((n) => {
      const l = level.get(n.id) ?? 0;
      const arr = cols.get(l) ?? [];
      arr.push(n);
      cols.set(l, arr);
    });
    const positioned: Node[] = [];
    for (const [colIdx, colNodes] of cols.entries()) {
      colNodes.forEach((n, rowIdx) => {
        positioned.push({
          ...n,
          position: { x: 80 + colIdx * 300, y: 80 + rowIdx * 150 },
        });
      });
    }
    setNodes(positioned);
    setTimeout(() => fitView({ padding: 0.2 }), 60);
  };

  const handleValidate = async () => {
    try {
      const res = await apiRequest<{
        valid: boolean;
        issues: Array<{ severity: 'error' | 'warning'; message: string; nodeId?: string }>;
      }>('/api/workflows/validate', {
        method: 'POST',
        body: { nodes, edges },
      });
      setValidationResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Validation failed.');
    }
  };

  const handleRun = async () => {
    setRunning(true);
    setErrorMsg(null);
    setValidationResult(null);
    try {
      await saveWorkflow(false);
      // Mark running visually on nodes
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: { ...(n.data as FlowNodeData), executionStatus: 'running' },
        })),
      );
      const res = await apiRequest<{ execution: ExecutionRecord }>(`/api/workflows/${workflow.id}/run`, {
        method: 'POST',
        body: {
          nodesOverride: nodes,
          edgesOverride: edges,
          wait: true,
        },
      });
      setLastExecution(res.execution);
      const results = res.execution.nodeResultsJson ?? {};
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: {
            ...(n.data as FlowNodeData),
            executionStatus: results[n.id]?.status ?? undefined,
          },
        })),
      );
      setRightTab('output');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Execution failed.');
      setNodes((nds) =>
        nds.map((n) => ({
          ...n,
          data: { ...(n.data as FlowNodeData), executionStatus: undefined },
        })),
      );
    } finally {
      setRunning(false);
    }
  };

  const handleExport = () => {
    const payload = {
      name,
      description: workflow.description,
      version: workflow.version,
      nodes,
      edges,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.flowforge.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyWebhook = async () => {
    const url = `${window.location.origin}/api/hooks/${workflow.webhookToken}`;
    await navigator.clipboard.writeText(url);
    setWebhookCopied(true);
    setTimeout(() => setWebhookCopied(false), 1800);
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );
  const selectedDef = selectedNode
    ? NODE_MAP.get((selectedNode.data as unknown as FlowNodeData).nodeType)
    : null;

  const updateSelectedNode = (patch: Partial<FlowNodeData>) => {
    if (!selectedNodeId) return;
    isDirtyRef.current = true;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNodeId ? { ...n, data: { ...(n.data as FlowNodeData), ...patch } } : n,
      ),
    );
  };

  const updateSelectedConfig = (key: string, value: unknown) => {
    if (!selectedNode) return;
    const d = selectedNode.data as unknown as FlowNodeData;
    updateSelectedNode({ config: { ...(d.config ?? {}), [key]: value } });
  };

  const deleteSelectedNode = () => {
    if (!selectedNodeId) return;
    pushHistory();
    setNodes((nds) => nds.filter((n) => n.id !== selectedNodeId));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNodeId && e.target !== selectedNodeId));
    setSelectedNodeId(null);
  };

  const filteredCatalog = useMemo(() => {
    const q = paletteSearch.trim().toLowerCase();
    return NODE_CATALOG.filter((n) => {
      if (paletteCategory !== 'all' && n.category !== paletteCategory) return false;
      if (!q) return true;
      return n.label.toLowerCase().includes(q) || n.description.toLowerCase().includes(q) || n.type.includes(q);
    });
  }, [paletteCategory, paletteSearch]);

  const restoreVersion = (v: WorkflowVersionRecord) => {
    pushHistory();
    setNodes(
      (v.nodesJson ?? []).map((n) => ({ ...n, type: 'flowNode' })) as Node[],
    );
    setEdges((v.edgesJson ?? []) as Edge[]);
    setSavedNotice(`Restored v${v.version}`);
    setTimeout(() => setSavedNotice(null), 2200);
  };

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-[#0B1120]">
      {/* Editor Top Toolbar */}
      <div className="h-14 px-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            title="Back to Workflows"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              isDirtyRef.current = true;
              setName(e.target.value);
            }}
            className="font-display font-semibold text-sm bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-500 rounded-md px-2 py-1 text-slate-900 dark:text-white focus:outline-none min-w-[160px] max-w-[260px]"
          />
          <select
            value={status}
            onChange={(e) => {
              isDirtyRef.current = true;
              setStatus(e.target.value as 'draft' | 'active' | 'paused');
            }}
            className="text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
          </select>
          <span className="hidden lg:inline text-xs text-slate-400 tabular-nums whitespace-nowrap">
            v{workflow.version} {savedNotice ? `· ${savedNotice}` : saving ? '· Saving...' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={handleUndo} disabled={!past.length} title="Undo" className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleRedo} disabled={!future.length} title="Redo" className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 cursor-pointer">
            <Redo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleAutoLayout} title="Auto-layout nodes" className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleValidate} className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer">
            Validate
          </button>
          <button type="button" onClick={handleCopyWebhook} className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer">
            <Copy className="w-3.5 h-3.5" />
            {webhookCopied ? 'Copied' : 'Webhook'}
          </button>
          <button type="button" onClick={handleExport} title="Export JSON" className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <Download className="w-3.5 h-3.5" />
          </button>
          <label className="hidden xl:flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 px-2 cursor-pointer">
            <input type="checkbox" checked={autosave} onChange={(e) => setAutosave(e.target.checked)} className="rounded" />
            Autosave
          </label>
          <button
            type="button"
            onClick={() => saveWorkflow(true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {running ? 'Running...' : 'Run Workflow'}
          </button>
        </div>
      </div>

      {/* Validation / Error banner */}
      {(errorMsg || validationResult) && (
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-4 text-xs">
          {errorMsg ? (
            <span className="text-red-600 dark:text-red-400 font-medium">{errorMsg}</span>
          ) : validationResult ? (
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              {validationResult.valid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              )}
              <span>
                {validationResult.valid && validationResult.issues.length === 0
                  ? 'Workflow graph is valid with zero issues.'
                  : validationResult.issues.map((i) => i.message).slice(0, 3).join(' · ')}
              </span>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setValidationResult(null);
            }}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 3-pane workspace: Node Palette | Canvas | Inspector */}
      <div className="flex-1 flex min-h-0">
        {/* Left Node Palette */}
        <aside className="w-[248px] border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col shrink-0 hidden md:flex">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={paletteSearch}
                onChange={(e) => setPaletteSearch(e.target.value)}
                placeholder="Search nodes..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {(['all', 'triggers', 'logic', 'ai', 'integrations'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPaletteCategory(cat)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    paletteCategory === cat
                      ? 'bg-slate-900 text-white dark:bg-blue-600'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat === 'all' ? 'All' : cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            {filteredCatalog.map((def) => {
              const meta = NODE_CATEGORY_META[def.category];
              return (
                <button
                  key={def.type}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/flowforge-node', def.type);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => addNodeAt(def.type)}
                  className="w-full flex items-center gap-2.5 p-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-grab active:cursor-grabbing group"
                >
                  <div
                    className="w-7 h-7 rounded-md flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${meta.color}16`, color: meta.color }}
                  >
                    <NodeIcon name={def.icon} className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                      {def.label}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {def.description}
                    </div>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Canvas */}
        <div className="flex-1 relative min-w-0" onDragOver={onDragOver} onDrop={onDrop}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_e, node) => {
              setSelectedNodeId(node.id);
              setRightTab('config');
            }}
            onPaneClick={() => setSelectedNodeId(null)}
            nodeTypes={nodeTypes}
            fitView
            deleteKeyCode={['Backspace', 'Delete']}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.2}
              color={theme === 'dark' ? '#334155' : '#cbd5e1'}
            />
            <Controls position="bottom-left" />
            <MiniMap
              position="bottom-right"
              nodeColor={(n) => {
                const nt = (n.data as unknown as FlowNodeData)?.nodeType;
                const cat = NODE_MAP.get(nt)?.category ?? 'logic';
                return NODE_CATEGORY_META[cat].color;
              }}
            />
          </ReactFlow>

          {nodes.length === 0 && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <div className="text-center max-w-xs p-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/80">
                <p className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                  Start building your workflow
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Click or drag any node from the left palette onto the canvas to begin.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Inspector Drawer */}
        <aside className="w-[320px] border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] flex flex-col shrink-0">
          <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 text-xs font-medium">
            <button
              type="button"
              onClick={() => setRightTab('config')}
              className={`py-2.5 inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                rightTab === 'config'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" /> Config
            </button>
            <button
              type="button"
              onClick={() => setRightTab('output')}
              className={`py-2.5 inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                rightTab === 'output'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" /> Output
            </button>
            <button
              type="button"
              onClick={() => setRightTab('versions')}
              className={`py-2.5 inline-flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                rightTab === 'versions'
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                  : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" /> History
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {rightTab === 'config' && (
              selectedNode && selectedDef ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-slate-400 truncate">{selectedNode.id} · {selectedDef.type}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{selectedDef.description}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedNode({ disabled: !(selectedNode.data as unknown as FlowNodeData).disabled })
                        }
                        title="Enable / Disable node"
                        className="p-1.5 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={deleteSelectedNode}
                        title="Delete node"
                        className="p-1.5 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50 text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Node Label</label>
                    <input
                      type="text"
                      value={(selectedNode.data as unknown as FlowNodeData).label ?? ''}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {selectedDef.fields.map((field) => {
                    const cfg = (selectedNode.data as unknown as FlowNodeData).config ?? {};
                    const val = cfg[field.key] ?? field.defaultValue ?? '';
                    return (
                      <div key={field.key} className="space-y-1.5">
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {field.label} {field.required && <span className="text-red-500">*</span>}
                        </label>
                        {field.type === 'textarea' || field.type === 'json' || field.type === 'code' ? (
                          <textarea
                            rows={field.type === 'code' ? 7 : field.type === 'json' ? 5 : 3}
                            value={typeof val === 'string' ? val : JSON.stringify(val, null, 2)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            placeholder={field.placeholder}
                            className={`w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500 ${
                              field.type === 'json' || field.type === 'code' ? 'font-mono text-[11px]' : ''
                            }`}
                          />
                        ) : field.type === 'select' ? (
                          <select
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                          >
                            {field.options?.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'agent_select' ? (
                          <select
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">Default (inline config)</option>
                            {agents.map((a) => (
                              <option key={a.id} value={String(a.id)}>
                                {a.name}
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'credential_select' ? (
                          <select
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">None</option>
                            {creds.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name} ({c.serviceType})
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'mcp_select' ? (
                          <select
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">Select MCP Server...</option>
                            {mcpServers.map((m) => (
                              <option key={m.id} value={String(m.id)}>
                                {m.name} ({m.status})
                              </option>
                            ))}
                          </select>
                        ) : field.type === 'number' ? (
                          <input
                            type="number"
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, Number(e.target.value))}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                          />
                        ) : (
                          <input
                            type="text"
                            value={String(val)}
                            onChange={(e) => updateSelectedConfig(field.key, e.target.value)}
                            placeholder={field.placeholder}
                            className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-500"
                          />
                        )}
                        {field.help && <p className="text-[11px] text-slate-500 dark:text-slate-400">{field.help}</p>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <Settings2 className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                  <p>Select a node on the canvas to configure its parameters and expressions.</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    Syntax: {'{{trigger.field}}'} · {'{{nodeId.out}}'} · {'{{vars.KEY}}'}
                  </p>
                </div>
              )
            )}

            {rightTab === 'output' && (
              lastExecution ? (
                <div className="space-y-4">
                  <div className="pb-3 border-b border-slate-100 dark:border-slate-800 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        Run #{lastExecution.id}
                      </span>
                      <span className={`font-medium capitalize ${
                        lastExecution.status === 'succeeded'
                          ? 'text-emerald-600'
                          : lastExecution.status === 'failed'
                            ? 'text-red-600'
                            : 'text-amber-600'
                      }`}>
                        {lastExecution.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums">
                      Duration: {lastExecution.durationMs}ms
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenExecution(lastExecution.id)}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Open full execution inspector
                    </button>
                  </div>

                  {lastExecution.errorMessage && (
                    <div className="p-2.5 rounded-md border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
                      {lastExecution.errorMessage}
                    </div>
                  )}

                  {selectedNodeId && lastExecution.nodeResultsJson?.[selectedNodeId] ? (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Output for {lastExecution.nodeResultsJson[selectedNodeId].label}
                      </p>
                      <pre className="p-2.5 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-[360px]">
                        {JSON.stringify(lastExecution.nodeResultsJson[selectedNodeId].output, null, 2)}
                      </pre>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Final Workflow Output</p>
                      <pre className="p-2.5 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-[360px]">
                        {JSON.stringify(lastExecution.outputJson ?? lastExecution.nodeResultsJson, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-12 text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <Terminal className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
                  <p>Run the workflow to inspect node-by-node outputs and logs here.</p>
                </div>
              )
            )}

            {rightTab === 'versions' && (
              <div className="space-y-2.5">
                {versions.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-8">No saved snapshots yet.</p>
                ) : (
                  versions.map((v) => (
                    <div key={v.id} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900 dark:text-white tabular-nums">Version {v.version}</span>
                        <button
                          type="button"
                          onClick={() => restoreVersion(v)}
                          className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          Restore
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{v.note}</p>
                      <p className="text-[10px] text-slate-400 tabular-nums">
                        {new Date(v.createdAt).toLocaleString()} · {(v.nodesJson ?? []).length} nodes
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function WorkflowEditor(props: WorkflowEditorProps) {
  return (
    <ReactFlowProvider>
      <EditorInner {...props} />
    </ReactFlowProvider>
  );
}
