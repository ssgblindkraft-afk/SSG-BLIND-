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
        })
          .then(async (r) => (r.ok ? ((await r.json()) as Partial<AndroidAppDistributionInfo>) : null))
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

      const resolvedHref =
        resolveCustomerDownloadHref(chosenUrl) ||
        resolveCustomerDownloadHref(DEFAULT_ANDROID_APK_URL);
      setInfo({
        apkUrl: chosenUrl || DEFAULT_ANDROID_APK_URL,
        downloadUrl: resolvedHref,
        versionLabel: chosenVersion || DEFAULT_ANDROID_APK_VERSION,
        notes: chosenNotes,
        hasUploadedApk: Boolean(srvResult?.hasUploadedApk),
        uploadedFileSizeBytes: Number(srvResult?.uploadedFileSizeBytes || 0),
        updatedAt: chosenUpdatedAt,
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
