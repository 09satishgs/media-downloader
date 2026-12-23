import { HttpError } from '../utils/errors';

export const SEEDR_LIMIT_BYTES = 5 * 1024 * 1024 * 1024; // 5 GiB

export interface ProwlarrCategory {
  id: number;
  name: string;
}

export interface ProwlarrIndexer {
  id: number;
  name: string;
  categories: ProwlarrCategory[];
}

export interface ProwlarrSearchResult {
  id: string;
  guid: string | null;
  title: string;
  sizeBytes: number;
  seeders: number;
  leechers: number;
  indexer: string;
  indexerId: number;
  magnetUrl: string | null;
  downloadUrl: string | null;
  infoUrl: string | null;
  publishDate: string;
  categories: string[];
  fitsSeedrLimit: boolean;
  raw: Record<string, unknown>;
}

export interface ProwlarrSearchOptions {
  indexerIds?: number[];
  categories?: number[];
}

export type FetchedTorrentResult =
  | {
      kind: 'torrent';
      buffer: Buffer;
      filename: string;
      contentType: string;
    }
  | {
      kind: 'magnet';
      magnetUri: string;
    };

interface RawProwlarrIndexer {
  id: number;
  name: string;
  enable?: boolean;
  capabilities?: {
    categories?: Array<{ id: number; name: string }>;
  };
}

interface RawProwlarrSearchItem {
  guid?: string;
  id?: string | number;
  title?: string;
  size?: number;
  seeders?: number;
  leechers?: number;
  indexer?: string;
  indexerId?: number;
  magnetUrl?: string | null;
  downloadUrl?: string | null;
  infoUrl?: string | null;
  publishDate?: string;
  categories?: Array<{ id?: number; name?: string } | string>;
}

export class ProwlarrClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(baseUrl: string, apiKey: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
  }

  private get headers(): Record<string, string> {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (this.apiKey) {
      h['X-Api-Key'] = this.apiKey;
    }
    return h;
  }

  public async checkHealth(): Promise<{ reachable: boolean; error?: string }> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(`${this.baseUrl}/api/v1/system/status`, {
          headers: this.headers,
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

  public async getIndexers(): Promise<ProwlarrIndexer[]> {
    const res = await fetch(`${this.baseUrl}/api/v1/indexer`, {
      headers: this.headers,
    });

    if (!res.ok) {
      throw new HttpError(
        502,
        'PROWLARR_ERROR',
        `Prowlarr indexer request failed with status ${res.status}`,
      );
    }

    const raw = (await res.json()) as RawProwlarrIndexer[];
    return raw
      .filter((item) => item.enable !== false)
      .map((item) => ({
        id: item.id,
        name: item.name,
        categories: (item.capabilities?.categories ?? []).map((c) => ({
          id: c.id,
          name: c.name,
        })),
      }));
  }

  public async search(
    query: string,
    options: ProwlarrSearchOptions = {},
  ): Promise<ProwlarrSearchResult[]> {
    const params = new URLSearchParams();
    params.set('query', query);
    params.set('type', 'search');

    if (options.indexerIds?.length) {
      for (const id of options.indexerIds) {
        params.append('indexerIds', String(id));
      }
    }

    if (options.categories?.length) {
      for (const cat of options.categories) {
        params.append('categories', String(cat));
      }
    }

    const res = await fetch(`${this.baseUrl}/api/v1/search?${params.toString()}`, {
      headers: this.headers,
    });

    if (!res.ok) {
      throw new HttpError(
        502,
        'PROWLARR_ERROR',
        `Prowlarr search failed with status ${res.status}`,
      );
    }

    const raw = (await res.json()) as RawProwlarrSearchItem[];
    return raw.map((item, idx) => ProwlarrClient.normalizeSearchItem(item, idx));
  }

  public static normalizeSearchItem(
    item: RawProwlarrSearchItem,
    index = 0,
  ): ProwlarrSearchResult {
    const sizeBytes = typeof item.size === 'number' && Number.isFinite(item.size) ? item.size : 0;
    const magnetUrl =
      item.magnetUrl ||
      (item.downloadUrl && item.downloadUrl.startsWith('magnet:') ? item.downloadUrl : null);
    const downloadUrl =
      item.downloadUrl && !item.downloadUrl.startsWith('magnet:') ? item.downloadUrl : null;

    const categories = (item.categories ?? [])
      .map((c) => (typeof c === 'string' ? c : c.name ?? String(c.id ?? '')))
      .filter(Boolean);

    return {
      id: String(item.guid ?? item.id ?? `result-${index}`),
      guid: item.guid ? String(item.guid) : null,
      title: item.title ?? 'Untitled',
      sizeBytes,
      seeders: typeof item.seeders === 'number' ? item.seeders : 0,
      leechers: typeof item.leechers === 'number' ? item.leechers : 0,
      indexer: item.indexer ?? 'Unknown',
      indexerId: typeof item.indexerId === 'number' ? item.indexerId : 0,
      magnetUrl: magnetUrl ?? null,
      downloadUrl: downloadUrl ?? null,
      infoUrl: item.infoUrl ?? null,
      publishDate: item.publishDate ?? new Date(0).toISOString(),
      categories,
      fitsSeedrLimit: sizeBytes <= SEEDR_LIMIT_BYTES,
      raw: item as Record<string, unknown>,
    };
  }

  public async fetchTorrentFile(downloadUrl: string): Promise<FetchedTorrentResult> {
    if (downloadUrl.startsWith('magnet:')) {
      return { kind: 'magnet', magnetUri: downloadUrl };
    }

    const resolvedUrl = downloadUrl.startsWith('/')
      ? `${this.baseUrl}${downloadUrl}`
      : downloadUrl;

    let currentUrl = resolvedUrl;
    const prowlarrOrigin = new URL(this.baseUrl).origin;

    for (let hop = 0; hop < 5; hop++) {
      const targetOrigin = new URL(currentUrl).origin;
      const headers: Record<string, string> = {};
      if (targetOrigin === prowlarrOrigin && this.apiKey) {
        headers['X-Api-Key'] = this.apiKey;
      }

      const res = await fetch(currentUrl, {
        headers,
        redirect: 'manual',
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw new HttpError(502, 'PROWLARR_ERROR', 'Prowlarr returned redirect without Location');
        }
        if (location.startsWith('magnet:')) {
          return { kind: 'magnet', magnetUri: location };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      if (!res.ok) {
        throw new HttpError(
          502,
          'PROWLARR_ERROR',
          `Failed to fetch .torrent from Prowlarr (HTTP ${res.status})`,
        );
      }

      const arrayBuf = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const disposition = res.headers.get('content-disposition') ?? '';
      const filenameMatch = disposition.match(/filename\*?=(?:UTF-8'')?["']?([^"';\n]+)["']?/i);
      const filename = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1].trim())
        : 'download.torrent';

      return {
        kind: 'torrent',
        buffer,
        filename: filename.endsWith('.torrent') ? filename : `${filename}.torrent`,
        contentType: res.headers.get('content-type') || 'application/x-bittorrent',
      };
    }

    throw new HttpError(502, 'PROWLARR_ERROR', 'Too many redirects fetching .torrent file');
  }
}
