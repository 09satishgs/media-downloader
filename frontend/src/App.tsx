import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, ArrowLeftRight, History, Link2, Search } from 'lucide-react';
import { TransfersDrawer } from './components/TransfersDrawer';
import { ToastContainer, ToastItem, ToastType } from './components/ui/Toast';
import { DirectDownloadPage } from './pages/DirectDownloadPage';
import { HistoryPage } from './pages/HistoryPage';
import { IncomingSearchRequest, SearchPage } from './pages/SearchPage';

type PageTab = 'search' | 'direct' | 'history';

export const App: React.FC = () => {
  const isSidePanel = useMemo(
    () => new URLSearchParams(window.location.search).get('mode') === 'sidepanel',
    [],
  );

  const [activePage, setActivePage] = useState<PageTab>('search');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTransferCount, setActiveTransferCount] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [pendingSearch, setPendingSearch] = useState<IncomingSearchRequest | null>(null);

  const notify = useCallback((type: ToastType, message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin &&
        !event.origin.startsWith('chrome-extension://') &&
        event.origin !== window.location.origin
      ) {
        return;
      }

      const data = event.data as {
        type?: unknown;
        query?: unknown;
        indexerIds?: unknown;
        subpath?: unknown;
        autoSearch?: unknown;
      } | null;

      if (!data || data.type !== 'MDM_SEARCH') {
        return;
      }

      setActivePage('search');
      setPendingSearch({
        query: typeof data.query === 'string' ? data.query : '',
        indexerIds: data.indexerIds ?? 'all',
        subpath: typeof data.subpath === 'string' ? data.subpath : '',
        autoSearch: Boolean(data.autoSearch),
        nonce: Date.now(),
      });
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-bg-black text-white">
      <header className="sticky top-0 z-30 border-b border-gray-border bg-slate-dark">
        <div
          className={`${
            isSidePanel ? 'px-3 h-12 gap-2' : 'px-4 sm:px-5 h-14 gap-4'
          } flex items-center justify-between`}
        >
          <div className={`flex items-center ${isSidePanel ? 'gap-2' : 'gap-4'}`}>
            <span
              onClick={() => setActivePage('search')}
              className={`${
                isSidePanel ? 'text-sm' : 'text-base'
              } font-extrabold tracking-tight text-white cursor-pointer select-none`}
            >
              DOWNLOADER
            </span>

            <nav className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActivePage('search')}
                className={`inline-flex items-center gap-1.5 ${
                  isSidePanel ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]'
                } font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'search'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <Search className="h-4 w-4" />
                Search
              </button>
              <button
                type="button"
                onClick={() => setActivePage('direct')}
                className={`inline-flex items-center gap-1.5 ${
                  isSidePanel ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]'
                } font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'direct'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <Link2 className="h-4 w-4" />
                Direct
              </button>
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className={`inline-flex items-center gap-1.5 ${
                  isSidePanel ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-[13px]'
                } font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'history'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <History className="h-4 w-4" />
                History
              </button>
            </nav>
          </div>
        </div>
      </header>

      <main className={`flex-1 w-full ${isSidePanel ? 'p-3 pb-20' : 'p-4 sm:p-5 pb-20'}`}>
        {activePage === 'search' ? (
          <SearchPage
            onNotify={notify}
            onJobSubmitted={() => setDrawerOpen(true)}
            pendingSearch={pendingSearch}
          />
        ) : activePage === 'direct' ? (
          <DirectDownloadPage onNotify={notify} onJobSubmitted={() => setDrawerOpen(true)} />
        ) : (
          <HistoryPage onNotify={notify} onJobSubmitted={() => setDrawerOpen(true)} />
        )}
      </main>

      {!isSidePanel && (
        <a
          href={`${window.location.protocol}//${window.location.hostname}/`}
          aria-label="Switch App (Dashboard)"
          title="Switch App (Dashboard)"
          className="fixed bottom-5 left-5 z-30 h-12 w-12 rounded-full bg-white text-bg-black hover:bg-white-hover active:scale-95 border border-gray-border shadow-2xl flex items-center justify-center transition-all cursor-pointer"
        >
          <ArrowLeftRight className="h-5 w-5" />
        </a>
      )}

      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        aria-label="Open Transfers"
        title="Active Transfers"
        className="fixed bottom-5 right-5 z-30 h-12 w-12 rounded-full bg-white text-bg-black hover:bg-white-hover active:scale-95 border border-gray-border shadow-2xl flex items-center justify-center transition-all cursor-pointer"
      >
        <Activity className="h-5 w-5" />
        {activeTransferCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-danger text-white text-[10px] font-bold flex items-center justify-center border border-bg-black">
            {activeTransferCount}
          </span>
        )}
      </button>

      <TransfersDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onActiveCountChange={setActiveTransferCount}
        onNotify={notify}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
};

export default App;
