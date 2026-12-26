import { Capacitor } from '@capacitor/core';
import { Download } from 'lucide-react';
import { useAndroidAppDistribution } from '../hooks/useAndroidAppDistribution';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n/I18nContext';

interface AndroidAppDownloadCardProps {
  /** When true (e.g. inside Profile or Login), shows the APK option even on desktop browsers once an APK is configured. */
  showAlwaysWhenApkAvailable?: boolean;
  /** 'inline' renders a compact refined pill; 'badge' renders a sleek minimal button; 'banner' renders a full-width card CTA. */
  variant?: 'badge' | 'inline' | 'banner';
}

function AndroidMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.523 15.341a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm-11.046 0a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5Zm11.405-6.02 1.997-3.459a.416.416 0 0 0-.152-.567.416.416 0 0 0-.568.152L17.122 8.95C15.588 8.25 13.846 7.86 12 7.86c-1.846 0-3.588.39-5.122 1.09L4.84 5.447a.416.416 0 0 0-.568-.152.416.416 0 0 0-.152.567l1.997 3.459C2.688 11.186.343 14.658 0 18.761h24c-.344-4.103-2.688-7.575-6.118-9.44Z" />
    </svg>
  );
}

export function AndroidAppDownloadCard({
  showAlwaysWhenApkAvailable = false,
  variant = 'badge',
}: AndroidAppDownloadCardProps) {
  const { isAndroid, hasApk, downloadUrl, info } = useAndroidAppDistribution();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { lang } = useI18n();

  if (Capacitor.isNativePlatform()) {
    return null;
  }

  const shouldShowApk = hasApk && downloadUrl && (isAndroid || showAlwaysWhenApkAvailable);
  const label = lang === 'gu' ? 'Android એપ (.apk)' : 'Android App (.apk)';
  const installLabel = lang === 'gu' ? 'એપ ઇન્સ્ટોલ' : 'Get App';
  const ariaTitle =
    lang === 'gu'
      ? `SSG Window Blinds ${label} ${info.versionLabel || ''}`.trim()
      : `Download SSG Window Blinds ${label} ${info.versionLabel || ''}`.trim();

  if (shouldShowApk) {
    if (variant === 'banner') {
      return (
        <a
          href={downloadUrl}
          download="SSG-BLINDS.apk"
          title={ariaTitle}
          aria-label={ariaTitle}
          className="group w-full flex items-center justify-between gap-3 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white px-3.5 py-2.5 border border-slate-700/80 shadow-md transition-all duration-150 cursor-pointer no-print"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-400 shrink-0">
              <AndroidMark className="h-4 w-4" />
            </span>
            <div className="min-w-0 text-left">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-white">
                  {lang === 'gu' ? 'SSG Android એપ ડાઉનલોડ કરો' : 'Download SSG Android App'}
                </span>
                {info.versionLabel && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-white/10 text-emerald-300">
                    {info.versionLabel}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-slate-300 block truncate">
                {lang === 'gu'
                  ? 'ફોન માટે ડાયરેક્ટ .apk ઇન્સ્ટોલર (૧ ક્લિક ડાઉનલોડ)'
                  : '1-click .apk download for Android phones'}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-[11px] font-extrabold shrink-0 group-hover:bg-emerald-400 transition-colors">
            <Download className="h-3.5 w-3.5 stroke-[2.5]" />
            <span>.APK</span>
          </span>
        </a>
      );
    }

    if (variant === 'inline') {
      return (
        <a
          href={downloadUrl}
          download="SSG-BLINDS.apk"
          title={ariaTitle}
          aria-label={ariaTitle}
          className="group inline-flex items-center gap-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white px-2.5 py-1.5 shadow-sm ring-1 ring-slate-900/15 transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 no-print"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white/10 text-emerald-400 shrink-0">
            <AndroidMark className="h-3.5 w-3.5" />
          </span>
          <span className="text-xs font-bold tracking-wide whitespace-nowrap">
            {label}
          </span>
          {info.versionLabel && (
            <span className="text-[10px] font-mono text-emerald-300 hidden sm:inline">
              {info.versionLabel}
            </span>
          )}
          <Download className="h-3.5 w-3.5 text-slate-300 group-hover:text-white group-hover:translate-y-0.5 transition-all shrink-0" />
        </a>
      );
    }

    return (
      <a
        href={downloadUrl}
        download="SSG-BLINDS.apk"
        title={ariaTitle}
        aria-label={ariaTitle}
        className="group inline-flex items-center gap-2 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white pl-2 pr-3 py-1.5 shadow-sm ring-1 ring-slate-900/10 transition-all duration-150 cursor-pointer no-print"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-emerald-400">
          <AndroidMark className="h-3 w-3" />
        </span>
        <span className="text-[11px] font-semibold tracking-wide whitespace-nowrap">
          {label}
        </span>
        <Download className="h-3 w-3 text-slate-300 group-hover:text-white group-hover:translate-y-0.5 transition-all shrink-0" />
      </a>
    );
  }

  if (isAndroid && !isInstalled && isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title={installLabel}
        aria-label={installLabel}
        className="group inline-flex items-center gap-2 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white pl-2 pr-3 py-1.5 shadow-sm ring-1 ring-slate-900/10 transition-all duration-150 cursor-pointer no-print"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-emerald-400">
          <AndroidMark className="h-3 w-3" />
        </span>
        <span className="text-[11px] font-semibold tracking-wide whitespace-nowrap">
          {installLabel}
        </span>
        <Download className="h-3 w-3 text-slate-300 group-hover:text-white transition-all shrink-0" />
      </button>
    );
  }

  return null;
}
