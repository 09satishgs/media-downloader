import React, { useCallback, useEffect, useState } from 'react';
import { Activity, History, Link2, Search } from 'lucide-react';
import { TransfersDrawer } from './components/TransfersDrawer';
import { Badge } from './components/ui/Badge';
import { Button } from './components/ui/Button';
import { ToastContainer, ToastItem, ToastType } from './components/ui/Toast';
import { DirectDownloadPage } from './pages/DirectDownloadPage';
import { HistoryPage } from './pages/HistoryPage';
import { SearchPage } from './pages/SearchPage';
import { api } from './services/api';
import { HealthResponse } from './types';

type PageTab = 'search' | 'direct' | 'history';

export const App: React.FC = () => {
  const [activePage, setActivePage] = useState<PageTab>('search');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeTransferCount, setActiveTransferCount] = useState(0);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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
    const loadHealth = () => {
      api
        .getHealth()
        .then(setHealth)
        .catch(() => setHealth(null));
    };
    loadHealth();
    const timer = setInterval(loadHealth, 30000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-bg-black text-white">
      <header className="sticky top-0 z-30 border-b border-gray-border bg-slate-dark">
        <div className="px-3 h-11.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span
              onClick={() => setActivePage('search')}
              className="text-sm font-extrabold tracking-tight text-white cursor-pointer select-none"
            >
              DOWNLOADER
            </span>

            <nav className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActivePage('search')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'search'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
                Search
              </button>
              <button
                type="button"
                onClick={() => setActivePage('direct')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'direct'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                Direct
              </button>
              <button
                type="button"
                onClick={() => setActivePage('history')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  activePage === 'history'
                    ? 'bg-white text-bg-black'
                    : 'text-white hover:bg-gray-hover'
                }`}
              >
                <History className="h-3.5 w-3.5" />
                History
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {health && (
              <div className="hidden sm:flex items-center gap-1">
                <Badge variant={health.dependencies.prowlarr.reachable ? 'success' : 'danger'}>
                  Prowlarr
                </Badge>
                <Badge
                  variant={health.dependencies.downloadManager.reachable ? 'success' : 'danger'}
                >
                  DM
                </Badge>
              </div>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDrawerOpen(true)}
              icon={<Activity className="h-3.5 w-3.5" />}
            >
              Transfers
              {activeTransferCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 text-[10px] font-bold rounded-full bg-white text-bg-black">
                  {activeTransferCount}
                </span>
              )}
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full p-3">
        {activePage === 'search' ? (
          <SearchPage onNotify={notify} onJobSubmitted={() => setDrawerOpen(true)} />
        ) : activePage === 'direct' ? (
          <DirectDownloadPage onNotify={notify} onJobSubmitted={() => setDrawerOpen(true)} />
        ) : (
          <HistoryPage onNotify={notify} onJobSubmitted={() => setDrawerOpen(true)} />
        )}
      </main>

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
