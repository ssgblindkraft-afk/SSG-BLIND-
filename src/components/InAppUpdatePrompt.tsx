import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { resolveApiUrl } from '../api';
import { useI18n } from '../i18n/I18nContext';
import { DEFAULT_ANDROID_APK_URL } from '../utils/androidAppDistribution';
import {
  downloadAndInstallAndroidApk,
  getInstalledAndroidAppInfo,
  isNativeAppUpdateSupported,
  openAndroidInstallPermissionSettings,
  type InstalledAppInfo,
} from '../utils/appUpdatePlugin';

interface RemoteReleaseCandidate {
  versionCode: number;
  versionLabel: string;
  downloadUrl: string;
  sizeBytes: number;
  notes: string;
}

const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const GITHUB_REPO_RE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\//i;

function parseVersionCodeFromText(text?: string | null): number {
  if (!text) return 0;
  const buildMatch = /build\s*#(\d+)/i.exec(text);
  if (buildMatch?.[1]) return Number(buildMatch[1]) || 0;
  const minorMatch = /\bv?\d+\.(\d+)\b/i.exec(text);
  if (minorMatch?.[1]) return Number(minorMatch[1]) || 0;
  return 0;
}

function formatBytesMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchGithubLatestForUrl(repoUrl: string): Promise<RemoteReleaseCandidate | null> {
  const match = GITHUB_REPO_RE.exec(repoUrl);
  const owner = match?.[1] || 'ssgblindkraft-afk';
  const repo = match?.[2] || 'SSG-BLIND-';
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      body?: string;
      name?: string;
      assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
    };
    const apkAsset =
      data.assets?.find((a) => /\.apk$/i.test(a.name || '')) || data.assets?.[0];
    const body = data.body || '';
    const versionCode = parseVersionCodeFromText(body);
    const versionLabelMatch = /\b(v\d+\.\d+)\b/i.exec(body);
    const versionLabel = versionLabelMatch?.[1] || (versionCode > 0 ? `v1.${versionCode}` : '');
    const downloadUrl = apkAsset?.browser_download_url || repoUrl;
    if (!versionCode || !downloadUrl) return null;
    return {
      versionCode,
      versionLabel,
      downloadUrl,
      sizeBytes: Number(apkAsset?.size || 0),
      notes: 'Latest UI improvements, fixes & performance updates.',
    };
  } catch {
    return null;
  }
}

