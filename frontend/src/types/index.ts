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

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  dependencies: {
    prowlarr: { reachable: boolean; error?: string };
    downloadManager: { reachable: boolean; error?: string };
  };
}
