import React, { useState, useEffect, useCallback } from 'react';
import { Moon, Sun, List, Ticket, Loader2, LogOut, RefreshCw, Download } from 'lucide-react';
import Login from './components/Login';
import Lending from './components/Lending';
import Vouchers from './components/Vouchers';
import {
  apiCall,
  LoanItem,
  VoucherItem,
  AUTH_EXPIRY_KEY,
  THEME_KEY,
  clearAuthSession,
  loadCache,
  saveCache,
} from './lib/shared';
import { exportBackupJSON, exportLendingCSV, exportVouchersCSV } from './lib/voucherUtils';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const [activeTab, setActiveTab] = useState<'lending' | 'vouchers'>('vouchers');

  const [lendingItems, setLendingItems] = useState<LoanItem[]>([]);
  const [voucherItems, setVoucherItems] = useState<VoucherItem[]>([]);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);

  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    const color = isDark ? '#020617' : '#f8fafc';
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem(THEME_KEY, 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem(THEME_KEY, 'light');
    }
    const meta = document.getElementById('dynamic-theme-color');
    if (meta) {
      meta.setAttribute('content', color);
    }
  }, [isDark]);

  useEffect(() => {
    const expiry = localStorage.getItem(AUTH_EXPIRY_KEY);
    if (expiry && parseInt(expiry, 10) > Date.now()) {
      setIsAuthenticated(true);
    } else {
      clearAuthSession();
      setIsAuthenticated(false);
    }
    setIsCheckingAuth(false);
  }, []);

  const handleUnauthorized = useCallback(() => {
    clearAuthSession();
    setIsAuthenticated(false);
    setHasLoadedOnce(false);
  }, []);

  const fetchData = useCallback(async (isSilentBackground = false) => {
    if (isSilentBackground) {
      setIsRefreshing(true);
    } else {
      setIsLoadingData(true);
    }
    setDataError(null);

    try {
      const res = await apiCall({ action: 'fetchData' });
      if (res.unauthorized) {
        handleUnauthorized();
        return;
      }
      if (res.success) {
        const nextLending: LoanItem[] = res.lending || [];
        const nextVouchers: VoucherItem[] = res.vouchers || [];
        setLendingItems(nextLending);
        setVoucherItems(nextVouchers);
        setHasLoadedOnce(true);
        setLastSyncedAt(Date.now());
        saveCache(nextLending, nextVouchers);
      } else if (!isSilentBackground) {
        setDataError(res.error || 'שגיאה בטעינת נתונים');
      }
    } catch {
      if (!isSilentBackground) {
        setDataError('שגיאת תקשורת מול השרת');
      }
    } finally {
      setIsLoadingData(false);
      setIsRefreshing(false);
    }
  }, [handleUnauthorized]);

  useEffect(() => {
    if (!isAuthenticated) return;

    // Instant load from local cache if available, then refresh in background
    const cached = loadCache();
    if (cached) {
      setLendingItems(cached.lending);
      setVoucherItems(cached.vouchers);
      setLastSyncedAt(cached.updatedAt);
      setHasLoadedOnce(true);
      fetchData(true);
    } else {
      fetchData(false);
    }
  }, [isAuthenticated, fetchData]);

  const handleLendingChange = (next: LoanItem[]) => {
    setLendingItems(next);
    saveCache(next, voucherItems);
  };

  const handleVouchersChange = (next: VoucherItem[]) => {
    setVoucherItems(next);
    saveCache(lendingItems, next);
  };

  const handleLogout = async () => {
    try {
      await apiCall({ action: 'logout' });
    } catch {
      // Ignore logout network failure
    }
    clearAuthSession();
    setIsAuthenticated(false);
    setHasLoadedOnce(false);
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login onLoginSuccess={() => setIsAuthenticated(true)} />;
  }

  return (
    <div className="min-h-screen font-sans bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors pb-24 pt-[env(safe-area-inset-top)]">
      <div className="max-w-4xl mx-auto p-4 md:p-8">
        <header className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-l from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300">
              {activeTab === 'lending' ? 'ניהול השאלות אישי' : 'ניהול שוברים'}
            </h1>
            {(isRefreshing || lastSyncedAt) && (
              <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                {isRefreshing
                  ? 'מסנכרן מול הגיליון...'
                  : lastSyncedAt
                    ? `סונכרן לאחרונה: ${new Date(lastSyncedAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {hasLoadedOnce && (
              <div className="relative">
                <button
                  onClick={() => setIsExportOpen(prev => !prev)}
                  className="p-2 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition"
                  title="גיבוי וייצוא נתונים"
                >
                  <Download className="w-5 h-5" />
                </button>
                {isExportOpen && (
                  <>
                    <div className="fixed inset-0 z-30" onClick={() => setIsExportOpen(false)} />
                    <div className="absolute left-0 mt-2 w-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl py-1.5 z-40 text-right">
                      <button
                        onClick={() => {
                          exportBackupJSON(lendingItems, voucherItems);
                          setIsExportOpen(false);
                        }}
                        className="w-full text-right px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        גיבוי מלא (JSON)
                      </button>
                      <button
                        onClick={() => {
                          exportVouchersCSV(voucherItems);
                          setIsExportOpen(false);
                        }}
                        className="w-full text-right px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        ייצוא שוברים (CSV)
                      </button>
                      <button
                        onClick={() => {
                          exportLendingCSV(lendingItems);
                          setIsExportOpen(false);
                        }}
                        className="w-full text-right px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        ייצוא השאלות (CSV)
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
            <button
              onClick={() => fetchData(hasLoadedOnce)}
              disabled={isRefreshing || isLoadingData}
              className="p-2 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition disabled:opacity-60"
              title="רענון נתונים"
            >
              <RefreshCw className={`w-5 h-5 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={() => setIsDark(!isDark)}
              className="p-2 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700 transition"
              title={isDark ? 'מצב בהיר' : 'מצב כהה'}
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button
              onClick={handleLogout}
              className="p-2 rounded-full bg-rose-100 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 hover:bg-rose-200 dark:hover:bg-rose-900/40 transition"
              title="התנתקות"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </header>

        {isLoadingData && !hasLoadedOnce ? (
          <div className="flex flex-col items-center justify-center p-12 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mb-4" />
            <p>טוען נתונים...</p>
          </div>
        ) : dataError && !hasLoadedOnce ? (
          <div className="text-center p-12 bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 rounded-2xl">
            <p className="mb-4">{dataError}</p>
            <button onClick={() => fetchData(false)} className="px-4 py-2 bg-rose-100 dark:bg-rose-800 rounded-lg hover:opacity-80">
              נסה שוב
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'lending' && (
              <Lending
                items={lendingItems}
                onItemsChange={handleLendingChange}
                onUnauthorized={handleUnauthorized}
              />
            )}
            {activeTab === 'vouchers' && (
              <Vouchers
                items={voucherItems}
                onItemsChange={handleVouchersChange}
                onUnauthorized={handleUnauthorized}
              />
            )}
          </>
        )}
      </div>

      {/* Bottom Navigation */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex justify-around p-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] z-40">
        <button
          onClick={() => setActiveTab('lending')}
          className={`flex-1 flex flex-col items-center justify-center p-1 rounded-xl transition ${activeTab === 'lending' ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
        >
          <List className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] font-medium">השאלות</span>
        </button>
        <button
          onClick={() => setActiveTab('vouchers')}
          className={`flex-1 flex flex-col items-center justify-center p-1 rounded-xl transition ${activeTab === 'vouchers' ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
        >
          <Ticket className="w-5 h-5 mb-0.5" />
          <span className="text-[10px] font-medium">שוברים</span>
        </button>
      </div>
    </div>
  );
}
