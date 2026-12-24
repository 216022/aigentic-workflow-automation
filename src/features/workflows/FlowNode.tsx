import { Handle, Position, type NodeProps } from '@xyflow/react';
import { CheckCircle2, XCircle, Clock, Ban, Loader2 } from 'lucide-react';
import { NODE_CATEGORY_META, NODE_MAP } from '../../shared/nodeCatalog';
import { NodeIcon } from '../../components/IconMap';
import type { FlowNodeData } from '../../types/app';

export function FlowNode({ data, selected }: NodeProps) {
  const nodeData = data as unknown as FlowNodeData;
  const def = NODE_MAP.get(nodeData.nodeType);
  const category = def?.category ?? 'logic';
  const meta = NODE_CATEGORY_META[category];
  const outputs = def?.outputs ?? [{ id: 'out', label: 'Out' }];

  const statusMeta = {
    succeeded: { icon: CheckCircle2, text: 'Succeeded', cls: 'text-emerald-600 dark:text-emerald-400' },
    failed: { icon: XCircle, text: 'Failed', cls: 'text-red-600 dark:text-red-400' },
    waiting_approval: { icon: Clock, text: 'Awaiting approval', cls: 'text-amber-600 dark:text-amber-400' },
    skipped: { icon: Ban, text: 'Skipped', cls: 'text-slate-400 dark:text-slate-500' },
    running: { icon: Loader2, text: 'Running', cls: 'text-blue-600 dark:text-blue-400' },
  };
  const st = nodeData.executionStatus ? statusMeta[nodeData.executionStatus] : null;
  const StatusIcon = st?.icon;

  return (
    <div
      className={`w-[232px] rounded-lg border bg-white dark:bg-[#0F172A] transition-shadow select-none ${
        selected
          ? 'border-blue-600 dark:border-blue-500 shadow-md ring-2 ring-blue-500/20'
          : 'border-slate-200 dark:border-slate-700/80 shadow-sm hover:border-slate-300 dark:hover:border-slate-600'
      } ${nodeData.disabled ? 'opacity-55 border-dashed' : ''}`}
    >
      {def?.hasInput !== false && (
        <Handle
          type="target"
          position={Position.Left}
          style={{ background: '#64748b' }}
        />
      )}

      <div className="p-3 space-y-2">
        <div className="flex items-start gap-2.5">
          <div
            className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${meta.color}18`, color: meta.color }}
          >
            <NodeIcon name={def?.icon ?? 'Workflow'} className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
              {nodeData.label || def?.label || nodeData.nodeType}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {meta.label} · {def?.label ?? nodeData.nodeType}
            </div>
          </div>
        </div>

        {(nodeData.disabled || st) && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px]">
            {nodeData.disabled ? (
              <span className="text-slate-500 dark:text-slate-400">Disabled</span>
            ) : st && StatusIcon ? (
              <span className={`inline-flex items-center gap-1 font-medium ${st.cls}`}>
                <StatusIcon className={`w-3.5 h-3.5 ${nodeData.executionStatus === 'running' ? 'animate-spin' : ''}`} />
                {st.text}
              </span>
            ) : null}
          </div>
        )}
      </div>

      {outputs.map((out, idx) => {
        const topPct = outputs.length === 1 ? 50 : 28 + (idx * 44) / (outputs.length - 1);
        return (
          <div key={out.id}>
            <Handle
              id={out.id}
              type="source"
              position={Position.Right}
              style={{ top: `${topPct}%`, background: meta.color }}
            />
            {outputs.length > 1 && (
              <span
                className="absolute right-3 text-[10px] font-medium text-slate-500 dark:text-slate-400 pointer-events-none"
                style={{ top: `calc(${topPct}% - 7px)` }}
              >
                {out.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
