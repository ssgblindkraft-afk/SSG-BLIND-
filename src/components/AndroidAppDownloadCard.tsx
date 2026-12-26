import { Capacitor } from '@capacitor/core';
import { Download } from 'lucide-react';
import { useAndroidAppDistribution } from '../hooks/useAndroidAppDistribution';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n/I18nContext';

interface AndroidAppDownloadCardProps {
  /** When true (e.g. inside Profile), shows the APK option even on desktop browsers once an APK is configured. */
  showAlwaysWhenApkAvailable?: boolean;
  /** 'inline' renders a compact refined row; 'badge' renders a sleek minimal logo-pill button. */
  variant?: 'badge' | 'inline';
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
  const label = lang === 'gu' ? 'Android એપ' : 'Android App';
  const installLabel = lang === 'gu' ? 'એપ ઇન્સ્ટોલ' : 'Get App';
  const ariaTitle =
    lang === 'gu'
      ? `SSG Window Blinds ${label} ${info.versionLabel || ''}`.trim()
      : `Download SSG Window Blinds ${label} ${info.versionLabel || ''}`.trim();

  if (shouldShowApk) {
    if (variant === 'inline') {
      return (
        <div className="flex items-center justify-end">
          <a
            href={downloadUrl}
            download="SSG-BLINDS.apk"
            title={ariaTitle}
            aria-label={ariaTitle}
            className="group inline-flex items-center gap-2 rounded-full bg-[#0F172A] hover:bg-[#1E293B] text-white pl-2.5 pr-3 py-1.5 shadow-sm ring-1 ring-slate-900/10 transition-all duration-150 cursor-pointer no-print"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-emerald-400">
              <AndroidMark className="h-3.5 w-3.5" />
            </span>
            <span className="text-[11px] font-semibold tracking-wide whitespace-nowrap">
              {label}
            </span>
            {info.versionLabel && (
              <span className="text-[10px] font-mono text-slate-400 hidden sm:inline">
                {info.versionLabel}
              </span>
            )}
            <Download className="h-3.5 w-3.5 text-slate-300 group-hover:text-white group-hover:translate-y-0.5 transition-all shrink-0" />
          </a>
        </div>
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
