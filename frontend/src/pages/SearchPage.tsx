import React, { useEffect, useState } from 'react';
import { Filter, Loader2, Search } from 'lucide-react';
import { ProwlarrResultsTable } from '../components/ProwlarrResultsTable';
import { SubpathSelector } from '../components/SubpathSelector';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import { ProwlarrIndexer, ProwlarrSearchResult } from '../types';
import { validateSubpath } from '../utils/format';

export interface SearchPageProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onJobSubmitted: () => void;
}

export const SearchPage: React.FC<SearchPageProps> = ({ onNotify, onJobSubmitted }) => {
  const [query, setQuery] = useState('');
  const [indexers, setIndexers] = useState<ProwlarrIndexer[]>([]);
  const [selectedIndexerId, setSelectedIndexerId] = useState<string>('all');
  const [subpath, setSubpath] = useState('movies/');
  const [results, setResults] = useState<ProwlarrSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .getIndexers()
      .then((list) => setIndexers(list))
      .catch(() => {
        // Indexers are optional; health indicator will show if Prowlarr is down
      });
  }, []);

  const subpathCheck = validateSubpath(subpath);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      onNotify('info', 'Enter a search query first');
      return;
    }

    setSearching(true);
    try {
      const indexerIds =
        selectedIndexerId !== 'all' ? [Number(selectedIndexerId)] : undefined;
      const data = await api.searchProwlarr({ q: trimmed, indexerIds });
      setResults(data);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Prowlarr search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleDownload = async (item: ProwlarrSearchResult) => {
    if (!subpathCheck.valid) {
      onNotify('error', subpathCheck.error ?? 'Invalid subpath');
      return;
    }

    setDownloadingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      if (item.magnetUrl) {
        await api.submitMagnet({
          magnetUri: item.magnetUrl,
          subpath: subpathCheck.normalized,
          expectedSizeBytes: item.sizeBytes,
        });
      } else if (item.downloadUrl) {
        await api.submitTorrentFromUrl({
          downloadUrl: item.downloadUrl,
          subpath: subpathCheck.normalized,
          expectedSizeBytes: item.sizeBytes,
        });
      } else {
        throw new Error('Result has neither magnetUrl nor downloadUrl');
      }

      onNotify('success', `Queued "${item.title}" to /${subpathCheck.normalized}`);
      onJobSubmitted();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to queue download');
    } finally {
      setDownloadingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleCopyMagnet = async (magnetUri: string) => {
    try {
      await navigator.clipboard.writeText(magnetUri);
      onNotify('success', 'Magnet URI copied to clipboard');
    } catch {
      onNotify('error', 'Could not copy magnet URI to clipboard');
    }
  };

  return (
    <div className="w-full space-y-3">
      <Card padding="sm">
        <form onSubmit={handleSearch} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
            <div className="md:col-span-7">
              <Input
                label="Search Prowlarr Indexers"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Dune Part Two 1080p, Ubuntu 24.04..."
                leftIcon={<Search className="h-3.5 w-3.5" />}
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="indexer-select"
                className="block text-[11px] font-medium text-gray-muted mb-1"
              >
                Indexer
              </label>
              <div className="relative">
                <Filter className="h-3.5 w-3.5 text-gray-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  id="indexer-select"
                  value={selectedIndexerId}
                  onChange={(e) => setSelectedIndexerId(e.target.value)}
                  className="w-full bg-bg-black border border-gray-border rounded py-1.5 pl-8 pr-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:border-white focus:ring-white/30"
                >
                  <option value="all">All Indexers ({indexers.length})</option>
                  {indexers.map((idx) => (
                    <option key={idx.id} value={String(idx.id)}>
                      {idx.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="md:col-span-2">
              <Button
                type="submit"
                loading={searching}
                className="w-full"
                icon={<Search className="h-3.5 w-3.5" />}
              >
                Search
              </Button>
            </div>
          </div>

          <div className="pt-2.5 border-t border-gray-border">
            <SubpathSelector value={subpath} onChange={setSubpath} />
          </div>
        </form>
      </Card>

      {searching && (
        <div className="flex items-center justify-center py-10 text-gray-muted gap-2">
          <Loader2 className="h-4 w-4 animate-spin text-white" />
          <span className="text-xs">Searching Prowlarr indexers...</span>
        </div>
      )}

      {!searching && results === null && (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="Search your Prowlarr indexers"
          description="Releases under 5 GB can be queued directly to Seedr + aria2. Larger releases offer Copy Magnet and .torrent download."
        />
      )}

      {!searching && results !== null && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-gray-muted px-0.5">
            <span>{results.length} result(s)</span>
            <span>Seedr limit: 5.0 GB</span>
          </div>
          <ProwlarrResultsTable
            results={results}
            downloadingIds={downloadingIds}
            disabledDownloadReason={!subpathCheck.valid ? subpathCheck.error : undefined}
            onDownload={handleDownload}
            onCopyMagnet={handleCopyMagnet}
          />
        </div>
      )}
    </div>
  );
};
