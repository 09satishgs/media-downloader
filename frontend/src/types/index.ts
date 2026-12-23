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
  guid?: string | null;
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

export interface ResolvedMagnetResponse {
  magnetUri: string;
  extractor: string;
}

export type DownloadStatus =
  | 'queued'
  | 'active'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type TorrentStatus =
  | 'queued'
  | 'uploading_to_seedr'
  | 'seedr_downloading'
  | 'downloading_to_local'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface ActiveDownloadJob {
  id: string;
  torrentId: string | null;
  type: 'https' | 'torrent_file';
  url: string;
  filename: string | null;
  subpath: string;
  status: DownloadStatus;
  totalBytes: number;
  completedBytes: number;
  progressPercent: number;
  downloadSpeedBytesPerSec: number;
  activeConnections: number;
  etaSeconds: number | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TorrentJob {
  id: string;
  sourceType: 'magnet' | 'torrent_file';
  magnetUri?: string | null;
  name: string;
  subpath: string;
  expectedSizeBytes: number | null;
  resolvedSizeBytes: number | null;
  status: TorrentStatus;
  progressPercent: number;
  seedrDownloadSpeedBytesPerSec: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveTransfersResponse {
  activeDownloads: ActiveDownloadJob[];
  torrents: TorrentJob[];
}

export interface HistoryItem {
  id: string;
  kind: 'torrent' | 'https';
  name: string;
  sourceType: 'magnet' | 'torrent_file' | 'https';
  magnetUri?: string | null;
  url?: string | null;
  filename?: string | null;
  subpath: string;
  sizeBytes: number | null;
  status: string;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt?: string;
  archived: boolean;
  archivedAt: string | null;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  dependencies: {
    prowlarr: { reachable: boolean; error?: string };
    downloadManager: { reachable: boolean; error?: string };
  };
}
