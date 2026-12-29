import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Loader2, Search } from 'lucide-react';
import { ProwlarrResultsTable, SearchSortField, SortDirection } from '../components/ProwlarrResultsTable';
import { SubpathSelector } from '../components/SubpathSelector';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import { ProwlarrIndexer, ProwlarrSearchResult } from '../types';
import { validateSubpath } from '../utils/format';

export interface IncomingSearchRequest {
  query: string;
  indexerIds: unknown;
  subpath: string;
  autoSearch: boolean;
  nonce: number;
}

export interface SearchPageProps {
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onJobSubmitted: () => void;
  pendingSearch?: IncomingSearchRequest | null;
}

function parseIndexerIds(input: unknown): number[] {
  if (input === 'all' || input == null) return [];
  if (Array.isArray(input)) {
    return input.filter(
      (n): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0,
    );
  }
  if (typeof input === 'string') {
    if (!input.trim() || input.trim().toLowerCase() === 'all') return [];
    return input
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }
  return [];
}

export const SearchPage: React.FC<SearchPageProps> = ({
  onNotify,
  onJobSubmitted,
  pendingSearch,
}) => {
  const [query, setQuery] = useState('');
  const [indexers, setIndexers] = useState<ProwlarrIndexer[]>([]);
  const [selectedIndexerIds, setSelectedIndexerIds] = useState<number[]>([]);
  const [subpath, setSubpath] = useState('movies/');
  const [results, setResults] = useState<ProwlarrSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});
  const [copyingIds, setCopyingIds] = useState<Record<string, boolean>>({});
  const [sortField, setSortField] = useState<SearchSortField>('seeders');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const lastAutoSearchRef = useRef<{ sig: string; at: number } | null>(null);
  const initializedFromUrlRef = useRef(false);

  const handleSortChange = (field: SearchSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'title' || field === 'indexer' ? 'asc' : 'desc');
    }
  };

  const sortedResults = useMemo(() => {
    if (!results) return null;
    const copy = [...results];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'seeders') {
        cmp = a.seeders - b.seeders;
      } else if (sortField === 'sizeBytes') {
        cmp = a.sizeBytes - b.sizeBytes;
      } else if (sortField === 'publishDate') {
        cmp = new Date(a.publishDate).getTime() - new Date(b.publishDate).getTime();
      } else if (sortField === 'indexer') {
        cmp = a.indexer.localeCompare(b.indexer);
      } else {
        cmp = a.title.localeCompare(b.title);
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [results, sortField, sortDirection]);

  useEffect(() => {
    api
      .getIndexers()
      .then((list) => setIndexers(list))
      .catch(() => {
        // Indexers are optional; health indicator will show if Prowlarr is down
      });
  }, []);

  const executeSearch = useCallback(
    async (searchQuery: string, indexerFilter: number[]) => {
      const trimmed = searchQuery.trim();
      if (!trimmed) {
        onNotify('info', 'Enter a search query first');
        return;
      }

      setSearching(true);
      try {
        const indexerIds = indexerFilter.length > 0 ? indexerFilter : undefined;
        const data = await api.searchProwlarr({ q: trimmed, indexerIds });
        setResults(data);
      } catch (err) {
        onNotify('error', err instanceof Error ? err.message : 'Prowlarr search failed');
      } finally {
        setSearching(false);
      }
    },
    [onNotify],
  );

  // CR-2: Initialize from URL query parameters on mount
  useEffect(() => {
    if (initializedFromUrlRef.current) return;
    initializedFromUrlRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const urlQuery = params.get('q');
    const urlIndexerIds = params.get('indexerIds');
    const urlSubpath = params.get('subpath');
    const autoSearch = params.get('autoSearch') === 'true';

    const parsedIds = urlIndexerIds !== null ? parseIndexerIds(urlIndexerIds) : [];

    if (urlQuery !== null) {
      setQuery(urlQuery);
    }
    if (urlIndexerIds !== null) {
      setSelectedIndexerIds(parsedIds);
    }
    if (urlSubpath !== null) {
      setSubpath(urlSubpath);
    }

    if (autoSearch && urlQuery && urlQuery.trim()) {
      const sig = `${urlQuery.trim()}|${parsedIds.join(',')}|${urlSubpath ?? ''}`;
      lastAutoSearchRef.current = { sig, at: Date.now() };
      executeSearch(urlQuery, parsedIds);
    }
  }, []);

  // CR-2 & CR-3: React to incoming MDM_SEARCH postMessage payloads forwarded from App
  useEffect(() => {
    if (!pendingSearch) return;

    const parsedIds = parseIndexerIds(pendingSearch.indexerIds);
    setQuery(pendingSearch.query);
    setSelectedIndexerIds(parsedIds);
    if (pendingSearch.subpath) {
      setSubpath(pendingSearch.subpath);
    }

    if (pendingSearch.autoSearch && pendingSearch.query.trim()) {
      const sig = `${pendingSearch.query.trim()}|${parsedIds.join(',')}|${pendingSearch.subpath}`;
      const last = lastAutoSearchRef.current;
      if (last && last.sig === sig && Date.now() - last.at < 2000) {
        return;
      }
      lastAutoSearchRef.current = { sig, at: Date.now() };
      executeSearch(pendingSearch.query, parsedIds);
    }
  }, [pendingSearch]);

  const subpathCheck = validateSubpath(subpath);

  const toggleIndexer = (id: number) => {
    setSelectedIndexerIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSearch(query, selectedIndexerIds);
  };

  const handleDownload = async (item: ProwlarrSearchResult) => {
    if (!subpathCheck.valid) {
      onNotify('error', subpathCheck.error ?? 'Invalid subpath');
      return;
    }

    setDownloadingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const { magnetUri } = await api.resolveMagnet(item);
      await api.submitMagnet({
        magnetUri,
        subpath: subpathCheck.normalized,
        expectedSizeBytes: item.sizeBytes,
      });

      onNotify('success', `Queued "${item.title}" to /${subpathCheck.normalized}`);
      onJobSubmitted();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to queue download');
    } finally {
      setDownloadingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  const handleCopyMagnet = async (item: ProwlarrSearchResult) => {
    setCopyingIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const { magnetUri } = await api.resolveMagnet(item);
      await navigator.clipboard.writeText(magnetUri);
      onNotify('success', 'Magnet URI copied to clipboard');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Could not resolve or copy magnet URI',
      );
    } finally {
      setCopyingIds((prev) => ({ ...prev, [item.id]: false }));
    }
  };

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-base font-bold text-white tracking-tight">Search Indexers</h1>
      </div>

      <Card padding="md">
        <form onSubmit={handleSearch} className="flex flex-col md:flex-row items-stretch gap-4">
          {/* Left column (2x width): Circular search box on top, multi-select Indexer pills below */}
          <div className="md:flex-[2] min-w-0 space-y-3">
            <Input
              label="Search Query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Prowlarr indexers (e.g. Dune Part Two 1080p)..."
              inputSize="lg"
              pill
              leftIcon={<Search className="h-4 w-4" />}
            />

            <div
              role="group"
              aria-label="Indexers"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                aria-pressed={selectedIndexerIds.length === 0}
                onClick={() => setSelectedIndexerIds([])}
                className={`px-3.5 py-1.5 text-xs rounded-full border transition-colors cursor-pointer ${selectedIndexerIds.length === 0
                  ? 'bg-white text-bg-black border-white font-semibold'
                  : 'bg-slate-surface border-gray-border text-gray-muted hover:bg-gray-hover hover:text-white'
                  }`}
              >
                All
              </button>
              {indexers.map((idx) => {
                const isSelected = selectedIndexerIds.includes(idx.id);
                return (
                  <button
                    key={idx.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleIndexer(idx.id)}
                    className={`px-3.5 py-1.5 text-xs rounded-full border transition-colors cursor-pointer ${isSelected
                      ? 'bg-white text-bg-black border-white font-semibold'
                      : 'bg-slate-surface border-gray-border text-gray-muted hover:bg-gray-hover hover:text-white'
                      }`}
                  >
                    {idx.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Middle column (1x width): Folder path input on top, square-ish suggestion pills below */}
          <div className="md:flex-[1] min-w-0 md:border-l md:border-gray-border md:pl-4">
            <SubpathSelector
              value={subpath}
              onChange={setSubpath}
              label="Destination Folder"
              pillsPosition="bottom"
              inputSize="lg"
            />
          </div>

          {/* Right column: Compact round blue right-arrow search button, vertically centered */}
          <div className="shrink-0 flex items-center justify-end md:justify-center">
            <button
              type="submit"
              disabled={searching}
              aria-label="Search indexers"
              title="Search"
              className="h-11 w-11 rounded-full bg-accent hover:bg-accent-hover text-white flex items-center justify-center shadow-lg transition-colors focus:outline-none focus:ring-2 focus:ring-white/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {searching ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <ArrowRight className="h-5 w-5" />
              )}
            </button>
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

      {!searching && sortedResults !== null && (
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-muted px-0.5">
            <span>
              {sortedResults.length} result(s) · Seedr limit: 5.0 GB
            </span>
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1">Sort:</span>
              {(
                [
                  { key: 'seeders', label: 'Seeders' },
                  { key: 'sizeBytes', label: 'Size' },
                  { key: 'publishDate', label: 'Date' },
                  { key: 'title', label: 'Title' },
                  { key: 'indexer', label: 'Indexer' },
                ] as Array<{ key: SearchSortField; label: string }>
              ).map((opt) => {
                const active = sortField === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSortChange(opt.key)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer ${active
                      ? 'bg-white text-bg-black border-white font-semibold'
                      : 'bg-slate-surface border-gray-border text-gray-muted hover:bg-gray-hover hover:text-white'
                      }`}
                  >
                    <span>{opt.label}</span>
                    {active &&
                      (sortDirection === 'asc' ? (
                        <ArrowUp className="h-3 w-3" />
                      ) : (
                        <ArrowDown className="h-3 w-3" />
                      ))}
                  </button>
                );
              })}
            </div>
          </div>
          <ProwlarrResultsTable
            results={sortedResults}
            downloadingIds={downloadingIds}
            copyingIds={copyingIds}
            disabledDownloadReason={!subpathCheck.valid ? subpathCheck.error : undefined}
            sortField={sortField}
            sortDirection={sortDirection}
            onSortChange={handleSortChange}
            onDownload={handleDownload}
            onCopyMagnet={handleCopyMagnet}
          />
        </div>
      )}
    </div>
  );
};
