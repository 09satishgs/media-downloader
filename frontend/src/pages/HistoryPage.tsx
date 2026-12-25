import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCheck,
  History as HistoryIcon,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { Badge, BadgeVariant } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import { HistoryItem } from '../types';
import { formatBytes, formatDate } from '../utils/format';

export interface HistoryPageProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onJobSubmitted: () => void;
}

type FilterMode = 'all' | 'completed' | 'failed' | 'cancelled' | 'archived';

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled']);

function getStatusBadgeVariant(status: string): BadgeVariant {
  if (status === 'completed') return 'success';
  if (status === 'failed') return 'danger';
  if (status === 'cancelled') return 'neutral';
  return 'info';
}

function getSourceLabel(sourceType: HistoryItem['sourceType']): string {
  if (sourceType === 'magnet') return 'Magnet';
  if (sourceType === 'torrent_file') return '.torrent';
  return 'HTTPS';
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onNotify, onJobSubmitted }) => {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [search, setSearch] = useState('');
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [archivingBatch, setArchivingBatch] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getTransferHistory();
      setItems(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load download history');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const unarchivedClearableCount = useMemo(
    () =>
      items.filter((i) => !i.archived && (i.status === 'completed' || i.status === 'failed'))
        .length,
    [items],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === 'archived' && !item.archived) return false;
      if (
        filterMode !== 'all' &&
        filterMode !== 'archived' &&
        item.status !== filterMode
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.subpath.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, search]);

  const handleRetry = async (item: HistoryItem) => {
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      await api.retryTransfer(item.id);
      onNotify('success', `Re-queued "${item.name}" to /${item.subpath || ''}`);
      onJobSubmitted();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to retry download');
    } finally {
      setBusyIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleArchive = async (item: HistoryItem) => {
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      await api.archiveTransfer(item.id, item.kind);
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? { ...i, archived: true, archivedAt: new Date().toISOString() }
            : i,
        ),
      );
      onNotify('success', `Archived "${item.name}"`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to archive transfer');
    } finally {
      setBusyIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleBatchClear = async () => {
    setArchivingBatch(true);
    try {
      const res = await api.archiveBatch(['completed', 'failed']);
      if (res.archivedCount > 0) {
        const archivedSet = new Set(res.archivedIds);
        const now = new Date().toISOString();
        setItems((prev) =>
          prev.map((i) =>
            archivedSet.has(i.id) ? { ...i, archived: true, archivedAt: now } : i,
          ),
        );
        onNotify('success', `Archived ${res.archivedCount} completed/failed download(s)`);
      } else {
        onNotify('info', 'No unarchived completed or failed downloads');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to batch archive');
    } finally {
      setArchivingBatch(false);
    }
  };

  const filters: Array<{ key: FilterMode; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'completed', label: 'Completed' },
    { key: 'failed', label: 'Failed' },
    { key: 'cancelled', label: 'Cancelled' },
    { key: 'archived', label: 'Archived' },
  ];

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-base font-bold text-white tracking-tight">Download History</h1>
        <div className="flex items-center gap-2">
          {unarchivedClearableCount > 0 && (
            <Button
              size="md"
              variant="secondary"
              loading={archivingBatch}
              onClick={handleBatchClear}
              icon={<CheckCheck className="h-4 w-4" />}
            >
              Archive Done ({unarchivedClearableCount})
            </Button>
          )}
          <Button
            size="md"
            variant="secondary"
            loading={loading}
            onClick={loadHistory}
            icon={<RefreshCw className="h-4 w-4" />}
          >
            Refresh
          </Button>
        </div>
      </div>

      <Card padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {filters.map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilterMode(f.key)}
                className={`px-3 py-1 text-xs font-medium rounded border transition-colors cursor-pointer ${
                  filterMode === f.key
                    ? 'bg-white text-bg-black border-white font-semibold'
                    : 'bg-slate-surface border-gray-border text-gray-muted hover:bg-gray-hover hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="w-full sm:w-72">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter history by name or subpath..."
              leftIcon={<Search className="h-3.5 w-3.5" />}
            />
          </div>
        </div>
      </Card>

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center py-10 text-gray-muted gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-white" />
          <span className="text-xs">Loading download history...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-5 w-5" />}
          title="No history items found"
          description="Completed, failed, cancelled, and archived downloads will appear here."
        />
      ) : (
        <div className="w-full overflow-x-auto border border-gray-border rounded-md bg-slate-dark">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gray-border bg-slate-surface text-[11px] font-semibold uppercase tracking-wider text-gray-muted">
                <th className="py-2.5 px-4 w-full">Name</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Subpath</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Size</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-border/60 text-xs">
              {filteredItems.map((item) => {
                const busy = Boolean(busyIds[item.id]);
                const canArchive = !item.archived && TERMINAL_STATUSES.has(item.status);
                const canRetry =
                  item.sourceType === 'https' ||
                  (item.sourceType === 'magnet' && Boolean(item.magnetUri)) ||
                  item.sourceType === 'torrent_file';

                return (
                  <tr key={item.id} className="hover:bg-gray-hover transition-colors">
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-white line-clamp-2 break-words" title={item.name}>
                        {item.name}
                      </p>
                      {item.errorMessage && (
                        <p className="text-[11px] text-danger-text mt-0.5 break-words">
                          {item.errorMessage}
                        </p>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <Badge variant="neutral">{getSourceLabel(item.sourceType)}</Badge>
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-gray-muted">
                      /{item.subpath || ''}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap font-mono text-[11px] text-white">
                      {formatBytes(item.sizeBytes)}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-1">
                        <Badge variant={getStatusBadgeVariant(item.status)}>
                          {item.status}
                        </Badge>
                        {item.archived && <Badge variant="neutral">Archived</Badge>}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-gray-muted">
                      {formatDate(item.createdAt)}
                    </td>

                    <td className="py-2.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canRetry && (
                          <Button
                            size="sm"
                            variant="primary"
                            loading={busy}
                            onClick={() => handleRetry(item)}
                            icon={<RotateCcw className="h-3.5 w-3.5" />}
                            title="Re-queue as a fresh download"
                          >
                            Retry
                          </Button>
                        )}
                        {canArchive && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy}
                            onClick={() => handleArchive(item)}
                            icon={<Archive className="h-3.5 w-3.5" />}
                            title="Archive from active queue"
                          >
                            Archive
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
