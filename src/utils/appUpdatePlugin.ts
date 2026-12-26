import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface InstalledAppInfo {
  versionCode: number;
  versionName: string;
  canInstallPackages: boolean;
}

export interface DownloadProgressEvent {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
}

interface AppUpdatePluginInterface {
  getAppInfo(): Promise<InstalledAppInfo>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  downloadAndInstall(options: { downloadUrl: string }): Promise<{ status: 'installing' | 'needs_permission' }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: DownloadProgressEvent) => void
  ): Promise<PluginListenerHandle>;
}

const NativeAppUpdate = registerPlugin<AppUpdatePluginInterface>('AppUpdate');

export function isNativeAppUpdateSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getInstalledAndroidAppInfo(): Promise<InstalledAppInfo | null> {
  if (!isNativeAppUpdateSupported()) return null;
  try {
    return await NativeAppUpdate.getAppInfo();
  } catch {
    return null;
  }
}

export async function openAndroidInstallPermissionSettings(): Promise<boolean> {
  if (!isNativeAppUpdateSupported()) return false;
  try {
    const res = await NativeAppUpdate.openInstallPermissionSettings();
    return Boolean(res?.opened);
  } catch {
    return false;
  }
}

export async function downloadAndInstallAndroidApk(
  downloadUrl: string,
  onProgress?: (event: DownloadProgressEvent) => void
): Promise<{ status: 'installing' | 'needs_permission' }> {
  if (!isNativeAppUpdateSupported()) {
    throw new Error('Native Android update is only supported inside the Android app.');
  }
  let handle: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      handle = await NativeAppUpdate.addListener('downloadProgress', onProgress);
    }
    return await NativeAppUpdate.downloadAndInstall({ downloadUrl });
  } finally {
    if (handle) {
      await handle.remove().catch(() => {});
    }
  }
}
