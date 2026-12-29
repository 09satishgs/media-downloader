import React from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  SearchX,
} from 'lucide-react';
import { api } from '../services/api';
import { ProwlarrSearchResult } from '../types';
import { formatBytes, formatDate } from '../utils/format';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { EmptyState } from './ui/EmptyState';

export type SearchSortField = 'seeders' | 'sizeBytes' | 'publishDate' | 'title' | 'indexer';
export type SortDirection = 'asc' | 'desc';

export interface ProwlarrResultsTableProps {
  results: ProwlarrSearchResult[];
  downloadingIds: Record<string, boolean>;
  copyingIds: Record<string, boolean>;
  disabledDownloadReason?: string;
  sortField?: SearchSortField;
  sortDirection?: SortDirection;
  onSortChange?: (field: SearchSortField) => void;
  onDownload: (item: ProwlarrSearchResult) => void;
  onCopyMagnet: (item: ProwlarrSearchResult) => void;
}

export const ProwlarrResultsTable: React.FC<ProwlarrResultsTableProps> = ({
  results,
  downloadingIds,
  copyingIds,
  disabledDownloadReason,
  onDownload,
  onCopyMagnet,
}) => {
  if (results.length === 0) {
    return (
      <EmptyState
        icon={<SearchX className="h-5 w-5" />}
        title="No results found"
        description="Try adjusting your search query or selecting different indexers."
      />
    );
  }

  return (
    <div className="w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {results.map((item, idx) => {
        const isDownloading = Boolean(downloadingIds[item.id]);
        const isCopying = Boolean(copyingIds[item.id]);
        const hasSource = Boolean(
          item.magnetUrl || item.downloadUrl || item.guid || item.raw,
        );
        const canSubmit = item.fitsSeedrLimit && hasSource;

        return (
          <Card
            key={item.id}
            padding="md"
            className="min-w-0 flex flex-col justify-between gap-3 hover:border-gray-muted/70 transition-colors"
          >
            <div className="space-y-2.5">
              {/* Card Header: Numbering + Indexer + External Link */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-surface border border-gray-border font-mono text-xs font-bold text-white shrink-0">
                    #{idx + 1}
                  </span>
                  <Badge variant="neutral">{item.indexer}</Badge>
                </div>

                {item.infoUrl && (
                  <a
                    href={item.infoUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="p-1 rounded text-gray-muted hover:text-white hover:bg-gray-hover transition-colors shrink-0"
                    title="View release info"
                    aria-label="View release info"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              {/* Title */}
              <h3
                className="text-sm font-semibold text-white line-clamp-2 break-words leading-snug"
                title={item.title}
              >
                {item.title}
              </h3>

              {/* Categories */}
              {item.categories.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.categories.slice(0, 3).map((cat) => (
                    <span
                      key={cat}
                      className="text-[11px] px-2 py-0.5 rounded bg-slate-surface border border-gray-border text-gray-muted"
                    >
                      {cat}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-1">
              {/* Metadata: Size, Seeders/Leechers, Published Date */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono bg-bg-black/60 border border-gray-border rounded px-3 py-2">
                <div className="flex items-center gap-1.5 text-white">
                  <span>{formatBytes(item.sizeBytes)}</span>
                  {!item.fitsSeedrLimit && (
                    <Badge variant="warning">
                      <AlertTriangle className="h-3 w-3" />
                      &gt; 5 GB
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span>
                    <span className="text-success font-semibold">{item.seeders}</span>
                    <span className="text-gray-border mx-1">/</span>
                    <span className="text-danger-text">{item.leechers}</span>
                  </span>
                  <span className="text-[11px] font-sans text-gray-muted">
                    {formatDate(item.publishDate)}
                  </span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-gray-border">
                {item.fitsSeedrLimit ? (
                  <>
                    {hasSource && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isCopying}
                        icon={<Copy className="h-3.5 w-3.5" />}
                        onClick={() => onCopyMagnet(item)}
                        title="Resolve & Copy Magnet URI"
                      >
                        Copy
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      loading={isDownloading}
                      disabled={!canSubmit || Boolean(disabledDownloadReason)}
                      title={disabledDownloadReason || 'Send to Media Download Manager'}
                      icon={<Download className="h-3.5 w-3.5" />}
                      onClick={() => onDownload(item)}
                    >
                      Download
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled
                      title="Exceeds 5 GB Seedr free-tier limit"
                      icon={<Download className="h-3.5 w-3.5" />}
                    >
                      Download
                    </Button>
                    {hasSource && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={isCopying}
                        icon={<Copy className="h-3.5 w-3.5" />}
                        onClick={() => onCopyMagnet(item)}
                        title="Resolve & Copy Magnet URI"
                      >
                        Copy Magnet
                      </Button>
                    )}
                    {item.downloadUrl && (
                      <a
                        href={api.getTorrentFileUrl(item.downloadUrl)}
                        download
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-slate-surface text-white hover:bg-gray-hover border border-gray-border transition-colors"
                        title="Download .torrent file"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        Get .torrent
                      </a>
                    )}
                  </>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
};
