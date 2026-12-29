import type { CSSProperties } from 'react';

interface SkeletonSweepRowsProps {
  variant?: 'orders' | 'table' | 'cards';
  rows?: number;
}

/**
 * Shimmering skeleton placeholders inspired by Skeleton Sweep loading state.
 * Matches real table/card geometry to prevent layout shift while data loads.
 */
export function SkeletonSweepRows({ variant = 'orders', rows = 4 }: SkeletonSweepRowsProps) {
  const indices = Array.from({ length: rows }, (_, i) => i);

  if (variant === 'cards') {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading orders">
        {indices.map((i) => (
          <div
            key={i}
            className="bg-white border border-[#E2E6ED] rounded-xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] space-y-3"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2 flex-1 min-w-0">
                <div className="h-4 w-40 rounded-md ssg-skeleton-sweep" />
                <div className="h-3 w-56 max-w-full rounded-md ssg-skeleton-sweep" />
              </div>
              <div className="h-6 w-20 rounded-md ssg-skeleton-sweep shrink-0" />
            </div>
            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-[#F1F5F9]">
              <div className="h-3.5 rounded-md ssg-skeleton-sweep" />
              <div className="h-3.5 rounded-md ssg-skeleton-sweep" />
              <div className="h-3.5 rounded-md ssg-skeleton-sweep" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="bg-white border border-[#E2E6ED] rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      aria-busy="true"
      aria-label="Loading records"
    >
      <div className="hidden md:grid grid-cols-[1.1fr_1.4fr_1fr_0.9fr_0.7fr] gap-4 px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E6ED]">
        <div className="h-3 w-20 rounded ssg-skeleton-sweep" />
        <div className="h-3 w-28 rounded ssg-skeleton-sweep" />
        <div className="h-3 w-20 rounded ssg-skeleton-sweep" />
        <div className="h-3 w-16 rounded ssg-skeleton-sweep" />
        <div className="h-3 w-14 rounded ssg-skeleton-sweep ml-auto" />
      </div>
      <div className="divide-y divide-[#F1F5F9]">
        {indices.map((i) => (
          <div
            key={i}
            className="grid grid-cols-2 md:grid-cols-[1.1fr_1.4fr_1fr_0.9fr_0.7fr] gap-3 md:gap-4 items-center px-4 py-3.5"
          >
            <div className="space-y-1.5">
              <div className="h-3.5 w-28 rounded ssg-skeleton-sweep" />
              <div className="h-2.5 w-20 rounded ssg-skeleton-sweep" />
            </div>
            <div className="space-y-1.5">
              <div className="h-3.5 w-36 max-w-full rounded ssg-skeleton-sweep" />
              <div className="h-2.5 w-24 rounded ssg-skeleton-sweep" />
            </div>
            <div className="hidden md:block h-3.5 w-24 rounded ssg-skeleton-sweep" />
            <div className="hidden md:block h-6 w-20 rounded-md ssg-skeleton-sweep" />
            <div className="hidden md:block h-3.5 w-16 rounded ssg-skeleton-sweep ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}

interface CometSpinnerProps {
  size?: number;
  className?: string;
}

/**
 * Sleek rotating comet ring spinner for in-flight actions.
 */
export function CometSpinner({ size = 16, className = '' }: CometSpinnerProps) {
  const style: CSSProperties = { width: size, height: size };
  return (
    <span
      aria-hidden="true"
      style={style}
      className={`inline-block rounded-full ssg-comet-ring shrink-0 ${className}`}
    />
  );
}

interface CheckMorphProps {
  size?: number;
  className?: string;
}

/**
 * Animated check stroke morph confirming a completed action.
 */
export function CheckMorph({ size = 18, className = '' }: CheckMorphProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ssg-check-pop ${className}`}
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeOpacity="0.35"
      />
      <path
        d="M7.5 12.5L10.5 15.5L16.5 9"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="ssg-check-stroke"
      />
    </svg>
  );
}

interface TiltedOrbitLoaderProps {
  size?: number;
  tone?: 'light' | 'dark';
  label?: string;
  className?: string;
}

/**
 * 07 — Tilted Orbit loader (highlighted in Screenshot 3).
 * Uses dual tilted orbital ellipses with orbiting luminous nodes and pulsing core.
 */
export function TiltedOrbitLoader({
  size = 64,
  tone = 'light',
  label,
  className = '',
}: TiltedOrbitLoaderProps) {
  const ringStroke = tone === 'light' ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.18)';
  const accentColor = tone === 'light' ? '#F59E0B' : '#2563EB';
  const nodeColor = tone === 'light' ? '#FFFFFF' : '#0F172A';
  const textColor = tone === 'light' ? 'text-slate-300' : 'text-[#475569]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center justify-center gap-2 ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 80 80"
        fill="none"
        aria-hidden="true"
        className="overflow-visible"
      >
        <g transform="rotate(-28 40 40)">
          <path
            id="ssg-orbit-path-a"
            d="M 10 40 A 30 12 0 1 1 70 40 A 30 12 0 1 1 10 40"
            stroke={ringStroke}
            strokeWidth="1.6"
          />
          <circle r="4.8" fill={nodeColor}>
            <animateMotion dur="2.3s" repeatCount="indefinite" path="M 10 40 A 30 12 0 1 1 70 40 A 30 12 0 1 1 10 40" />
          </circle>
        </g>

        <g transform="rotate(28 40 40)">
          <path
            d="M 68 40 A 28 11 0 1 0 12 40 A 28 11 0 1 0 68 40"
            stroke={ringStroke}
            strokeWidth="1.4"
          />
          <circle r="3.8" fill={accentColor}>
            <animateMotion dur="3.1s" repeatCount="indefinite" path="M 68 40 A 28 11 0 1 0 12 40 A 28 11 0 1 0 68 40" />
          </circle>
        </g>

        <circle
          cx="40"
          cy="40"
          r="7.2"
          fill={nodeColor}
          className="ssg-orbit-core"
          style={{
            filter:
              tone === 'light'
                ? 'drop-shadow(0 0 12px rgba(245,158,11,0.55))'
                : 'drop-shadow(0 0 10px rgba(37,99,235,0.35))',
          }}
        />
      </svg>
      {label && <span className={`text-xs font-medium tracking-wide ${textColor}`}>{label}</span>}
    </div>
  );
}

interface ElasticDotsProps {
  tone?: 'blue' | 'slate' | 'emerald' | 'light';
  label?: string;
  className?: string;
}

/**
 * 02 — Elastic Dots loader from Screenshot 3.
 */
export function ElasticDots({ tone = 'blue', label, className = '' }: ElasticDotsProps) {
  const dotClass =
    tone === 'emerald'
      ? 'bg-[#16A34A]'
      : tone === 'slate'
        ? 'bg-[#475569]'
        : tone === 'light'
          ? 'bg-white'
          : 'bg-[#2563EB]';
  const textClass = tone === 'light' ? 'text-slate-200' : 'text-[#475569]';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex items-center justify-center gap-2.5 ${className}`}
    >
      <span className="inline-flex items-center gap-1.5" aria-hidden="true">
        <span className={`w-2 h-2 rounded-full ssg-elastic-dot ${dotClass}`} style={{ animationDelay: '0ms' }} />
        <span className={`w-2 h-2 rounded-full ssg-elastic-dot ${dotClass}`} style={{ animationDelay: '140ms' }} />
        <span className={`w-2 h-2 rounded-full ssg-elastic-dot ${dotClass}`} style={{ animationDelay: '280ms' }} />
      </span>
      {label && <span className={`text-xs font-semibold ${textClass}`}>{label}</span>}
    </div>
  );
}
