import { Eye, PackageCheck, Truck } from 'lucide-react';
import type { OrderRecord, OrderStatus } from '../types';
import { formatWholeCurrency } from '../utils/formatters';

interface CustomerOrderProgressCardProps {
  order: OrderRecord;
  onInspect: (order: OrderRecord) => void;
}

const PROGRESS_STEPS: Array<{ key: OrderStatus; label: string; pct: number }> = [
  { key: 'submitted', label: 'Submitted', pct: 22 },
  { key: 'in_production', label: 'In Assembly', pct: 55 },
  { key: 'quality_check', label: 'Quality Check', pct: 78 },
  { key: 'dispatched', label: 'Dispatched', pct: 92 },
  { key: 'delivered', label: 'Delivered', pct: 100 },
];

export function getOrderProgressMeta(status: OrderStatus): {
  pct: number;
  stageLabel: string;
  stepIndex: number;
} {
  const idx = PROGRESS_STEPS.findIndex((s) => s.key === status);
  if (idx >= 0) {
    return {
      pct: PROGRESS_STEPS[idx].pct,
      stageLabel: PROGRESS_STEPS[idx].label,
      stepIndex: idx,
    };
  }
  return { pct: 0, stageLabel: 'Cancelled', stepIndex: -1 };
}

function formatDispatchEta(order: OrderRecord): string {
  if (order.trackingNumber) {
    return `${order.dispatchCarrier || 'Courier'} · LR ${order.trackingNumber}`;
  }
  if (order.estimatedDispatchDate) {
    const target = new Date(order.estimatedDispatchDate);
    if (!Number.isNaN(target.getTime())) {
      const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
      if (diffDays > 0) return `Est. Dispatch in ${diffDays} day${diffDays === 1 ? '' : 's'} (${order.estimatedDispatchDate})`;
      if (diffDays === 0) return `Dispatch scheduled today (${order.estimatedDispatchDate})`;
    }
    return `Est. Dispatch: ${order.estimatedDispatchDate}`;
  }
  return 'Awaiting factory dispatch schedule';
}

export function CustomerOrderProgressCard({ order, onInspect }: CustomerOrderProgressCardProps) {
  const { pct, stageLabel, stepIndex } = getOrderProgressMeta(order.status);
  const etaText = formatDispatchEta(order);

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm p-3.5 sm:p-4 space-y-3 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>Active Order Progress</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">{order.orderNumber}</span>
          </div>
          <div className="flex items-baseline gap-2.5 mt-0.5">
            <span className="text-2xl sm:text-3xl font-mono font-bold text-slate-900 dark:text-white tabular-nums tracking-tight">
              {pct}%
            </span>
            <span className="text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-400">
              {stageLabel}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onInspect(order)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-lg cursor-pointer whitespace-nowrap shrink-0 active:scale-[0.98] transition-all"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Track / PI</span>
        </button>
      </div>

      {/* Smooth Progress Bar + Milestone Labels */}
      <div className="space-y-1.5">
        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              order.status === 'dispatched' || order.status === 'delivered'
                ? 'bg-emerald-600 dark:bg-emerald-500'
                : 'bg-blue-600 dark:bg-blue-500'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>

        <div className="grid grid-cols-5 gap-1 text-[9.5px] sm:text-[10.5px] font-medium">
          {PROGRESS_STEPS.map((st, idx) => {
            const reached = idx <= stepIndex;
            return (
              <div
                key={st.key}
                className={`truncate ${
                  idx === 0
                    ? 'text-left'
                    : idx === PROGRESS_STEPS.length - 1
                      ? 'text-right'
                      : 'text-center'
                } ${
                  reached
                    ? 'text-slate-900 dark:text-slate-100 font-semibold'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {st.label}
              </div>
            );
          })}
        </div>
      </div>

      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          {order.status === 'dispatched' ? (
            <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <PackageCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          )}
          <span className="truncate font-medium">{etaText}</span>
        </span>
        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums shrink-0">
          {order.totalUnits} pcs · {formatWholeCurrency(order.grandTotal ?? order.wholesaleTotal)}
        </span>
      </div>
    </div>
  );
}
