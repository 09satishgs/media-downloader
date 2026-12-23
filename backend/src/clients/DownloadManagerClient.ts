import { Request, Response } from 'express';
import { HttpError } from '../utils/errors';

export interface SubmitHttpsInput {
  url: string;
  subpath?: string;
  filename?: string;
}

export interface SubmitMagnetInput {
  magnetUri: string;
  subpath?: string;
  expectedSizeBytes?: number;
}

export interface SubmitTorrentFileInput {
  buffer: Buffer;
  filename: string;
  subpath?: string;
}

export interface UpstreamDownloadJob {
  id: string;
  torrentId: string | null;
  type: 'https' | 'torrent_file';
  url: string;
  filename: string | null;
  subpath: string;
  status: string;
  totalBytes: number;
  completedBytes: number;
  progressPercent?: number;
  downloadSpeedBytesPerSec: number;
  activeConnections: number;
  etaSeconds: number | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpstreamTorrentJob {
  id: string;
  sourceType: 'magnet' | 'torrent_file';
  magnetUri?: string | null;
  torrentFilename?: string | null;
  torrentFileBase64?: string | null;
  name: string;
  subpath: string;
  expectedSizeBytes: number | null;
  resolvedSizeBytes: number | null;
  status: string;
  progressPercent: number;
  seedrDownloadSpeedBytesPerSec: number;
  localDownloadJobIds?: string[];
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export type DownloadControlAction = 'pause' | 'resume' | 'cancel';

export class DownloadManagerClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  private async requestJson<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, init);
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { message: text };
    }

    if (!res.ok) {
      const errObj = (parsed && typeof parsed === 'object' ? parsed : {}) as {
        error?: { code?: string; message?: string };
        message?: string;
      };
      const message =
        errObj.error?.message ??
        errObj.message ??
        `Download manager responded with HTTP ${res.status}`;
      const code = errObj.error?.code ?? 'DOWNLOAD_MANAGER_ERROR';
      throw new HttpError(res.status, code, message, parsed);
    }

    const envelope = parsed as { data?: T } | T;
    if (envelope && typeof envelope === 'object' && 'data' in envelope) {
      return (envelope as { data: T }).data;
    }
    return envelope as T;
  }

  public async checkHealth(): Promise<{ reachable: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(`${this.baseUrl}/health`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          return { reachable: false, error: `HTTP ${res.status}` };
        }
        return { reachable: true };
      } finally {
        clearTimeout(timeout);
      }
    } catch (err) {
      return {
        reachable: false,
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  }

  public async submitHttpsDownload(input: SubmitHttpsInput): Promise<unknown> {
    return this.requestJson('/downloads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  public async submitMagnet(input: SubmitMagnetInput): Promise<unknown> {
    return this.requestJson('/torrents/magnet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  }

  public async submitTorrentFile(input: SubmitTorrentFileInput): Promise<unknown> {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(input.buffer)], {
      type: 'application/x-bittorrent',
    });
    formData.append('file', blob, input.filename || 'upload.torrent');
    if (input.subpath !== undefined) {
      formData.append('subpath', input.subpath);
    }

    return this.requestJson('/torrents/file', {
      method: 'POST',
      body: formData,
    });
  }

  public async getActiveDownloads(): Promise<UpstreamDownloadJob[]> {
    return this.requestJson<UpstreamDownloadJob[]>('/downloads/active');
  }

  public async getDownloads(params?: {
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<UpstreamDownloadJob[]> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.requestJson<UpstreamDownloadJob[]>(`/downloads${suffix}`);
  }

  public async getDownload(id: string): Promise<UpstreamDownloadJob> {
    return this.requestJson<UpstreamDownloadJob>(`/downloads/${encodeURIComponent(id)}`);
  }

  public async getTorrents(params?: {
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<UpstreamTorrentJob[]> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.offset !== undefined) qs.set('offset', String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.requestJson<UpstreamTorrentJob[]>(`/torrents${suffix}`);
  }

  public async getTorrent(id: string): Promise<UpstreamTorrentJob> {
    return this.requestJson<UpstreamTorrentJob>(`/torrents/${encodeURIComponent(id)}`);
  }

  public async controlDownload(id: string, action: DownloadControlAction): Promise<unknown> {
    return this.requestJson(`/downloads/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
    });
  }

  public async cancelTorrent(id: string): Promise<unknown> {
    return this.requestJson(`/torrents/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    });
  }

  public async pipeProgressStream(req: Request, res: Response): Promise<void> {
    const controller = new AbortController();
    req.on('close', () => {
      controller.abort();
    });

    const upstream = await fetch(`${this.baseUrl}/downloads/stream`, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    });

    if (!upstream.ok || !upstream.body) {
      throw new HttpError(
        502,
        'DOWNLOAD_MANAGER_STREAM_ERROR',
        `Failed to connect to download manager SSE stream (HTTP ${upstream.status})`,
      );
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          res.write(decoder.decode(value, { stream: true }));
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        throw err;
      }
    } finally {
      reader.releaseLock();
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
