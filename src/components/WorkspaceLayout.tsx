import React, { useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderKanban,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  Moon,
  Plus,
  Presentation,
  RotateCcw,
  Sun,
  UserCircle,
  X,
} from 'lucide-react';
import { useApp, type AppRoute } from '../context/AppContext.tsx';
import { BrandLogo } from './BrandLogo.tsx';

interface WorkspaceLayoutProps {
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analyzer', label: 'Idea Analyzer', icon: BarChart3 },
  { id: 'financial', label: 'Financial Lab', icon: Calculator },
  { id: 'interview', label: 'VC Interview', icon: Mic },
  { id: 'pitchdeck', label: 'Pitch Deck Studio', icon: Presentation },
  { id: 'mllab', label: 'ML Model Lab', icon: BrainCircuit },
  { id: 'projects', label: 'Projects & History', icon: FolderKanban },
  { id: 'profile', label: 'Profile & Settings', icon: UserCircle },
];

const ROUTE_TITLES: Record<AppRoute, string> = {
  landing: 'Home',
  auth: 'Authentication',
  dashboard: 'Smart Dashboard',
  analyzer: 'Startup Idea Analyzer',
  financial: 'Financial & Unit Economics Lab',
  interview: 'Investor Interview Simulator',
  pitchdeck: 'Pitch Deck Studio',
  mllab: 'Custom ML Model Lab',
  projects: 'Projects & Improvement History',
  profile: 'Founder Profile & Settings',
};

export const WorkspaceLayout: React.FC<WorkspaceLayoutProps> = ({ children }) => {
  const {
    route,
    setRoute,
    theme,
    toggleTheme,
    user,
    isDemoMode,
    logoutUser,
    verifyEmail,
    resetDemoWorkspace,
    toasts,
    dismissToast,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const handleNav = (id: AppRoute) => {
    setRoute(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#060918] text-slate-900 dark:text-slate-100">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#090D22] transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <BrandLogo compact={collapsed} onClick={() => setRoute('dashboard')} />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = route === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4.5 h-4.5 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <button
            type="button"
            onClick={() => setRoute('landing')}
            title={collapsed ? 'Landing Page' : undefined}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            <Home className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Public Landing</span>}
          </button>

          <div className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-100/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800">
            {!avatarError ? (
              <img
                src="/src/assets/images/avatar_founder_demo_1797401640113.jpg"
                alt={user?.name || 'Founder'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-8 h-8 rounded-lg object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0">
                {(user?.name || 'P').slice(0, 2).toUpperCase()}
              </div>
            )}
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user?.name || 'Founder'}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {isDemoMode ? 'Demo Workspace' : user?.email}
                </div>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={logoutUser}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-[#060918]/85 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">PitchPilot AI</span>
              <span className="text-slate-400 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 dark:text-white truncate">
                {ROUTE_TITLES[route]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-cyan-300 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setRoute('analyzer')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white shadow-sm shadow-indigo-600/20 whitespace-nowrap shrink-0 transition-all"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Analyze Idea</span>
            </button>
          </div>
        </header>

        {/* Demo Mode or Email Verification Notice Banner */}
        {isDemoMode && (
          <div className="px-4 sm:px-6 py-2.5 bg-indigo-600/10 dark:bg-indigo-950/50 border-b border-indigo-500/20 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-700 dark:text-indigo-200">
              Demo Mode active — projects and edits are saved locally in browser storage.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={resetDemoWorkspace}
                className="inline-flex items-center gap-1 font-medium text-indigo-600 dark:text-cyan-400 hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Demo Data</span>
              </button>
              <button
                type="button"
                onClick={() => setRoute('auth')}
                className="font-semibold text-indigo-700 dark:text-white hover:underline"
              >
                Sign In / Register
              </button>
            </div>
          </div>
        )}

        {!isDemoMode && user && !user.emailVerified && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-amber-800 dark:text-amber-200">
              Your account email ({user.email}) is pending verification.
            </span>
            <button
              type="button"
              onClick={() => verifyEmail()}
              className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300 hover:underline"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Verify Email Now</span>
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast Notifications */}
      <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg flex items-start justify-between gap-3"
          >
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-white">{t.title}</div>
              {t.description && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.description}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
