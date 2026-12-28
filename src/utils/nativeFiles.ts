import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeFilesPluginApi {
  saveAndOpenFile(options: {
    filename: string;
    mimeType: string;
    base64: string;
    openAfterSave?: boolean;
  }): Promise<{ saved: boolean; filename: string; uri: string }>;
  printHtml(options: {
    html: string;
    jobName?: string;
    paperSize?: 'a4' | 'legal';
  }): Promise<{ printed: boolean }>;
}

const NativeFiles = registerPlugin<NativeFilesPluginApi>('NativeFiles');

export function isNativeAndroid(): boolean {
  return (
    typeof window !== 'undefined' &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android'
  );
}

export function hasNativeFilesPlugin(): boolean {
  return isNativeAndroid() && Capacitor.isPluginAvailable('NativeFiles');
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      if (comma >= 0) {
        resolve(result.slice(comma + 1));
      } else if (result) {
        resolve(result);
      } else {
        reject(new Error('Failed to encode file data'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file data'));
    reader.readAsDataURL(blob);
  });
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Saves a Blob directly to Android Downloads and opens/shares it when running
 * inside the Capacitor APK; uses standard anchor blob download on web browsers.
 */
export async function saveOrDownloadBlob(
  blob: Blob,
  filename: string,
  mimeType?: string,
  openAfterSave = true
): Promise<boolean> {
  const effectiveMime = mimeType || blob.type || 'application/octet-stream';
  if (hasNativeFilesPlugin()) {
    try {
      const base64 = await blobToBase64(blob);
      await NativeFiles.saveAndOpenFile({
        filename,
        mimeType: effectiveMime,
        base64,
        openAfterSave,
      });
      return true;
    } catch (err) {
      console.warn('Native Android file save failed, falling back:', err);
      triggerBrowserBlobDownload(blob, filename);
      return false;
    }
  }
  triggerBrowserBlobDownload(blob, filename);
  return true;
}

/**
 * Saves a base64 data URL directly to Android Downloads and opens/shares it inside the APK.
 */
export async function saveOrDownloadDataUrl(
  dataUrl: string,
  filename: string,
  fallbackMime = 'image/jpeg',
  openAfterSave = true
): Promise<boolean> {
  if (hasNativeFilesPlugin() && dataUrl.startsWith('data:')) {
    try {
      const match = /^data:([^;,]+);base64,(.*)$/is.exec(dataUrl);
      const mimeType = match ? match[1] : fallbackMime;
      const base64 = match ? match[2] : dataUrl;
      await NativeFiles.saveAndOpenFile({
        filename,
        mimeType,
        base64,
        openAfterSave,
      });
      return true;
    } catch (err) {
      console.warn('Native Android dataUrl save failed, falling back:', err);
    }
  }
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

/**
 * Opens the native Android System Print Dialog for standalone HTML (A4 or Legal paper).
 * Returns false when not running inside the native Android APK with NativeFiles registered.
 */
export async function printHtmlNatively(
  html: string,
  jobName: string,
  paperSize: 'a4' | 'legal' = 'a4'
): Promise<boolean> {
  if (!hasNativeFilesPlugin()) {
    return false;
  }
  await NativeFiles.printHtml({
    html,
    jobName,
    paperSize,
  });
  return true;
}
