import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useAndroidAppDistribution } from '../hooks/useAndroidAppDistribution';
import { useI18n } from '../i18n/I18nContext';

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

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { isAndroid, hasApk, downloadUrl, info } = useAndroidAppDistribution();
  const { lang } = useI18n();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (Capacitor.isNativePlatform()) {
    return null;
  }

  const appLabel = lang === 'gu' ? 'એપ' : 'App';
  const iosTitle = lang === 'gu' ? 'iPhone / iPad પર ઇન્સ્ટોલ કરો' : 'Install on iPhone / iPad';

  // On Android browsers, show a sleek minimal obsidian/glass Android APK badge
  if (isAndroid && hasApk && downloadUrl) {
    return (
      <a
        href={downloadUrl}
        download="SSG-BLINDS.apk"
        className="group inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold tracking-wide text-white bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-sm rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer no-print"
        title={`SSG Android App ${info.versionLabel || ''}`.trim()}
        aria-label={`Download SSG Android App ${info.versionLabel || ''}`.trim()}
      >
        <AndroidMark className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        <span>{appLabel}</span>
        <Download className="w-3 h-3 text-white/75 group-hover:text-white shrink-0" />
      </a>
    );
  }

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="group inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold tracking-wide text-white bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-sm rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer no-print"
        title={lang === 'gu' ? 'એપ ઇન્સ્ટોલ કરો' : 'Install SSG Window Blinds App'}
        aria-label={lang === 'gu' ? 'એપ ઇન્સ્ટોલ કરો' : 'Install SSG Window Blinds App'}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{appLabel}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 h-8 px-2.5 text-[11px] font-semibold tracking-wide text-white bg-white/10 hover:bg-white/20 border border-white/25 backdrop-blur-sm rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer no-print"
          title={iosTitle}
          aria-label={iosTitle}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{appLabel}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 no-print">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 text-slate-900">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-base font-bold text-slate-900">
                  {iosTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-slate-700 list-decimal list-inside">
                {lang === 'gu' ? (
                  <>
                    <li>
                      Safari માં <Share className="inline w-3.5 h-3.5 mx-0.5 text-blue-600" />{' '}
                      <strong>Share</strong> બટન દબાવો.
                    </li>
                    <li>
                      નીચે સ્ક્રોલ કરી <strong>Add to Home Screen</strong> પસંદ કરો.
                    </li>
                    <li>
                      <strong>Add</strong> દબાવી SSG Blinds એપ તરીકે ખોલો.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      Tap the <Share className="inline w-3.5 h-3.5 mx-0.5 text-blue-600" />{' '}
                      <strong>Share</strong> button in Safari.
                    </li>
                    <li>
                      Scroll down and tap <strong>Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong>Add</strong> to open SSG Blinds like a native app.
                    </li>
                  </>
                )}
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-slate-900 py-2 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                {lang === 'gu' ? 'સમજાઈ ગયું' : 'Got it'}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
