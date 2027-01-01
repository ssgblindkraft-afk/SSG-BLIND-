import { Capacitor } from '@capacitor/core';

const SESSION_ENVELOPE_STORAGE_KEY = 'ssg_session_envelope';
const DEFAULT_NATIVE_API_ORIGIN =
  'https://ais-pre-ixpvvz6r4zzf5yeurfyjkv-176317301465.asia-east1.run.app';

export function resolveApiUrl(path: string): string {
  if (!path.startsWith('/')) {
    return path;
  }
  const envBase = ((import.meta.env?.VITE_API_BASE_URL as string | undefined) || '')
    .trim()
    .replace(/\/+$/, '');
  if (envBase) {
    return `${envBase}${path}`;
  }
  const isNative =
    typeof window !== 'undefined' &&
    (Capacitor.isNativePlatform() || window.location.protocol === 'capacitor:');
  if (!isNative) {
    return path;
  }
  return `${DEFAULT_NATIVE_API_ORIGIN}${path}`;
}

export function getStoredSessionEnvelope(): string | null {
  try {
    return window.localStorage.getItem(SESSION_ENVELOPE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredSessionEnvelope(envelope: string | null) {
  try {
    if (envelope) {
      window.localStorage.setItem(SESSION_ENVELOPE_STORAGE_KEY, envelope);
    } else {
      window.localStorage.removeItem(SESSION_ENVELOPE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function registerUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const DEFAULT_API_TIMEOUT_MS = 20000;

export async function apiRequest<T>(
  path: string,
  token: string | null,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = DEFAULT_API_TIMEOUT_MS, signal: callerSignal, ...fetchOptions } = options;
  const storedEnvelope = path.startsWith('/api/') ? getStoredSessionEnvelope() : null;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...(storedEnvelope ? { 'X-SSG-Session-Envelope': storedEnvelope } : {}),
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const onCallerAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), {
      ...fetchOptions,
      credentials: 'include',
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && !callerSignal?.aborted) {
      throw new ApiError('Request timed out. Please check your connection and try again.', 408);
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (callerSignal) {
      callerSignal.removeEventListener('abort', onCallerAbort);
    }
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const data = isJson ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/') && unauthorizedHandler) {
      unauthorizedHandler();
    }
    if (res.status === 405 || res.status === 404) {
      throw new ApiError(
        data?.error || `Server endpoint unavailable (${res.status}).`,
        res.status
      );
    }
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  if (!isJson) {
    throw new ApiError('Server API is not available on this domain.', 405);
  }
  return data as T;
}