export function InAppUpdatePrompt() {
  const { lang } = useI18n();
  const [installed, setInstalled] = useState<InstalledAppInfo | null>(null);
  const [availableUpdate, setAvailableUpdate] = useState<RemoteReleaseCandidate | null>(null);
  const [dismissedVersionCode, setDismissedVersionCode] = useState<number>(0);
  const [stage, setStage] = useState<'idle' | 'downloading' | 'needs_permission' | 'installing' | 'error'>('idle');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [downloadedBytes, setDownloadedBytes] = useState<number>(0);
  const [totalBytes, setTotalBytes] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const lastCheckAtRef = useRef<number>(0);

  const checkForUpdate = useCallback(async (force = false) => {
    if (!isNativeAppUpdateSupported()) return;
    const now = Date.now();
    if (!force && now - lastCheckAtRef.current < CHECK_INTERVAL_MS) return;
    lastCheckAtRef.current = now;

    const appInfo = await getInstalledAndroidAppInfo();
    if (!appInfo) return;
    setInstalled(appInfo);

    let candidate: RemoteReleaseCandidate | null = null;
    let configuredApkUrl = DEFAULT_ANDROID_APK_URL;

    // 1. Check backend metadata first (includes Admin custom overrides + cached GitHub version)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const srvRes = await fetch(resolveApiUrl('/api/public/android-app'), {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (srvRes.ok) {
        const srvData = (await srvRes.json()) as {
          apkUrl?: string;
          downloadUrl?: string;
          directApkUrl?: string;
          versionCode?: number;
          versionLabel?: string;
          notes?: string;
          releaseSizeBytes?: number;
          uploadedFileSizeBytes?: number;
        };
        if (srvData.apkUrl) {
          configuredApkUrl = srvData.apkUrl;
        }
        const srvCode =
          Number(srvData.versionCode || 0) || parseVersionCodeFromText(srvData.versionLabel);
        const rawCandidateUrl = (srvData.directApkUrl || srvData.apkUrl || '').trim();
        const directUrl = /^https:\/\//i.test(rawCandidateUrl)
          ? rawCandidateUrl
          : srvData.downloadUrl
            ? resolveApiUrl(srvData.downloadUrl)
            : '';
        if (srvCode > 0 && /^https:\/\//i.test(directUrl)) {
          candidate = {
            versionCode: srvCode,
            versionLabel: srvData.versionLabel || `v1.${srvCode}`,
            downloadUrl: directUrl,
            sizeBytes: Number(srvData.releaseSizeBytes || srvData.uploadedFileSizeBytes || 0),
            notes: srvData.notes || 'Latest improvements & fixes.',
          };
        }
      }
    } catch {
      // Backend may be offline or unpublished; fall through to direct GitHub Release check
    }

    // 2. Also verify GitHub Release directly when distribution points to GitHub Releases
    if (GITHUB_REPO_RE.test(configuredApkUrl)) {
      const ghCandidate = await fetchGithubLatestForUrl(configuredApkUrl);
      if (ghCandidate && (!candidate || ghCandidate.versionCode >= candidate.versionCode)) {
        candidate = ghCandidate;
      }
    }

    if (candidate && candidate.versionCode > appInfo.versionCode) {
      setAvailableUpdate(candidate);
    } else {
      setAvailableUpdate(null);
    }
  }, []);

  useEffect(() => {
    if (!isNativeAppUpdateSupported()) return;
    void checkForUpdate(true);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkForUpdate]);

  const handleStartUpdate = async () => {
    if (!availableUpdate) return;
    setErrorMsg('');
    setProgressPct(0);
    setDownloadedBytes(0);
    setTotalBytes(availableUpdate.sizeBytes || 0);
    setStage('downloading');

    try {
      const res = await downloadAndInstallAndroidApk(availableUpdate.downloadUrl, (ev) => {
        if (ev.progress >= 0) setProgressPct(ev.progress);
        if (ev.downloadedBytes > 0) setDownloadedBytes(ev.downloadedBytes);
        if (ev.totalBytes > 0) setTotalBytes(ev.totalBytes);
      });
      if (res.status === 'needs_permission') {
        setStage('needs_permission');
        return;
      }
      setStage('installing');
    } catch (err) {
      setStage('error');
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : lang === 'gu'
            ? 'અપડેટ ડાઉનલોડ થઈ શક્યું નહીં. ફરી પ્રયાસ કરો.'
            : 'Update download failed. Please check internet and try again.'
      );
    }
  };

  if (
    !isNativeAppUpdateSupported() ||
    !availableUpdate ||
    !installed ||
    availableUpdate.versionCode <= installed.versionCode ||
    (dismissedVersionCode === availableUpdate.versionCode && stage === 'idle')
  ) {
    return null;
  }

  const sizeLabel = formatBytesMb(totalBytes || availableUpdate.sizeBytes);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ssg-inapp-update-title"
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center p-3 sm:p-5 bg-[#0F172A]/75 backdrop-blur-sm no-print"
    >
      <div className="w-full max-w-md bg-white border-2 border-slate-200 rounded-2xl shadow-2xl overflow-hidden text-[#0F172A] ssg-card-enter">
        <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-9 w-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center shrink-0">
              <ArrowDownToLine className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id="ssg-inapp-update-title" className="text-sm sm:text-base font-extrabold text-white leading-tight">
                {lang === 'gu' ? 'નવું એપ અપડેટ ઉપલબ્ધ છે' : 'App Update Available'}
              </h2>
              <p className="text-[11px] text-slate-300 font-mono">
                v{installed.versionName} → {availableUpdate.versionLabel}
                {sizeLabel ? ` · ${sizeLabel}` : ''}
              </p>
            </div>
          </div>
          {stage !== 'downloading' && (
            <button
              type="button"
              onClick={() => setDismissedVersionCode(availableUpdate.versionCode)}
              aria-label="Dismiss update"
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-medium">
            {lang === 'gu'
              ? 'SSG Window Blinds નું નવું વર્ઝન તૈયાર છે. બહાર ગયા વગર અહીંથી જ સીધું અપડેટ કરો — જૂની એપ ડિલીટ કરવાની જરૂર નથી.'
              : 'A newer version of SSG Window Blinds is ready. Download and update directly right here — no uninstall needed.'}
          </p>

          {stage === 'downloading' && (
            <div className="space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800 font-mono">
                <span>{lang === 'gu' ? 'અપડેટ ડાઉનલોડ થઈ રહ્યું છે...' : 'Downloading update...'}</span>
                <span>{progressPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#2563EB] transition-all duration-150 rounded-full"
                  style={{ width: `${Math.max(4, Math.min(100, progressPct))}%` }}
                />
              </div>
              {downloadedBytes > 0 && (
                <div className="text-[11px] font-mono text-slate-500 text-right">
                  {formatBytesMb(downloadedBytes)}
                  {totalBytes > 0 ? ` / ${formatBytesMb(totalBytes)}` : ''}
                </div>
              )}
            </div>
          )}

          {stage === 'needs_permission' && (
            <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-300 text-xs text-amber-950 space-y-2 font-medium">
              <div className="flex items-center gap-2 font-bold">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {lang === 'gu'
                    ? 'પ્રથમ વખત અપડેટ માટે પરવાનગી આપો'
                    : 'Allow App Updates (One-Time)'}
                </span>
              </div>
              <p>
                {lang === 'gu'
                  ? 'સેટિંગ્સમાં "Allow from this source" ચાલુ કરો, પછી અહીં "Update Now" દબાવો.'
                  : 'Turn on "Allow from this source" in Android Settings, then come back and tap "Update Now".'}
              </p>
              <button
                type="button"
                onClick={() => void openAndroidInstallPermissionSettings()}
                className="px-3 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
              >
                {lang === 'gu' ? 'સેટિંગ્સ ખોલો' : 'Open Settings'}
              </button>
            </div>
          )}

          {stage === 'installing' && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                {lang === 'gu'
                  ? 'ડાઉનલોડ પૂર્ણ! હવે સ્ક્રીન પર આવતા "Update" બટન પર ક્લિક કરો.'
                  : 'Download complete! Tap "Update" on the installer popup.'}
              </span>
            </div>
          )}

          {stage === 'error' && errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {stage !== 'downloading' && (
              <button
                type="button"
                onClick={() => setDismissedVersionCode(availableUpdate.versionCode)}
                className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                {lang === 'gu' ? 'પછી' : 'Later'}
              </button>
            )}
            <button
              type="button"
              disabled={stage === 'downloading'}
              onClick={() => void handleStartUpdate()}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-70 rounded-xl shadow-md cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${stage === 'downloading' ? 'animate-spin' : ''}`} />
              <span>
                {stage === 'downloading'
                  ? lang === 'gu'
                    ? 'ડાઉનલોડ ચાલુ...'
                    : 'Updating...'
                  : lang === 'gu'
                    ? 'અત્યારે જ અપડેટ કરો'
                    : 'Update Now'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
