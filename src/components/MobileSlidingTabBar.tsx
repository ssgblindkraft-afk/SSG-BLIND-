import { useEffect, useRef, useState, type ComponentType } from 'react';
import {
  ClipboardList,
  Images,
  LayoutGrid,
  Package,
  ShieldCheck,
  ShoppingBag,
  Truck,
  UserCircle,
  Users,
  Zap,
} from 'lucide-react';

type MobileDealerTabId = 'quick-order' | 'catalog' | 'configurator' | 'orders' | 'account';
type MobileAdminTabId = 'orders' | 'accounts' | 'dispatches' | 'products' | 'catalogue' | 'mobiles';

const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'hidden',
  'image',
]);

function isEditableTextElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  if (target.tagName === 'INPUT') {
    const type = (target.getAttribute('type') || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return false;
}

export interface MobileTabItem<T extends string> {
  id: T;
  label: string;
  shortLabel: string;
  icon: ComponentType<{ className?: string }>;
  badge?: number;
}

interface MobileSlidingTabBarProps<T extends string> {
  items: MobileTabItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  ariaLabel: string;
  accent?: 'blue' | 'slate';
}

export function MobileSlidingTabBar<T extends string>({
  items,
  activeId,
  onSelect,
  ariaLabel,
  accent = 'blue',
}: MobileSlidingTabBarProps<T>) {
  const [typingFocused, setTypingFocused] = useState(false);
  const [viewportKeyboardOpen, setViewportKeyboardOpen] = useState(false);
  const blurTimerRef = useRef<number | null>(null);
  const maxHeightRef = useRef<number>(
    typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 0
  );

  useEffect(() => {
    const handleFocusIn = (e: FocusEvent) => {
      if (isEditableTextElement(e.target)) {
        if (blurTimerRef.current !== null) {
          window.clearTimeout(blurTimerRef.current);
          blurTimerRef.current = null;
        }
        setTypingFocused(true);
      }
    };

    const handleFocusOut = () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      blurTimerRef.current = window.setTimeout(() => {
        blurTimerRef.current = null;
        if (!isEditableTextElement(document.activeElement)) {
          setTypingFocused(false);
        }
      }, 140);
    };

    const handleViewportResize = () => {
      const vv = window.visualViewport;
      const currentH = vv ? vv.height : window.innerHeight;
      if (currentH > maxHeightRef.current) {
        maxHeightRef.current = currentH;
      }
      const heightDrop = maxHeightRef.current - currentH;
      if (heightDrop > 150) {
        setViewportKeyboardOpen(true);
      } else if (heightDrop < 80) {
        setViewportKeyboardOpen(false);
        maxHeightRef.current = Math.max(maxHeightRef.current, currentH);
      }
    };

    document.addEventListener('focusin', handleFocusIn, true);
    document.addEventListener('focusout', handleFocusOut, true);
    window.visualViewport?.addEventListener('resize', handleViewportResize);
    window.addEventListener('resize', handleViewportResize);

    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
      document.removeEventListener('focusin', handleFocusIn, true);
      document.removeEventListener('focusout', handleFocusOut, true);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  if (typingFocused || viewportKeyboardOpen) {
    return null;
  }

  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeId)
  );
  const count = items.length;
  const pillGlassClass =
    accent === 'blue' ? 'ssg-liquid-glass-pill-blue' : 'ssg-liquid-glass-pill';

  return (
    <nav
      aria-label={ariaLabel}
      className="lg:hidden fixed inset-x-0 bottom-0 z-30 px-2.5 sm:px-4 pb-[calc(0.6rem+env(safe-area-inset-bottom,0px))] pt-1 pointer-events-none no-print"
    >
      <div className="pointer-events-auto relative mx-auto max-w-lg rounded-full ssg-liquid-glass-bar p-1.5 overflow-hidden">
        {/* Subtle top rim light across full capsule */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
        />

        {/* Compositor-only sliding Liquid Glass lens pill */}
        <div
          aria-hidden="true"
          className="absolute inset-y-1.5 left-1.5 ssg-tab-pill pointer-events-none"
          style={{
            width: `calc((100% - 0.75rem) / ${count})`,
            transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
          }}
        >
          <div className={`relative w-full h-full rounded-full overflow-hidden ${pillGlassClass}`}>
            {/* Curved specular glass highlight along top edge */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-3 right-3 h-[2px] rounded-full bg-gradient-to-r from-transparent via-white/90 to-transparent"
            />
            {/* Soft lower caustic sheen */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-4 right-4 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
            />
          </div>
        </div>

        <div
          className="relative z-10 grid items-stretch"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
        >
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                onClick={() => onSelect(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[52px] px-1 py-1.5 rounded-full cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
                  isActive
                    ? 'text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]'
                    : 'text-slate-200/75 hover:text-white active:scale-[0.95]'
                }`}
              >
                <span className="relative inline-flex items-center justify-center">
                  <Icon
                    className={`w-[19px] h-[19px] transition-transform duration-200 ${
                      isActive ? 'scale-[1.08] stroke-[2.3]' : 'stroke-[1.85]'
                    }`}
                  />
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 inline-flex items-center justify-center rounded-full bg-amber-400 text-[#0F172A] text-[9px] font-mono font-bold tabular-nums leading-none shadow-sm">
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[10px] leading-tight tracking-tight truncate max-w-full transition-all duration-150 ${
                    isActive ? 'font-bold text-white' : 'font-medium text-slate-200/80'
                  }`}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

export function buildDealerMobileTabs(
  labels: Record<MobileDealerTabId, string>
): MobileTabItem<MobileDealerTabId>[] {
  return [
    { id: 'quick-order', label: labels['quick-order'], shortLabel: 'Quick', icon: Zap },
    { id: 'catalog', label: labels.catalog, shortLabel: 'Catalog', icon: LayoutGrid },
    { id: 'orders', label: labels.orders, shortLabel: 'Orders', icon: ClipboardList },
    { id: 'account', label: labels.account, shortLabel: 'Account', icon: UserCircle },
  ];
}

export function buildAdminMobileTabs(
  labels: Record<MobileAdminTabId, string>,
  pendingCount: number
): MobileTabItem<MobileAdminTabId>[] {
  return [
    { id: 'orders', label: labels.orders, shortLabel: 'Orders', icon: ShoppingBag },
    {
      id: 'accounts',
      label: labels.accounts,
      shortLabel: 'Dealers',
      icon: Users,
      badge: pendingCount,
    },
    { id: 'dispatches', label: labels.dispatches, shortLabel: 'Dispatch', icon: Truck },
    { id: 'products', label: labels.products, shortLabel: 'Products', icon: Package },
    { id: 'catalogue', label: labels.catalogue, shortLabel: 'Photos', icon: Images },
    {
      id: 'mobiles',
      label: labels.mobiles,
      shortLabel: 'Leads',
      icon: ShieldCheck,
      badge: pendingCount,
    },
  ];
}
