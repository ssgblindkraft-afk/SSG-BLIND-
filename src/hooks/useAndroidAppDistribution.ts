import { useCallback, useEffect, useState } from 'react';
import { resolveApiUrl } from '../api';
import { fetchPublicAndroidAppConfig } from '../services/firestoreData';
import {
  DEFAULT_ANDROID_APK_URL,
  DEFAULT_ANDROID_APK_VERSION,
  type AndroidAppDistributionInfo,
  isAndroidBrowser,
  resolveCustomerDownloadHref,
} from '../utils/androidAppDistribution';

const DEFAULT_INFO: AndroidAppDistributionInfo = {
  apkUrl: DEFAULT_ANDROID_APK_URL,
  downloadUrl: resolveCustomerDownloadHref(DEFAULT_ANDROID_APK_URL),
  versionLabel: DEFAULT_ANDROID_APK_VERSION,
  notes: '',
  hasUploadedApk: false,
  uploadedFileSizeBytes: 0,
  updatedAt: '',
};

const GITHUB_REPO_RE = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/releases\//i;

function parseVersionNumber(label?: string | null): number {
  if (!label) return 0;
  const buildMatch = /build\s*#(\d+)/i.exec(label);
  if (buildMatch?.[1]) return Number(buildMatch[1]) || 0;
  const minorMatch = /\bv?\d+\.(\d+)\b/i.exec(label);
  if (minorMatch?.[1]) return Number(minorMatch[1]) || 0;
  return 0;
}

async function fetchLatestGithubVersion(
  apkUrl: string
): Promise<{ versionLabel: string; sizeBytes: number; updatedAt: string; downloadUrl: string } | null> {
  const match = GITHUB_REPO_RE.exec(apkUrl);
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      body?: string;
      published_at?: string;
      assets?: Array<{ name?: string; size?: number; browser_download_url?: string }>;
    };
    const body = data.body || '';
    const versionCode = parseVersionNumber(body);
    const labelMatch = /\b(v\d+\.\d+)\b/i.exec(body);
    const versionLabel = labelMatch?.[1] || (versionCode > 0 ? `v1.${versionCode}` : '');
    const apkAsset = data.assets?.find((a) => /\.apk$/i.test(a.name || '')) || data.assets?.[0];
    if (!versionLabel && !apkAsset?.browser_download_url) return null;
    return {
      versionLabel,
      sizeBytes: Number(apkAsset?.size || 0),
      updatedAt: data.published_at || '',
      downloadUrl: apkAsset?.browser_download_url || '',
    };
  } catch {
    return null;
  }
}

export function useAndroidAppDistribution() {
  const [info, setInfo] = useState<AndroidAppDistributionInfo>(DEFAULT_INFO);
  const [loading, setLoading] = useState(true);
  const [isAndroid] = useState<boolean>(() => isAndroidBrowser());

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const [srvResult, fsResult] = await Promise.all([
        fetch(resolveApiUrl('/api/public/android-app'), {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          cache: 'no-store',
        })
          .then(async (r) => {
            const ct = (r.headers.get('content-type') || '').toLowerCase();
            if (!r.ok || !ct.includes('application/json')) return null;
            return (await r.json()) as Partial<AndroidAppDistributionInfo>;
          })
          .catch(() => null),
        fetchPublicAndroidAppConfig().catch(() => null),
      ]);

      const srvTime = srvResult?.updatedAt ? Date.parse(srvResult.updatedAt) || 0 : 0;
      const fsTime = fsResult?.updatedAt ? Date.parse(fsResult.updatedAt) || 0 : 0;

      // Prefer uploaded APK on server if present, or newest non-empty link across Express & Firestore
      const srvUrl = (srvResult?.downloadUrl || srvResult?.apkUrl || '').trim();
      const fsUrl = (fsResult?.apkUrl || '').trim();

      let chosenUrl = '';
      let chosenVersion = '';
      let chosenNotes = '';
      let chosenUpdatedAt = '';

      if (srvResult?.hasUploadedApk && srvUrl) {
        chosenUrl = srvUrl;
        chosenVersion = srvResult.versionLabel || fsResult?.versionLabel || '';
        chosenNotes = srvResult.notes || fsResult?.notes || '';
        chosenUpdatedAt = srvResult.updatedAt || '';
      } else if (fsUrl && (!srvUrl || fsTime >= srvTime)) {
        chosenUrl = fsUrl;
        chosenVersion = fsResult?.versionLabel || srvResult?.versionLabel || '';
        chosenNotes = fsResult?.notes || srvResult?.notes || '';
        chosenUpdatedAt = fsResult?.updatedAt || '';
      } else if (srvUrl) {
        chosenUrl = srvUrl;
        chosenVersion = srvResult?.versionLabel || fsResult?.versionLabel || '';
        chosenNotes = srvResult?.notes || fsResult?.notes || '';
        chosenUpdatedAt = srvResult?.updatedAt || '';
      } else {
        chosenUrl = DEFAULT_ANDROID_APK_URL;
        chosenVersion = DEFAULT_ANDROID_APK_VERSION;
      }

      const finalUrl =
        !srvResult?.hasUploadedApk && chosenUrl === '/api/public/android-app/download'
          ? DEFAULT_ANDROID_APK_URL
          : chosenUrl || DEFAULT_ANDROID_APK_URL;
      const ghRelease = await fetchLatestGithubVersion(finalUrl);
      let finalVersion = chosenVersion || DEFAULT_ANDROID_APK_VERSION;
      let finalSize = Number(srvResult?.uploadedFileSizeBytes || 0);
      let finalUpdatedAt = chosenUpdatedAt;

      if (ghRelease && ghRelease.versionLabel && parseVersionNumber(ghRelease.versionLabel) >= parseVersionNumber(finalVersion)) {
        finalVersion = ghRelease.versionLabel;
        if (!srvResult?.hasUploadedApk && ghRelease.sizeBytes > 0) {
          finalSize = ghRelease.sizeBytes;
        }
        if (ghRelease.updatedAt) {
          finalUpdatedAt = ghRelease.updatedAt;
        }
      }

      const directTarget =
        !srvResult?.hasUploadedApk && ghRelease?.downloadUrl
          ? ghRelease.downloadUrl
          : finalUrl;
      const resolvedHref =
        resolveCustomerDownloadHref(directTarget) ||
        resolveCustomerDownloadHref(DEFAULT_ANDROID_APK_URL);
      setInfo({
        apkUrl: finalUrl,
        downloadUrl: resolvedHref,
        versionLabel: finalVersion,
        notes: chosenNotes,
        hasUploadedApk: Boolean(srvResult?.hasUploadedApk),
        uploadedFileSizeBytes: finalSize,
        updatedAt: finalUpdatedAt,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    isAndroid,
    loading,
    hasApk: Boolean(info.downloadUrl),
    downloadUrl: info.downloadUrl,
    info,
    reload,
  };
}
