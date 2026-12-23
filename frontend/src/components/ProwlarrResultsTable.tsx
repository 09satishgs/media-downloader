import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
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
import { EmptyState } from './ui/EmptyState';

export type SearchSortField = 'seeders' | 'sizeBytes' | 'publishDate' | 'title' | 'indexer';
export type SortDirection = 'asc' | 'desc';

export interface ProwlarrResultsTableProps {
  results: ProwlarrSearchResult[];
  downloadingIds: Record<string, boolean>;
  copyingIds: Record<string, boolean>;
  disabledDownloadReason?: string;
  sortField: SearchSortField;
  sortDirection: SortDirection;
  onSortChange: (field: SearchSortField) => void;
  onDownload: (item: ProwlarrSearchResult) => void;
  onCopyMagnet: (item: ProwlarrSearchResult) => void;
}

export const ProwlarrResultsTable: React.FC<ProwlarrResultsTableProps> = ({
  results,
  downloadingIds,
  copyingIds,
  disabledDownloadReason,
  sortField,
  sortDirection,
  onSortChange,
  onDownload,
  onCopyMagnet,
}) => {
  const renderSortIcon = (field: SearchSortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3 w-3 opacity-50" />;
    }
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-white" />
    ) : (
      <ArrowDown className="h-3 w-3 text-white" />
    );
  };

  const renderSortableHeader = (
    field: SearchSortField,
    label: string,
    align: 'left' | 'center' = 'left',
  ) => (
    <button
      type="button"
      onClick={() => onSortChange(field)}
      className={`inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer ${
        sortField === field ? 'text-white' : ''
      } ${align === 'center' ? 'justify-center' : ''}`}
    >
      <span>{label}</span>
      {renderSortIcon(field)}
    </button>
  );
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
    <div className="w-full overflow-x-auto border border-gray-border rounded-md bg-slate-dark">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-gray-border bg-slate-surface text-[11px] font-semibold uppercase tracking-wider text-gray-muted">
            <th className="py-2 px-3 w-full">{renderSortableHeader('title', 'Title')}</th>
            <th className="py-2 px-2.5 whitespace-nowrap">{renderSortableHeader('indexer', 'Indexer')}</th>
            <th className="py-2 px-2.5 whitespace-nowrap">{renderSortableHeader('sizeBytes', 'Size')}</th>
            <th className="py-2 px-2.5 whitespace-nowrap text-center">
              {renderSortableHeader('seeders', 'S / L', 'center')}
            </th>
            <th className="py-2 px-2.5 whitespace-nowrap">
              {renderSortableHeader('publishDate', 'Published')}
            </th>
            <th className="py-2 px-3 text-right whitespace-nowrap">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-border/60 text-xs">
          {results.map((item) => {
            const isDownloading = Boolean(downloadingIds[item.id]);
            const isCopying = Boolean(copyingIds[item.id]);
            const hasSource = Boolean(
              item.magnetUrl || item.downloadUrl || item.guid || item.raw,
            );
            const canSubmit = item.fitsSeedrLimit && hasSource;

            return (
              <tr
                key={item.id}
                className="hover:bg-gray-hover transition-colors"
              >
                <td className="py-2 px-3">
                  <div className="flex items-start gap-1.5">
                    <span
                      className="font-medium text-white line-clamp-2 break-words"
                      title={item.title}
                    >
                      {item.title}
                    </span>
                    {item.infoUrl && (
                      <a
                        href={item.infoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-gray-muted hover:text-white shrink-0 mt-0.5"
                        title="View release info"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  {item.categories.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {item.categories.slice(0, 3).map((cat) => (
                        <span
                          key={cat}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-slate-surface border border-gray-border text-gray-muted"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </td>

                <td className="py-2 px-2.5 whitespace-nowrap">
                  <Badge variant="neutral">{item.indexer}</Badge>
                </td>

                <td className="py-2 px-2.5 whitespace-nowrap font-mono text-[11px] text-white">
                  <div className="flex items-center gap-1.5">
                    <span>{formatBytes(item.sizeBytes)}</span>
                    {!item.fitsSeedrLimit && (
                      <Badge variant="warning">
                        <AlertTriangle className="h-3 w-3" />
                        &gt; 5 GB
                      </Badge>
                    )}
                  </div>
                </td>

                <td className="py-2 px-2.5 whitespace-nowrap text-center font-mono text-[11px]">
                  <span className="text-success font-semibold">{item.seeders}</span>
                  <span className="text-gray-border mx-1">/</span>
                  <span className="text-danger-text">{item.leechers}</span>
                </td>

                <td className="py-2 px-2.5 whitespace-nowrap text-[11px] text-gray-muted">
                  {formatDate(item.publishDate)}
                </td>

                <td className="py-2 px-3 whitespace-nowrap text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded bg-slate-surface text-white hover:bg-gray-hover border border-gray-border transition-colors"
                            title="Download .torrent file"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            Get .torrent
                          </a>
                        )}
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
