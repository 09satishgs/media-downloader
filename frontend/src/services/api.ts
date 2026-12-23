import {
  ActiveTransfersResponse,
  HealthResponse,
  HistoryItem,
  ProwlarrIndexer,
  ProwlarrSearchResult,
  ResolvedMagnetResponse,
} from '../types';

const API_BASE = '/api';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text };
  }

  if (!res.ok) {
    const errObj = (parsed && typeof parsed === 'object' ? parsed : {}) as {
      error?: { message?: string };
      message?: string;
    };
    throw new Error(errObj.error?.message ?? errObj.message ?? `Request failed (${res.status})`);
  }

  if (parsed && typeof parsed === 'object' && 'data' in parsed) {
    return (parsed as { data: T }).data;
  }
  return parsed as T;
}

export const api = {
  getHealth: (): Promise<HealthResponse> => requestJson<HealthResponse>('/health'),

  getIndexers: (): Promise<ProwlarrIndexer[]> =>
    requestJson<ProwlarrIndexer[]>('/prowlarr/indexers'),

  searchProwlarr: (params: {
    q: string;
    indexerIds?: number[];
    categories?: number[];
  }): Promise<ProwlarrSearchResult[]> => {
    const qs = new URLSearchParams();
    qs.set('q', params.q);
    if (params.indexerIds?.length) {
      qs.set('indexerIds', params.indexerIds.join(','));
    }
    if (params.categories?.length) {
      qs.set('categories', params.categories.join(','));
    }
    return requestJson<ProwlarrSearchResult[]>(`/prowlarr/search?${qs.toString()}`);
  },

  getTorrentFileUrl: (downloadUrl: string): string =>
    `${API_BASE}/prowlarr/torrent-file?url=${encodeURIComponent(downloadUrl)}`,

  resolveMagnet: (item: ProwlarrSearchResult): Promise<ResolvedMagnetResponse> =>
    requestJson<ResolvedMagnetResponse>('/prowlarr/resolve-magnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        indexer: item.indexer,
        title: item.title,
        raw: item.raw,
      }),
    }),

  submitHttpsDownload: (payload: {
    url: string;
    subpath?: string;
    filename?: string;
  }): Promise<unknown> =>
    requestJson('/downloads/https', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  submitMagnet: (payload: {
    magnetUri: string;
    subpath?: string;
    expectedSizeBytes?: number;
  }): Promise<unknown> =>
    requestJson('/downloads/magnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  submitTorrentFromUrl: (payload: {
    downloadUrl: string;
    subpath?: string;
    filename?: string;
    expectedSizeBytes?: number;
  }): Promise<unknown> =>
    requestJson('/downloads/torrent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  submitTorrentFile: (payload: { file: File; subpath?: string }): Promise<unknown> => {
    const formData = new FormData();
    formData.append('file', payload.file);
    if (payload.subpath !== undefined) {
      formData.append('subpath', payload.subpath);
    }
    return requestJson('/downloads/torrent', {
      method: 'POST',
      body: formData,
    });
  },

  getActiveTransfers: (): Promise<ActiveTransfersResponse> =>
    requestJson<ActiveTransfersResponse>('/transfers/active'),

  getTransferHistory: (): Promise<HistoryItem[]> =>
    requestJson<HistoryItem[]>('/transfers/history'),

  archiveTransfer: (id: string, type?: 'torrent' | 'https'): Promise<{ id: string; archived: boolean }> =>
    requestJson(`/transfers/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(type ? { type } : {}),
    }),

  archiveBatch: (
    statuses: Array<'completed' | 'failed' | 'cancelled'> = ['completed', 'failed'],
  ): Promise<{ archivedCount: number; archivedIds: string[] }> =>
    requestJson('/transfers/archive-batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statuses }),
    }),

  retryTransfer: (id: string): Promise<unknown> =>
    requestJson(`/transfers/${encodeURIComponent(id)}/retry`, {
      method: 'POST',
    }),

  controlTransfer: (
    id: string,
    action: 'pause' | 'resume' | 'cancel',
    type: 'download' | 'torrent' = 'download',
  ): Promise<unknown> =>
    requestJson(`/transfers/${encodeURIComponent(id)}/${action}?type=${type}`, {
      method: 'POST',
    }),

  getTransfersStreamUrl: (): string => `${API_BASE}/transfers/stream`,
};
