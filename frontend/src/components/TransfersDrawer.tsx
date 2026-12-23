import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Archive,
  CheckCheck,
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

const TERMINAL_STATUSES = new Set<string>(['completed', 'failed', 'cancelled']);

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
  const [archivingBatch, setArchivingBatch] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const refreshTimerRef = useRef<number | null>(null);

  const fetchSnapshot = useCallback(async () => {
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
  }, [open, onNotify]);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current !== null) return;
    refreshTimerRef.current = window.setTimeout(() => {
      refreshTimerRef.current = null;
      fetchSnapshot();
    }, 250);
  }, [fetchSnapshot]);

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
        let found = false;
        setDownloads((prev) => {
          const idx = prev.findIndex((d) => d.id === data.jobId);
          if (idx === -1) {
            return prev;
          }
          found = true;
          const updated = [...prev];
          updated[idx] = { ...updated[idx], ...data };
          return updated;
        });
        if (!found) {
          scheduleRefresh();
        }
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
        if (TERMINAL_STATUSES.has(data.status)) {
          setDownloads((prev) => prev.filter((d) => d.id !== data.jobId));
          scheduleRefresh();
        } else {
          let found = false;
          setDownloads((prev) =>
            prev.map((d) => {
              if (d.id !== data.jobId) return d;
              found = true;
              return {
                ...d,
                status: data.status,
                errorMessage: data.errorMessage ?? d.errorMessage,
              };
            }),
          );
          if (!found) {
            scheduleRefresh();
          }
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
        let found = false;
        setTorrents((prev) => {
          const idx = prev.findIndex((t) => t.id === data.torrentId);
          if (idx === -1) {
            return prev;
          }
          found = true;
          const updated = [...prev];
          updated[idx] = { ...updated[idx], ...data };
          return updated;
        });
        if (!found || data.status === 'downloading_to_local') {
          scheduleRefresh();
        }
      } catch {
        // ignore
      }
    });

    eventSource.addEventListener('torrent.status', () => {
      scheduleRefresh();
    });

    return () => {
      eventSource.close();
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [fetchSnapshot, scheduleRefresh]);

  useEffect(() => {
    if (open) {
      fetchSnapshot();
    }
  }, [open, fetchSnapshot]);

  // Hide torrents from Queue once they have moved to Active Downloads (downloading_to_local with a local job)
  const activeDownloadTorrentIds = useMemo(
    () => new Set(downloads.map((d) => d.torrentId).filter((id): id is string => Boolean(id))),
    [downloads],
  );

  const visibleQueueTorrents = useMemo(
    () =>
      torrents.filter(
        (t) => !(t.status === 'downloading_to_local' && activeDownloadTorrentIds.has(t.id)),
      ),
    [torrents, activeDownloadTorrentIds],
  );

  const activeQueueCount = useMemo(
    () => visibleQueueTorrents.filter((t) => !TERMINAL_STATUSES.has(t.status)).length,
    [visibleQueueTorrents],
  );

  const clearableCount = useMemo(
    () =>
      visibleQueueTorrents.filter((t) => t.status === 'completed' || t.status === 'failed').length,
    [visibleQueueTorrents],
  );

  const totalActiveCount = downloads.length + activeQueueCount;

  useEffect(() => {
    onActiveCountChange?.(totalActiveCount);
  }, [totalActiveCount, onActiveCountChange]);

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

  const handleArchiveSingle = async (id: string) => {
    setBusyIds((prev) => ({ ...prev, [id]: true }));
    try {
      await api.archiveTransfer(id, 'torrent');
      setTorrents((prev) => prev.filter((t) => t.id !== id));
      onNotify('success', 'Transfer archived');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to archive transfer');
    } finally {
      setBusyIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleBatchClear = async () => {
    setArchivingBatch(true);
    try {
      const res = await api.archiveBatch(['completed', 'failed']);
      if (res.archivedCount > 0) {
        const archivedSet = new Set(res.archivedIds);
        setTorrents((prev) => prev.filter((t) => !archivedSet.has(t.id)));
        onNotify('success', `Archived ${res.archivedCount} completed/failed transfer(s)`);
      } else {
        onNotify('info', 'No completed or failed transfers to archive');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to clear transfers');
    } finally {
      setArchivingBatch(false);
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
            <Badge variant="info">{totalActiveCount} active</Badge>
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
              Active Downloads ({downloads.length})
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
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-muted">
                Torrent Queue ({visibleQueueTorrents.length})
              </h3>
              {clearableCount > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  loading={archivingBatch}
                  onClick={handleBatchClear}
                  icon={<CheckCheck className="h-3.5 w-3.5" />}
                  title="Archive all completed and failed downloads"
                >
                  Clear Done ({clearableCount})
                </Button>
              )}
            </div>
            {visibleQueueTorrents.length === 0 ? (
              <p className="text-xs text-gray-muted">No torrent jobs in queue.</p>
            ) : (
              <div className="space-y-2">
                {visibleQueueTorrents.map((t) => {
                  const badge = getTorrentBadge(t.status);
                  const isTerminal = TERMINAL_STATUSES.has(t.status);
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

                      <div className="flex justify-end gap-1.5">
                        {isTerminal ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy}
                            icon={<Archive className="h-3 w-3" />}
                            onClick={() => handleArchiveSingle(t.id)}
                          >
                            Archive
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="danger"
                            loading={busy}
                            icon={<Trash2 className="h-3 w-3" />}
                            onClick={() => handleControl(t.id, 'cancel', 'torrent')}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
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
