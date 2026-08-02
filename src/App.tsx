import React, { useState, useEffect } from 'react';
import { Moon, Sun, List, Ticket, Loader2, LogOut } from 'lucide-react';
import Login from './components/Login';
import Lending from './components/Lending';
import Vouchers from './components/Vouchers';
import { apiCall, LoanItem, VoucherItem } from './lib/shared';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  
  const [activeTab, setActiveTab] = useState<'lending' | 'vouchers'>('vouchers');
  
  const [lendingItems, setLendingItems] = useState<LoanItem[]>([]);
  const [voucherItems, setVoucherItems] = useState<VoucherItem[]>([]);
  
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [isDark, setIsDark] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    const checkAuth = () => {
      const expiry = localStorage.getItem('auth_expiry');
      if (expiry && parseInt(expiry) > Date.now()) {
        setIsAuthenticated(true);
      } else {
        localStorage.removeItem('auth_expiry');
        setIsAuthenticated(false);
      }
      setIsCheckingAuth(false);
    };
    checkAuth();
  }, []);

  const fetchData = async () => {
    setIsLoadingData(true);
    setDataError(null);
    try {
      const res = await apiCall({ action: 'fetchData' });
      if (res.success) {
        setLendingItems(res.lending || []);
        setVoucherItems(res.vouchers || []);
      } else {
        setDataError(res.error || 'שגיאה בטעינת נתונים');
      }
    } catch (err: any) {
      setDataError('שגיאת תקשורת מול השרת');
    } finally {
      setIsLoadingData(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
    }
  }, [isAuthenticated]);

  const handleLogout = () => {
    localStorage.removeItem('auth_expiry');
    setIsAuthenticated(false);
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
    <div className="min-h-screen font-sans bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors pb-24">
      <div className="max-w-4xl mx-auto p-4 md:p-8">
        <header className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-l from-indigo-600 to-indigo-400 dark:from-indigo-400 dark:to-indigo-300">
              {activeTab === 'lending' ? 'ניהול השאלות אישי' : 'ניהול שוברים'}
            </h1>
          </div>
          <div className="flex items-center gap-3">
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

        {isLoadingData ? (
          <div className="flex flex-col items-center justify-center p-12 text-slate-400">
            <Loader2 className="w-8 h-8 animate-spin mb-4" />
            <p>טוען נתונים...</p>
          </div>
        ) : dataError ? (
          <div className="text-center p-12 bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 rounded-2xl">
            <p className="mb-4">{dataError}</p>
            <button onClick={fetchData} className="px-4 py-2 bg-rose-100 dark:bg-rose-800 rounded-lg hover:opacity-80">
              נסה שוב
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'lending' && <Lending initialItems={lendingItems} />}
            {activeTab === 'vouchers' && <Vouchers initialItems={voucherItems} />}
          </>
        )}
      </div>

      {/* Bottom Navigation */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex justify-around p-1.5 pb-2 md:pb-1.5 z-40">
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
