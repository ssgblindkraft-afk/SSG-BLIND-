import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import {
  ArrowRight,
  Images,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import type { DealerAccount, OrderRecord } from '../types';
import type { AdminSection } from './AdminPanel';

interface CommandItem {
  id: string;
  group: 'Jump' | 'Orders' | 'Dealers';
  title: string;
  subtitle: string;
  meta?: string;
  icon: ComponentType<{ className?: string }>;
  onSelect: () => void;
}

interface AdminCommandPaletteProps {
  open: boolean;
  onClose: () => void;
  orders: OrderRecord[];
  dealers: DealerAccount[];
  sectionLabels: Record<AdminSection, string>;
  onNavigateSection: (section: AdminSection) => void;
  onOpenOrder: (order: OrderRecord) => void;
  onSwitchToDealer: () => void;
  onRefreshAll: () => void;
}

function formatInr(amount: number | undefined): string {
  const n = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(n).toLocaleString('en-IN')}`;
}

export function AdminCommandPalette({
  open,
  onClose,
  orders,
  dealers,
  sectionLabels,
  onNavigateSection,
  onOpenOrder,
  onSwitchToDealer,
  onRefreshAll,
}: AdminCommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const allItems = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();

    const navItems: CommandItem[] = [
      {
        id: 'nav-orders',
        group: 'Jump',
        title: sectionLabels.orders,
        subtitle: `${orders.length} total orders`,
        icon: ShoppingBag,
        onSelect: () => onNavigateSection('orders'),
      },
      {
        id: 'nav-accounts',
        group: 'Jump',
        title: sectionLabels.accounts,
        subtitle: `${dealers.length} dealers registered`,
        icon: Users,
        onSelect: () => onNavigateSection('accounts'),
      },
      {
        id: 'nav-dispatches',
        group: 'Jump',
        title: sectionLabels.dispatches,
        subtitle: 'Track shipments & LR numbers',
        icon: Truck,
        onSelect: () => onNavigateSection('dispatches'),
      },
      {
        id: 'nav-products',
        group: 'Jump',
        title: sectionLabels.products,
        subtitle: 'Custom products & blind builder',
        icon: Package,
        onSelect: () => onNavigateSection('products'),
      },
      {
        id: 'nav-catalogue',
        group: 'Jump',
        title: sectionLabels.catalogue,
        subtitle: 'Manage fabric & shade images',
        icon: Images,
        onSelect: () => onNavigateSection('catalogue'),
      },
      {
        id: 'nav-mobiles',
        group: 'Jump',
        title: sectionLabels.mobiles,
        subtitle: 'Sales leads, approvals & access',
        icon: ShieldCheck,
        onSelect: () => onNavigateSection('mobiles'),
      },
      {
        id: 'action-dealer-view',
        group: 'Jump',
        title: 'Open Dealer Portal',
        subtitle: 'Preview customer ordering screen',
        icon: Store,
        onSelect: onSwitchToDealer,
      },
      {
        id: 'action-sync',
        group: 'Jump',
        title: 'Sync Latest Data',
        subtitle: 'Refresh orders, dealers & settings',
        icon: RefreshCw,
        onSelect: onRefreshAll,
      },
    ];

    const matchedNav = q
      ? navItems.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.subtitle.toLowerCase().includes(q) ||
            (q.includes('lead') && item.id === 'nav-mobiles')
        )
      : navItems;

    const sortedOrders = [...orders].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const matchedOrders: CommandItem[] = sortedOrders
      .filter((ord) => {
        if (!q) return true;
        return [
          ord.orderNumber,
          ord.poNumber,
          ord.dealerCompany,
          ord.dealerCode,
          ord.dealerEmail,
          ord.projectRef,
          ord.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, q ? 8 : 5)
      .map((ord) => ({
        id: `ord-${ord.id}`,
        group: 'Orders',
        title: `${ord.orderNumber} · ${ord.dealerCompany}`,
        subtitle: [
          ord.poNumber ? `PO ${ord.poNumber}` : null,
          ord.status.replace(/_/g, ' '),
          `${ord.totalUnits} units`,
        ]
          .filter(Boolean)
          .join(' · '),
        meta: formatInr(ord.grandTotal ?? ord.wholesaleTotal),
        icon: ShoppingBag,
        onSelect: () => onOpenOrder(ord),
      }));

    const matchedDealers: CommandItem[] = dealers
      .filter((d) => {
        if (!q) return true;
        return [
          d.companyName,
          d.contactName,
          d.dealerCode,
          d.phone,
          d.email,
          d.shippingAddress,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .slice(0, q ? 6 : 4)
      .map((d) => ({
        id: `dlr-${d.uid}`,
        group: 'Dealers',
        title: d.companyName,
        subtitle: [d.dealerCode, d.contactName, d.phone ? `+91 ${d.phone}` : d.email]
          .filter(Boolean)
          .join(' · '),
        meta: d.accountStatus,
        icon: Users,
        onSelect: () => onNavigateSection('accounts'),
      }));

    return [...matchedNav, ...matchedOrders, ...matchedDealers];
  }, [query, orders, dealers, sectionLabels, onNavigateSection, onOpenOrder, onSwitchToDealer, onRefreshAll]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (allItems.length > 0 ? (prev + 1) % allItems.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          allItems.length > 0 ? (prev - 1 + allItems.length) % allItems.length : 0
        );
      } else if (e.key === 'Enter' && allItems[activeIndex]) {
        e.preventDefault();
        allItems[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, allItems, activeIndex, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  const grouped = (['Jump', 'Orders', 'Dealers'] as const)
    .map((group) => ({
      group,
      items: allItems
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => item.group === group),
    }))
    .filter((entry) => entry.items.length > 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick search and jump"
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[10vh] sm:pt-[14vh] px-3 sm:px-4 bg-[#0F172A]/60 backdrop-blur-sm no-print"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-[#CBD5E1] rounded-2xl shadow-[0_24px_64px_rgba(15,23,42,0.35)] overflow-hidden ssg-card-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#E2E6ED]">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search order #, dealer name, phone, or jump to a section..."
            className="flex-1 bg-transparent text-sm font-medium text-[#0F172A] placeholder:text-[#64748B] focus:outline-none min-w-0"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick search"
            className="p-1.5 rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={listRef} className="max-h-[60vh] overflow-y-auto py-2">
          {grouped.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#64748B]">
              No matching orders, dealers, or sections for{' '}
              <span className="font-semibold text-[#0F172A]">“{query}”</span>.
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group} className="mb-2 last:mb-0">
                <div className="px-4 py-1.5 text-[11px] font-semibold text-[#64748B] tracking-wide">
                  {group}
                </div>
                {items.map(({ item, idx }) => {
                  const Icon = item.icon;
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-cmd-index={idx}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                        isActive ? 'bg-[#EFF6FF] text-[#0F172A]' : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isActive
                            ? 'bg-[#2563EB] text-white'
                            : 'bg-[#F1F5F9] text-[#475569]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold truncate">{item.title}</span>
                        <span className="block text-xs text-[#64748B] truncate">{item.subtitle}</span>
                      </span>
                      {item.meta && (
                        <span className="text-xs font-mono font-semibold text-[#334155] tabular-nums whitespace-nowrap shrink-0">
                          {item.meta}
                        </span>
                      )}
                      {isActive && <ArrowRight className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="hidden sm:flex items-center justify-between px-4 py-2.5 bg-[#F8FAFC] border-t border-[#E2E6ED] text-[11px] text-[#64748B]">
          <span>Use ↑↓ to navigate · Enter to open · Esc to close</span>
          <span className="font-mono font-semibold text-[#475569]">Ctrl + K</span>
        </div>
      </div>
    </div>
  );
}
