import { Capacitor } from '@capacitor/core';
import { resolveApiUrl } from '../api';

export const LIVE_PUBLIC_APP_URL =
  'https://ais-dev-ixpvvz6r4zzf5yeurfyjkv-176317301465.asia-east1.run.app';

export const DEFAULT_ANDROID_APK_URL =
  'https://github.com/ssgblindkraft-afk/SSG-BLIND-/releases/latest/download/SSG-BLINDS.apk';

export const DEFAULT_ANDROID_APK_VERSION = 'v1.11';
export const DEFAULT_ANDROID_APK_SIZE_LABEL = '23.2 MB';

export interface AndroidAppDistributionInfo {
  apkUrl: string;
  downloadUrl: string;
  versionLabel: string;
  notes: string;
  hasUploadedApk: boolean;
  uploadedFileSizeBytes: number;
  updatedAt: string;
}

export function isAndroidBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (Capacitor.isNativePlatform() || window.location.protocol === 'capacitor:') {
    return false;
  }
  const ua = navigator.userAgent || '';
  return /android/i.test(ua);
}

/**
 * Extracts and normalizes Google Drive / Dropbox / direct HTTPS APK URLs into
 * 1-click download links while rejecting unsafe schemes.
 */
export function normalizeDirectApkUrl(rawUrl: string): string {
  const input = (rawUrl || '').trim();
  if (!input) return '';
  if (input === '/api/public/android-app/download') {
    return input;
  }

  // Extract first URL if pasted with surrounding text (e.g. from WhatsApp / Drive share message)
  const embeddedUrlMatch = /https?:\/\/[^\s<>"']+/i.exec(input);
  let candidate = (embeddedUrlMatch ? embeddedUrlMatch[0] : input)
    .replace(/[),.;]+$/, '')
    .trim();

  // If user pasted a domain URL without protocol (e.g. drive.google.com/file/d/...)
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\/\S*/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return '';
    }
  }

  // Normalize scheme casing (so HTTPS:// passes case-sensitive rules)
  if (/^https:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice(8)}`;
  } else if (/^http:\/\//i.test(candidate)) {
    // Auto-upgrade http:// to https:// for Android WebView compatibility
    candidate = `https://${candidate.slice(7)}`;
  }

  if (candidate.length > 1500) {
    return '';
  }

  // Google Drive: https://drive.google.com/file/d/<FILE_ID>/...
  const driveFileMatch = /^https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(
    candidate
  );
  if (driveFileMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveFileMatch[1]}&export=download&confirm=t`;
  }

  // Google Drive: https://drive.google.com/open?id=<FILE_ID>
  const driveOpenMatch = /^https:\/\/drive\.google\.com\/open\?(?:.*&)?id=([a-zA-Z0-9_-]+)/i.exec(
    candidate
  );
  if (driveOpenMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveOpenMatch[1]}&export=download&confirm=t`;
  }

  // Google Drive uc?id=<FILE_ID> -> direct drive.usercontent confirm=t URL
  const driveUcMatch = /^https:\/\/drive\.google\.com\/uc\?(?:.*&)?id=([a-zA-Z0-9_-]+)/i.exec(
    candidate
  );
  if (driveUcMatch?.[1]) {
    return `https://drive.usercontent.google.com/download?id=${driveUcMatch[1]}&export=download&confirm=t`;
  }

  // Dropbox: convert ?dl=0 (or missing dl param) to dl=1 for direct download
  if (/^https:\/\/(?:www\.)?dropbox\.com\//i.test(candidate)) {
    if (/[?&]dl=0\b/i.test(candidate)) {
      return candidate.replace(/[?&]dl=0\b/i, (m) => `${m[0]}dl=1`);
    }
    if (!/[?&]dl=1\b/i.test(candidate)) {
      return `${candidate}${candidate.includes('?') ? '&' : '?'}dl=1`;
    }
  }

  return candidate;
}

export function resolveCustomerDownloadHref(rawUrl: string): string {
  const normalized = normalizeDirectApkUrl(rawUrl);
  if (!normalized || normalized === '/api/public/android-app/download') {
    return DEFAULT_ANDROID_APK_URL;
  }
  // If hosted externally (GitHub Releases, Google Drive, Dropbox, CDN), link directly
  // so 1-click download works identically on static domains like ssgblindkraft.com (Vercel)
  if (/^https:\/\//i.test(normalized)) {
    return normalized;
  }
  return DEFAULT_ANDROID_APK_URL;
}

export function getCustomerPortalShareUrl(): string {
  if (typeof window !== 'undefined') {
    const origin = window.location.origin;
    if (/^https:\/\//i.test(origin) && !origin.includes('localhost')) {
      return origin;
    }
  }
  return LIVE_PUBLIC_APP_URL;
}
