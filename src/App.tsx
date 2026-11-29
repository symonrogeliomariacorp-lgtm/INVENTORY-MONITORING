import {useCallback, useEffect, useState} from 'react';
import {
  BarChart3,
  Boxes,
  CloudCog,
  LayoutDashboard,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import AuthView from './components/AuthView';
import BackupAdminView from './components/BackupAdminView';
import InventoryView from './components/InventoryView';
import OverviewView from './components/OverviewView';
import ReportsView from './components/ReportsView';
import type {AuthStatusResponse, AuthUser, CurrencyCode, InventoryItem} from './types';
import {apiRequest} from './utils/api';

type NavTab = 'overview' | 'inventory' | 'reports' | 'backups';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<NavTab>('overview');

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [currency, setCurrency] = useState<CurrencyCode>('PHP');
  const [currentMonthSummary, setCurrentMonthSummary] = useState({
    monthKey: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`,
    revenue: 0,
    unitsSold: 0,
  });
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [logoError, setLogoError] = useState(false);

  const notify = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({id, text, tone});
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const status = await apiRequest<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
    } catch {
      setAuthStatus({needsAdminSetup: false, envAdminConfigured: false});
    }
  }, []);

  useEffect(() => {
    void fetchAuthStatus();
  }, [fetchAuthStatus]);

  const loadWorkspaceData = useCallback(async (authToken: string) => {
    setLoadingWorkspace(true);
    try {
      const data = await apiRequest<{
        items: InventoryItem[];
        settings: {currency: CurrencyCode; autoBackup: boolean};
        currentMonthSummary: {monthKey: string; revenue: number; unitsSold: number};
      }>('/api/inventory', {token: authToken});
      setItems(data.items);
      setCurrency(data.settings.currency);
      setCurrentMonthSummary(data.currentMonthSummary);
    } catch (err) {
      if (err instanceof Error && err.message.toLowerCase().includes('session')) {
        setToken(null);
        setUser(null);
      } else {
        notify(err instanceof Error ? err.message : 'Unable to load workspace.', 'error');
      }
    } finally {
      setLoadingWorkspace(false);
    }
  }, [notify]);

  const handleAuthenticated = (nextToken: string, nextUser: AuthUser) => {
    setToken(nextToken);
    setUser(nextUser);
    setActiveTab('overview');
    void loadWorkspaceData(nextToken);
  };

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setItems([]);
  };

  if (!token || !user) {
    return (
      <AuthView
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
        onRefreshStatus={fetchAuthStatus}
      />
    );
  }

  const navItems: Array<{id: NavTab; label: string; icon: typeof LayoutDashboard}> = [
    {id: 'overview', label: 'Overview', icon: LayoutDashboard},
    {id: 'inventory', label: 'Inventory', icon: Boxes},
    {id: 'reports', label: 'Reports', icon: BarChart3},
    {id: 'backups', label: 'Backups', icon: CloudCog},
  ];

  const pageTitle: Record<NavTab, string> = {
    overview: 'Overview',
    inventory: 'Inventory',
    reports: 'Monthly Reports',
    backups: 'Cloud Backup & Vault',
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#0B1E40] text-white border-r border-slate-900/20">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#0F2952] border border-white/15 shrink-0 flex items-center justify-center">
            {!logoError ? (
              <img
                src="/assets/aistudio/1794921351788_0b6ab61f.jpg"
                alt="FC Home Center"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xs font-bold text-white">FC</span>
            )}
          </div>
          <span className="text-sm font-bold tracking-tight whitespace-nowrap truncate">
            FC Home Center
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap min-h-[44px] cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 text-white font-semibold'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
              {user.role === 'admin' && <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
              <span className="truncate">{user.username}</span>
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {user.role === 'admin' ? 'Administrator' : 'Store Staff'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-xl transition-colors min-h-[40px] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Compact Mobile Sticky Header (48px) + Desktop Header */}
        <header className="sticky top-0 z-30 h-12 lg:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-lg overflow-hidden bg-[#0B1E40] shrink-0 flex items-center justify-center">
              {!logoError ? (
                <img
                  src="/assets/aistudio/1794921351788_0b6ab61f.jpg"
                  alt="FC Home Center"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[10px] font-bold text-white">FC</span>
              )}
            </div>
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              {pageTitle[activeTab]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500">
              {user.username} · {user.role === 'admin' ? 'Admin' : 'Staff'}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="lg:hidden px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg flex items-center gap-1.5 min-h-[36px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-20 lg:pb-8">
          {loadingWorkspace && items.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Loading FC Home Center inventory...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewView
                  items={items}
                  currency={currency}
                  currentMonthSummary={currentMonthSummary}
                  onGoToInventory={() => setActiveTab('inventory')}
                  onGoToReports={() => setActiveTab('reports')}
                />
              )}

              {activeTab === 'inventory' && (
                <InventoryView
                  token={token}
                  userRole={user.role}
                  items={items}
                  currency={currency}
                  onInventoryUpdated={() => loadWorkspaceData(token)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView
                  token={token}
                  userRole={user.role}
                  currency={currency}
                  items={items}
                  onDataChanged={() => loadWorkspaceData(token)}
                  onNotify={notify}
                />
              )}

              {activeTab === 'backups' && (
                <BackupAdminView
                  token={token}
                  userRole={user.role}
                  currency={currency}
                  onDataRestored={() => loadWorkspaceData(token)}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Android-Style Fixed Bottom Navigation Bar on Mobile (52px high) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[52px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center px-1"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                active ? 'text-[#0B1E40] font-bold' : 'text-slate-500'
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
              <span className="text-[10px] leading-none mt-1 whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-16 lg:bottom-6 right-4 sm:right-6 z-50 max-w-sm px-4 py-3 rounded-xl border text-xs font-semibold shadow-lg ${
            toast.tone === 'error'
              ? 'bg-red-50 border-red-200 text-red-800'
              : 'bg-[#0B1E40] border-[#0F2952] text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
