import { useMemo, useState } from 'react';
import { BarChart3, ChevronDown, ChevronUp, TrendingUp } from 'lucide-react';
import type { OrderRecord, OrderStatus } from '../types';
import { formatWholeCurrency } from '../utils/formatters';

interface AdminAnalyticsStripProps {
  orders: OrderRecord[];
  activeStatusFilter: 'all' | OrderStatus;
  onSelectStatusFilter: (status: 'all' | OrderStatus) => void;
}

interface MonthBucket {
  key: string;
  label: string;
  revenue: number;
  count: number;
}

export function AdminAnalyticsStrip({
  orders,
  activeStatusFilter,
  onSelectStatusFilter,
}: AdminAnalyticsStripProps) {
  const [expanded, setExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );
  const [selectedBucketKey, setSelectedBucketKey] = useState<string | null>(null);

  const analytics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled');
    const now = new Date();
    const buckets: MonthBucket[] = [];
    for (let offset = 5; offset >= 0; offset -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      buckets.push({ key, label, revenue: 0, count: 0 });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    const stageCounts: Record<'submitted' | 'in_production' | 'quality_check' | 'dispatched' | 'delivered', number> = {
      submitted: 0,
      in_production: 0,
      quality_check: 0,
      dispatched: 0,
      delivered: 0,
    };

    const dealerVolume = new Map<string, { name: string; code: string; total: number; count: number }>();

    let totalUnits = 0;
    let totalSqFt = 0;
    for (const o of validOrders) {
      const val = o.grandTotal ?? o.wholesaleTotal ?? 0;
      totalUnits += o.totalUnits || 0;
      totalSqFt += o.totalSqFt || 0;
      if (o.status in stageCounts) {
        stageCounts[o.status as keyof typeof stageCounts] += 1;
      }
      const created = new Date(o.createdAt);
      if (!Number.isNaN(created.getTime())) {
        const key = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
        const bucket = bucketMap.get(key);
        if (bucket) {
          bucket.revenue += val;
          bucket.count += 1;
        }
      }
      const dKey = o.dealerId || o.dealerCompany;
      const existing = dealerVolume.get(dKey) || {
        name: o.dealerCompany || 'Dealer',
        code: o.dealerCode || '',
        total: 0,
        count: 0,
      };
      existing.total += val;
      existing.count += 1;
      dealerVolume.set(dKey, existing);
    }

    const maxRevenue = Math.max(1, ...buckets.map((b) => b.revenue));
    const totalActiveCount = Math.max(1, validOrders.length);
    const topDealers = Array.from(dealerVolume.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 3);
    const thisMonthRevenue = buckets[buckets.length - 1]?.revenue ?? 0;
    const prevMonthRevenue = buckets[buckets.length - 2]?.revenue ?? 0;
    const avgOrderValue = validOrders.length > 0
      ? validOrders.reduce((s, o) => s + (o.grandTotal ?? o.wholesaleTotal ?? 0), 0) / validOrders.length
      : 0;

    return {
      buckets,
      maxRevenue,
      stageCounts,
      totalActiveCount,
      validCount: validOrders.length,
      totalUnits,
      totalSqFt,
      topDealers,
      thisMonthRevenue,
      prevMonthRevenue,
      avgOrderValue,
    };
  }, [orders]);

  const activeBucket =
    analytics.buckets.find((b) => b.key === selectedBucketKey) ||
    analytics.buckets[analytics.buckets.length - 1];

  const stageRows: Array<{
    status: OrderStatus;
    label: string;
    count: number;
    barClass: string;
    textClass: string;
  }> = [
    {
      status: 'submitted',
      label: 'Submitted',
      count: analytics.stageCounts.submitted,
      barClass: 'bg-blue-600 dark:bg-blue-500',
      textClass: 'text-blue-700 dark:text-blue-400',
    },
    {
      status: 'in_production',
      label: 'Production',
      count: analytics.stageCounts.in_production,
      barClass: 'bg-amber-500 dark:bg-amber-400',
      textClass: 'text-amber-700 dark:text-amber-400',
    },
    {
      status: 'quality_check',
      label: 'QC Stage',
      count: analytics.stageCounts.quality_check,
      barClass: 'bg-teal-600 dark:bg-teal-400',
      textClass: 'text-teal-700 dark:text-teal-400',
    },
    {
      status: 'dispatched',
      label: 'Dispatched',
      count: analytics.stageCounts.dispatched,
      barClass: 'bg-emerald-600 dark:bg-emerald-400',
      textClass: 'text-emerald-700 dark:text-emerald-400',
    },
    {
      status: 'delivered',
      label: 'Delivered',
      count: analytics.stageCounts.delivered,
      barClass: 'bg-slate-600 dark:bg-slate-400',
      textClass: 'text-slate-700 dark:text-slate-300',
    },
  ];

  return (
    <div className="bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden transition-colors">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 shrink-0">
            <BarChart3 className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block truncate">
              Sales &amp; Production Overview
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums block truncate">
              This Month: {formatWholeCurrency(analytics.thisMonthRevenue)} · Avg Order: {formatWholeCurrency(analytics.avgOrderValue)} · {analytics.totalUnits} pcs
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 shrink-0">
          <span className="hidden sm:inline">{expanded ? 'Hide Analytics' : 'Show Analytics'}</span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {expanded && (
        <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-3.5 ssg-page-enter">
          {/* 6-Month Revenue Column Chart (Talmo / Starloom style) */}
          <div className="lg:col-span-5 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 flex flex-col justify-between">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
                  6-Month Order Value ({activeBucket?.label})
                </span>
                <span className="text-base sm:text-lg font-mono font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatWholeCurrency(activeBucket?.revenue || 0)}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{activeBucket?.count || 0} orders</span>
              </span>
            </div>

            <div className="grid grid-cols-6 gap-2 items-end h-24 pt-2">
              {analytics.buckets.map((bucket) => {
                const pct = Math.max(8, Math.round((bucket.revenue / analytics.maxRevenue) * 100));
                const isSelected = activeBucket?.key === bucket.key;
                return (
                  <button
                    key={bucket.key}
                    type="button"
                    onClick={() => setSelectedBucketKey(bucket.key)}
                    className="flex flex-col items-center gap-1 h-full justify-end group cursor-pointer focus:outline-none"
                    title={`${bucket.label}: ${formatWholeCurrency(bucket.revenue)} (${bucket.count} orders)`}
                  >
                    <div className="w-full flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-md transition-all duration-200 ${
                          isSelected
                            ? 'bg-slate-900 dark:bg-blue-500'
                            : 'bg-slate-300 group-hover:bg-slate-500 dark:bg-slate-700 dark:group-hover:bg-slate-500'
                        }`}
                        style={{ height: `${bucket.revenue === 0 ? 8 : pct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        isSelected
                          ? 'font-bold text-slate-900 dark:text-white'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {bucket.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pipeline Distribution (Interactive Click-to-Filter) */}
          <div className="lg:col-span-4 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Pipeline Stages (Tap to Filter)
              </span>
              {activeStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => onSelectStatusFilter('all')}
                  className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Show All
                </button>
              )}
            </div>

            <div className="h-2.5 w-full rounded-full overflow-hidden bg-slate-200 dark:bg-slate-800 flex">
              {stageRows.map((row) => {
                if (row.count === 0) return null;
                const widthPct = (row.count / analytics.totalActiveCount) * 100;
                return (
                  <div
                    key={row.status}
                    className={`${row.barClass} h-full transition-all duration-300`}
                    style={{ width: `${widthPct}%` }}
                  />
                );
              })}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-1.5">
              {stageRows.map((row) => {
                const isSelected = activeStatusFilter === row.status;
                return (
                  <button
                    key={row.status}
                    type="button"
                    onClick={() =>
                      onSelectStatusFilter(isSelected ? 'all' : row.status)
                    }
                    className={`flex items-center justify-between px-2 py-1 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-slate-800 border-blue-500 dark:border-blue-400 shadow-xs'
                        : 'bg-white/70 dark:bg-slate-900/70 border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <span className={`text-[11px] font-semibold truncate ${row.textClass}`}>
                      {row.label}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums ml-1.5">
                      {row.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Top Dealers Volume Summary */}
          <div className="lg:col-span-3 bg-slate-50/80 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 flex flex-col justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Top Partners in Pipeline
            </span>
            {analytics.topDealers.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 py-4 text-center">
                No active orders yet
              </p>
            ) : (
              <div className="space-y-2">
                {analytics.topDealers.map((d, idx) => (
                  <div
                    key={`${d.code}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {d.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {d.code || 'Partner'} · {d.count} ord
                      </div>
                    </div>
                    <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatWholeCurrency(d.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
