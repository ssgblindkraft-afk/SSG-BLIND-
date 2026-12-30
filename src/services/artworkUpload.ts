import { getStoredSessionEnvelope, resolveApiUrl } from '../api';
import type { OrderArtworkFileRecord } from '../types';
import { saveOrDownloadBlob } from '../utils/nativeFiles';

function buildAuthHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    const env = getStoredSessionEnvelope();
    if (env) {
      headers['X-SSG-Session'] = env;
    }
  }
  return headers;
}

export async function uploadOrderArtworkFile(
  orderId: string,
  file: File,
  token?: string | null
): Promise<OrderArtworkFileRecord> {
  const headers: Record<string, string> = {
    ...buildAuthHeaders(token),
    'Content-Type': file.type || 'application/octet-stream',
    'X-File-Name': encodeURIComponent(file.name || 'artwork.bin'),
  };

  const res = await fetch(
    resolveApiUrl(`/api/orders/${encodeURIComponent(orderId)}/artwork-files`),
    {
      method: 'POST',
      headers,
      body: file,
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    file?: OrderArtworkFileRecord;
    error?: string;
  };
  if (!res.ok || !data.file) {
    throw new Error(data.error || `Upload failed (${res.status}).`);
  }
  return data.file;
}

export async function fetchOrderArtworkFiles(
  orderId: string,
  token?: string | null
): Promise<OrderArtworkFileRecord[]> {
  try {
    const res = await fetch(
      resolveApiUrl(`/api/orders/${encodeURIComponent(orderId)}/artwork-files`),
      {
        method: 'GET',
        headers: buildAuthHeaders(token),
      }
    );
    if (!res.ok) return [];
    const data = (await res.json().catch(() => ({}))) as {
      files?: OrderArtworkFileRecord[];
    };
    return Array.isArray(data.files) ? data.files : [];
  } catch {
    return [];
  }
}

export async function downloadOrderArtworkFile(
  fileRecord: OrderArtworkFileRecord,
  token?: string | null
): Promise<void> {
  const res = await fetch(resolveApiUrl(fileRecord.downloadUrl), {
    method: 'GET',
    headers: buildAuthHeaders(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not download artwork file.');
  }
  const blob = await res.blob();
  const safeName = fileRecord.fileName || `artwork.${fileRecord.ext}`;
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } catch {
    await saveOrDownloadBlob(blob, safeName, fileRecord.mime);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

export async function compressOrderArtworkFileNow(
  orderId: string,
  fileId: string,
  token?: string | null
): Promise<OrderArtworkFileRecord> {
  const res = await fetch(
    resolveApiUrl(
      `/api/admin/orders/${encodeURIComponent(orderId)}/artwork-files/${encodeURIComponent(fileId)}/compress`
    ),
    {
      method: 'POST',
      headers: buildAuthHeaders(token),
    }
  );
  const data = (await res.json().catch(() => ({}))) as {
    file?: OrderArtworkFileRecord;
    error?: string;
  };
  if (!res.ok || !data.file) {
    throw new Error(data.error || 'Compression failed.');
  }
  return data.file;
}

export async function deleteOrderArtworkFile(
  orderId: string,
  fileId: string,
  token?: string | null
): Promise<void> {
  const res = await fetch(
    resolveApiUrl(
      `/api/orders/${encodeURIComponent(orderId)}/artwork-files/${encodeURIComponent(fileId)}`
    ),
    {
      method: 'DELETE',
      headers: buildAuthHeaders(token),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Could not delete artwork file.');
  }
}
