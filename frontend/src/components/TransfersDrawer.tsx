import React, { useEffect, useState } from 'react';
import {
  Activity,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../services/api';
import { ActiveDownloadJob, TorrentJob, TorrentStatus } from '../types';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';
import { Badge, BadgeVariant } from './ui/Badge';
import { Button } from './ui/Button';
import { EmptyState } from './ui/EmptyState';
import { ProgressBar } from './ui/ProgressBar';

export interface TransfersDrawerProps {
  open: boolean;
  onClose: () => void;
  onActiveCountChange?: (count: number) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const TORRENT_STATUS_BADGE: Record<TorrentStatus, { label: string; variant: BadgeVariant }> = {
  queued: { label: 'Queued', variant: 'neutral' },
  uploading_to_seedr: { label: 'Uploading', variant: 'info' },
  seedr_downloading: { label: 'Seedr Cloud', variant: 'info' },
  downloading_to_local: { label: 'Downloading', variant: 'info' },
  completed: { label: 'Completed', variant: 'success' },
  failed: { label: 'Failed', variant: 'danger' },
  cancelled: { label: 'Cancelled', variant: 'neutral' },
};

function getTorrentBadge(status: TorrentStatus): { label: string; variant: BadgeVariant } {
  return TORRENT_STATUS_BADGE[status] ?? { label: status, variant: 'neutral' };
}

export const TransfersDrawer: React.FC<TransfersDrawerProps> = ({
  open,
  onClose,
  onActiveCountChange,
  onNotify,
}) => {
  const [downloads, setDownloads] = useState<ActiveDownloadJob[]>([]);
  const [torrents, setTorrents] = useState<TorrentJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});

  const fetchSnapshot = async () => {
    setLoading(true);
    try {
      const data = await api.getActiveTransfers();
      setDownloads(data.activeDownloads ?? []);
      setTorrents(data.torrents ?? []);
    } catch (err) {
      if (open) {
        onNotify('error', err instanceof Error ? err.message : 'Failed to load transfers');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSnapshot();

    const eventSource = new EventSource(api.getTransfersStreamUrl());

    eventSource.addEventListener('snapshot', (e) => {
      try {
        const payload = JSON.parse((e as MessageEvent).data) as {
          activeDownloads?: ActiveDownloadJob[];
        };
        if (payload.activeDownloads) {
          setDownloads(payload.activeDownloads);
        }
      } catch {
        // ignore malformed event
      }
    });

    eventSource.addEventListener('download.progress', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as Partial<ActiveDownloadJob> & {
          jobId: string;
        };
        setDownloads((prev) => {
          const idx = prev.findIndex((d) => d.id === data.jobId);
          if (idx === -1) {
            fetchSnapshot();
            return prev;
          }
          const updated = [...prev];
          updated[idx] = { ...updated[idx], ...data };
          return updated;
        });
      } catch {
        // ignore
      }
    });

    eventSource.addEventListener('download.status', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          jobId: string;
          status: ActiveDownloadJob['status'];
          errorMessage?: string | null;
        };
        if (['completed', 'failed', 'cancelled'].includes(data.status)) {
          setDownloads((prev) => prev.filter((d) => d.id !== data.jobId));
        } else {
          setDownloads((prev) =>
            prev.map((d) =>
              d.id === data.jobId
                ? { ...d, status: data.status, errorMessage: data.errorMessage ?? d.errorMessage }
                : d,
            ),
          );
        }
      } catch {
        // ignore
      }
    });

    eventSource.addEventListener('torrent.progress', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as Partial<TorrentJob> & {
          torrentId: string;
        };
        setTorrents((prev) => {
          const idx = prev.findIndex((t) => t.id === data.torrentId);
          if (idx === -1) {
            fetchSnapshot();
            return prev;
          }
          const updated = [...prev];
          updated[idx] = { ...updated[idx], ...data };
          return updated;
        });
      } catch {
        // ignore
      }
    });

    eventSource.addEventListener('torrent.status', () => {
      fetchSnapshot();
    });

    return () => {
      eventSource.close();
    };
  }, []);

  useEffect(() => {
    if (open) {
      fetchSnapshot();
    }
  }, [open]);

  const activeTorrents = torrents.filter(
    (t) => !['completed', 'failed', 'cancelled'].includes(t.status),
  );

  useEffect(() => {
    onActiveCountChange?.(downloads.length + activeTorrents.length);
  }, [downloads.length, activeTorrents.length, onActiveCountChange]);

  const handleControl = async (
    id: string,
    action: 'pause' | 'resume' | 'cancel',
    type: 'download' | 'torrent' = 'download',
  ) => {
    setBusyIds((prev) => ({ ...prev, [id]: true }));
    try {
      await api.controlTransfer(id, action, type);
      await fetchSnapshot();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : `Failed to ${action} transfer`);
    } finally {
      setBusyIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="fixed inset-0 bg-pure-black/75 transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-50 w-full max-w-md bg-slate-dark border-l border-gray-border h-full flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-gray-border bg-slate-surface">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-white" />
            <h2 className="text-sm font-semibold text-white">Active Transfers</h2>
            <Badge variant="info">{downloads.length + activeTorrents.length} active</Badge>
          </div>
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              onClick={fetchSnapshot}
              loading={loading}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
              title="Refresh transfers"
            >
              Refresh
            </Button>
            <button
              onClick={onClose}
              className="p-1 rounded text-gray-muted hover:text-white hover:bg-gray-hover transition-colors cursor-pointer"
              aria-label="Close transfers drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-4">
          {/* HTTPS / Local Aria2 Downloads */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-muted">
              Direct &amp; Local Downloads ({downloads.length})
            </h3>
            {downloads.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-4 w-4" />}
                title="No active local downloads"
                description="Submitted HTTP/HTTPS or resolved torrent files will appear here."
              />
            ) : (
              <div className="space-y-2">
                {downloads.map((job) => {
                  const busy = Boolean(busyIds[job.id]);
                  const isPaused = job.status === 'paused';
                  return (
                    <div
                      key={job.id}
                      className="p-2.5 rounded-md bg-slate-surface border border-gray-border space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className="text-xs font-medium text-white truncate"
                            title={job.filename ?? job.url}
                          >
                            {job.filename ?? job.url}
                          </p>
                          <p className="text-[11px] font-mono text-gray-muted truncate mt-0.5">
                            /{job.subpath || ''}
                          </p>
                        </div>
                        <Badge variant={isPaused ? 'warning' : 'info'}>{job.status}</Badge>
                      </div>

                      <ProgressBar
                        percent={job.progressPercent}
                        variant={isPaused ? 'warning' : 'primary'}
                      />

                      <div className="flex items-center justify-between text-[11px] text-gray-muted font-mono">
                        <span>
                          {formatBytes(job.completedBytes)} / {formatBytes(job.totalBytes)} (
                          {job.progressPercent.toFixed(1)}%)
                        </span>
                        <span>
                          {formatSpeed(job.downloadSpeedBytesPerSec)} · ETA{' '}
                          {formatEta(job.etaSeconds)}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 pt-0.5">
                        {isPaused ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy}
                            icon={<Play className="h-3 w-3" />}
                            onClick={() => handleControl(job.id, 'resume', 'download')}
                          >
                            Resume
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy}
                            icon={<Pause className="h-3 w-3" />}
                            onClick={() => handleControl(job.id, 'pause', 'download')}
                          >
                            Pause
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="danger"
                          loading={busy}
                          icon={<Trash2 className="h-3 w-3" />}
                          onClick={() => handleControl(job.id, 'cancel', 'download')}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Seedr Torrent Queue */}
          <section className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-muted">
              Torrent Queue ({torrents.length})
            </h3>
            {torrents.length === 0 ? (
              <p className="text-xs text-gray-muted">No torrent jobs recorded.</p>
            ) : (
              <div className="space-y-2">
                {torrents.slice(0, 20).map((t) => {
                  const badge = getTorrentBadge(t.status);
                  const isTerminal = ['completed', 'failed', 'cancelled'].includes(t.status);
                  const busy = Boolean(busyIds[t.id]);
                  return (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-md bg-slate-surface border border-gray-border space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate" title={t.name}>
                            {t.name}
                          </p>
                          <p className="text-[11px] font-mono text-gray-muted mt-0.5">
                            /{t.subpath || ''} ·{' '}
                            {formatBytes(t.resolvedSizeBytes ?? t.expectedSizeBytes)}
                          </p>
                        </div>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                      </div>

                      {!isTerminal && (
                        <>
                          <ProgressBar
                            percent={t.progressPercent}
                            variant={t.status === 'failed' ? 'danger' : 'primary'}
                          />
                          <div className="flex items-center justify-between text-[11px] text-gray-muted font-mono">
                            <span>{t.progressPercent.toFixed(1)}%</span>
                            <span>{formatSpeed(t.seedrDownloadSpeedBytesPerSec)}</span>
                          </div>
                        </>
                      )}

                      {t.errorMessage && (
                        <p className="text-[11px] text-danger-text break-words">{t.errorMessage}</p>
                      )}

                      {!isTerminal && (
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            variant="danger"
                            loading={busy}
                            icon={<Trash2 className="h-3 w-3" />}
                            onClick={() => handleControl(t.id, 'cancel', 'torrent')}
                          >
                            Cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
};
