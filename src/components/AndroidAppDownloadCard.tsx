import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, Share, X } from 'lucide-react';
import { useAndroidAppDistribution } from '../hooks/useAndroidAppDistribution';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useI18n } from '../i18n/I18nContext';

const APP_BADGE_LOGO_URL = '/assets/aistudio/images_a46504e1.jpeg';

interface AndroidAppDownloadCardProps {
  /** When true (e.g. inside Profile or Login), shows the download option even on desktop browsers once an APK is configured. */
  showAlwaysWhenApkAvailable?: boolean;
  /** 'inline' renders a compact refined button; 'badge' renders a minimal button; 'banner' renders a full-width card CTA. */
  variant?: 'badge' | 'inline' | 'banner';
}

export function AndroidAppDownloadCard({
  showAlwaysWhenApkAvailable = false,
  variant = 'badge',
}: AndroidAppDownloadCardProps) {
  const { isAndroid, hasApk, downloadUrl, info } = useAndroidAppDistribution();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { lang } = useI18n();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (Capacitor.isNativePlatform()) {
    return null;
  }

  // On iPhone / iPad browsers, show the Safari Add-to-Home-Screen app install flow instead of an Android .apk link
  if (isIOS) {
    if (isInstalled) {
      return null;
    }
    const iosTitle = lang === 'gu' ? 'iPhone / iPad પર ઇન્સ્ટોલ કરો' : 'Install on iPhone / iPad';
    return (
      <>
        {variant === 'banner' ? (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            title={iosTitle}
            aria-label={iosTitle}
            className="group w-full flex items-center justify-between gap-3 rounded-xl bg-gradient-to-r from-[#F8FAFC] via-[#EFF6FF] to-[#F8FAFC] hover:from-[#EFF6FF] hover:to-[#E0E7FF]/70 text-[#0F172A] px-3.5 py-2.5 border border-[#CBD5E1] hover:border-[#93C5FD] shadow-xs transition-all duration-150 cursor-pointer no-print"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-black border border-slate-800 overflow-hidden shadow-xs shrink-0">
                <img
                  src={APP_BADGE_LOGO_URL}
                  alt="SSG Window Blinds"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </span>
              <div className="min-w-0 text-left">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs sm:text-[13px] font-extrabold text-[#0F172A] tracking-tight">
                    {lang === 'gu' ? 'SSG Blinds iPhone એપ' : 'SSG Blinds iPhone / iPad App'}
                  </span>
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-slate-100 text-slate-700 border border-slate-200">
                    iOS
                  </span>
                </div>
                <span className="text-[11px] font-medium text-[#475569] block truncate mt-0.5">
                  {lang === 'gu'
                    ? 'App Store વગર Home Screen પર સીધી એપ ઉમેરો'
                    : 'Add directly to Home Screen — no App Store needed'}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] group-hover:bg-[#1D4ED8] text-white text-xs font-bold shrink-0 shadow-xs transition-colors">
              <Share className="h-3.5 w-3.5 stroke-[2.25]" />
              <span>{lang === 'gu' ? 'ઇન્સ્ટોલ' : 'Add App'}</span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSGuide(true)}
            title={iosTitle}
            aria-label={iosTitle}
            className="group inline-flex items-center gap-2 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#0F172A] px-2.5 py-1.5 shadow-sm border border-[#CBD5E1] hover:border-[#93C5FD] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 no-print"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded bg-black border border-slate-800 overflow-hidden shrink-0">
              <img
                src={APP_BADGE_LOGO_URL}
                alt="SSG"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </span>
            <span className="text-xs font-bold tracking-tight whitespace-nowrap">
              {lang === 'gu' ? 'iPhone એપ' : 'iPhone App'}
            </span>
            <Share className="h-3.5 w-3.5 text-[#1D4ED8] shrink-0" />
          </button>
        )}

        {showIOSGuide && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 p-4 no-print">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 text-slate-900">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={APP_BADGE_LOGO_URL}
                    alt="SSG Window Blinds"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-xl border border-slate-800 object-contain bg-black shrink-0"
                  />
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 leading-tight">
                      {iosTitle}
                    </h3>
                    <p className="text-[11px] font-medium text-slate-500">
                      No App Store needed · Auto-updates
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
                {lang === 'gu' ? (
                  <>
                    <li>
                      Safari માં <Share className="inline w-4 h-4 mx-0.5 text-blue-600" />{' '}
                      <strong>Share</strong> બટન દબાવો.
                    </li>
                    <li>
                      નીચે સ્ક્રોલ કરી <strong>Add to Home Screen</strong> પસંદ કરો.
                    </li>
                    <li>
                      ઉપર <strong>Add</strong> દબાવો — SSG Blinds એપ આઇકન સ્ક્રીન પર આવી જશે.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      Open this link in <strong>Safari</strong> and tap{' '}
                      <Share className="inline w-4 h-4 mx-0.5 text-blue-600" />{' '}
                      <strong>Share</strong>.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> — SSG Blinds will open full-screen like a native app.
                    </li>
                  </>
                )}
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#0F172A] py-2.5 text-sm font-bold text-white hover:bg-black cursor-pointer"
              >
                {lang === 'gu' ? 'સમજાઈ ગયું' : 'Got it'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  const shouldShowApk = hasApk && downloadUrl && (isAndroid || showAlwaysWhenApkAvailable);
  const compactLabel = lang === 'gu' ? 'SSG મોબાઇલ એપ' : 'SSG Mobile App';
  const installLabel = lang === 'gu' ? 'એપ ઇન્સ્ટોલ કરો' : 'Install SSG App';
  const ariaTitle =
    lang === 'gu'
      ? `SSG Window Blinds મોબાઇલ એપ ડાઉનલોડ કરો ${info.versionLabel || ''}`.trim()
      : `Download SSG Window Blinds Mobile App ${info.versionLabel || ''}`.trim();

  if (shouldShowApk) {
    if (variant === 'banner') {
      return (
        <a
          href={downloadUrl}
          {...(downloadUrl.startsWith('/') ? { download: 'SSG-BLINDS.apk' } : { rel: 'noopener noreferrer' })}
          title={ariaTitle}
          aria-label={ariaTitle}
          className="group w-full flex items-center justify-between gap-2.5 rounded-xl bg-gradient-to-r from-[#F8FAFC] via-[#EFF6FF] to-[#F8FAFC] hover:from-[#EFF6FF] hover:to-[#E0E7FF]/70 text-[#0F172A] px-3 py-2 border border-[#CBD5E1] hover:border-[#93C5FD] shadow-xs transition-all duration-150 cursor-pointer no-print"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-black border border-slate-800 overflow-hidden shadow-xs shrink-0">
              <img
                src={APP_BADGE_LOGO_URL}
                alt="SSG Window Blinds"
                referrerPolicy="no-referrer"
                className="h-full w-full object-contain"
              />
            </span>
            <div className="min-w-0 text-left">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] sm:text-xs font-extrabold text-[#0F172A] tracking-tight">
                  {lang === 'gu' ? 'SSG બ્લાઇન્ડ્સ મોબાઇલ એપ' : 'SSG Blinds Mobile App'}
                </span>
                {info.versionLabel && (
                  <span className="px-1 py-0.2 text-[9px] font-mono font-bold rounded bg-blue-100/80 text-[#1D4ED8] border border-blue-200/80">
                    {info.versionLabel}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium text-[#475569] block truncate">
                {lang === 'gu'
                  ? 'ફોન પરથી ઝડપી ઓર્ડર, સાઇઝ સ્કેન અને ડિસ્પેચ ટ્રેકિંગ'
                  : 'Order blinds, scan sizes & track dispatch'}
              </span>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0F172A] group-hover:bg-[#1D4ED8] text-white text-[11px] font-bold shrink-0 shadow-xs transition-colors">
            <Download className="h-3 w-3 stroke-[2.25]" />
            <span>{lang === 'gu' ? 'એપ મેળવો' : 'Get App'}</span>
          </span>
        </a>
      );
    }

    if (variant === 'inline') {
      return (
        <a
          href={downloadUrl}
          {...(downloadUrl.startsWith('/') ? { download: 'SSG-BLINDS.apk' } : { rel: 'noopener noreferrer' })}
          title={ariaTitle}
          aria-label={ariaTitle}
          className="group inline-flex items-center gap-2 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#0F172A] px-2.5 py-1.5 shadow-sm border border-[#CBD5E1] hover:border-[#93C5FD] transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 no-print"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded bg-black border border-slate-800 overflow-hidden shrink-0">
            <img
              src={APP_BADGE_LOGO_URL}
              alt="SSG"
              referrerPolicy="no-referrer"
              className="h-full w-full object-contain"
            />
          </span>
          <span className="text-xs font-bold tracking-tight whitespace-nowrap">
            {compactLabel}
          </span>
          {info.versionLabel && (
            <span className="text-[10px] font-mono font-bold text-[#1D4ED8] bg-blue-50 px-1.5 py-0.5 rounded hidden sm:inline">
              {info.versionLabel}
            </span>
          )}
          <Download className="h-3.5 w-3.5 text-[#1D4ED8] group-hover:translate-y-0.5 transition-transform shrink-0" />
        </a>
      );
    }

    return (
      <a
        href={downloadUrl}
        {...(downloadUrl.startsWith('/') ? { download: 'SSG-BLINDS.apk' } : { rel: 'noopener noreferrer' })}
        title={ariaTitle}
        aria-label={ariaTitle}
        className="group inline-flex items-center gap-2 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#0F172A] pl-2 pr-3 py-1.5 shadow-sm border border-[#CBD5E1] hover:border-[#93C5FD] transition-all duration-150 cursor-pointer no-print"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded bg-black border border-slate-800 overflow-hidden shrink-0">
          <img
            src={APP_BADGE_LOGO_URL}
            alt="SSG"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain"
          />
        </span>
        <span className="text-[11px] font-bold tracking-tight whitespace-nowrap">
          {compactLabel}
        </span>
        <Download className="h-3 w-3 text-[#1D4ED8] group-hover:translate-y-0.5 transition-transform shrink-0" />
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
        className="group inline-flex items-center gap-2 rounded-lg bg-white hover:bg-[#EFF6FF] text-[#0F172A] pl-2 pr-3 py-1.5 shadow-sm border border-[#CBD5E1] hover:border-[#93C5FD] transition-all duration-150 cursor-pointer no-print"
      >
        <span className="flex h-5 w-5 items-center justify-center rounded bg-black border border-slate-800 overflow-hidden shrink-0">
          <img
            src={APP_BADGE_LOGO_URL}
            alt="SSG"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain"
          />
        </span>
        <span className="text-[11px] font-bold tracking-tight whitespace-nowrap">
          {installLabel}
        </span>
        <Download className="h-3 w-3 text-[#1D4ED8] transition-transform shrink-0" />
      </button>
    );
  }

  return null;
}

