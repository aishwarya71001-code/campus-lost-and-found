import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Compass,
  FilePlus2,
  FileText,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { AssistantWidget } from './AssistantWidget.tsx';

export type AppRoute =
  | 'landing'
  | 'login'
  | 'register'
  | 'complete-profile'
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'browse'
  | 'campus-map'
  | 'matches'
  | 'assistant'
  | 'item-detail'
  | 'notifications'
  | 'my-reports'
  | 'claims'
  | 'admin'
  | 'admin-users'
  | 'admin-analytics';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AppShell({
  route,
  onNavigate,
  onSelectItem,
  unreadCount,
  pendingClaimsCount,
  title,
  breadcrumb,
  primaryAction,
  children,
}: {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  onSelectItem?: (type: 'lost' | 'found', id: number) => void;
  unreadCount: number;
  pendingClaimsCount?: number;
  title: string;
  breadcrumb?: string;
  primaryAction?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const studentNav: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'browse', label: 'Browse & Search', icon: Compass },
    { id: 'campus-map', label: 'Campus Map', icon: MapPin },
    { id: 'report-lost', label: 'Report Lost', icon: FilePlus2 },
    { id: 'report-found', label: 'Report Found', icon: SearchCheck },
    { id: 'matches', label: 'AI Matches', icon: Sparkles },
    { id: 'assistant', label: 'AI Assistant', icon: Bot },
    { id: 'my-reports', label: 'My Reports', icon: FileText },
    { id: 'claims', label: 'Claim Requests', icon: FolderKanban, badge: pendingClaimsCount },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
  ];

  const adminNav: NavItem[] = [
    { id: 'admin', label: 'Admin Overview', icon: ShieldCheck },
    { id: 'admin-users', label: 'User Management', icon: Users },
    { id: 'admin-analytics', label: 'Analytics & Reports', icon: BarChart3 },
  ];

  const handleNav = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('landing');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-white w-[248px] select-none">
      {/* Brand mark */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('landing')}
          className="text-left flex items-center gap-2.5 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded"
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 28 28"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="28" height="28" rx="7" fill="#0284C7" />
            <circle cx="12.5" cy="12.5" r="5" stroke="white" strokeWidth="2.2" />
            <path d="M16.5 16.5L21 21" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="12.5" cy="12.5" r="1.5" fill="#E0F2FE" />
          </svg>
          <span className="font-display font-bold text-[17px] tracking-tight text-white">
            CampusFind
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-[#94A3B8] hover:text-white p-1"
          aria-label="Close navigation menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nav links */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        <div className="space-y-1">
          <div className="px-3 pb-1.5 text-[11px] font-medium text-[#94A3B8]">
            Workspace
          </div>
          {studentNav.map((item) => {
            const Icon = item.icon;
            const active =
              route === item.id ||
              (item.id === 'browse' && route === 'item-detail');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0284C7] text-white'
                    : 'text-[#CBD5E1] hover:bg-[#1E293B] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono tabular-nums text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-[#1E293B] text-[#38BDF8]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {user?.role === 'admin' && (
          <div className="space-y-1 pt-2 border-t border-white/10">
            <div className="px-3 pb-1.5 text-[11px] font-medium text-[#94A3B8]">
              Administration
            </div>
            {adminNav.map((item) => {
              const Icon = item.icon;
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNav(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#0284C7] text-white'
                      : 'text-[#CBD5E1] hover:bg-[#1E293B] hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* Account footer */}
      <div className="p-3 border-t border-white/10 shrink-0">
        {user ? (
          <div className="px-2 py-2 space-y-2.5">
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">{user.name}</div>
              <div className="text-xs text-[#94A3B8] truncate">
                {user.role === 'admin' ? 'Administrator' : user.usn || 'Student'}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-[#CBD5E1] bg-[#1E293B] hover:bg-[#334155] hover:text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleNav('login')}
            className="w-full px-3 py-2 text-sm font-medium text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors whitespace-nowrap"
          >
            Sign In
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 z-30 w-[248px]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 lg:pl-[248px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-lg hover:bg-[#F1F5F9]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              {breadcrumb && (
                <div className="text-[11px] text-[#64748B] truncate leading-tight">
                  {breadcrumb}
                </div>
              )}
              <h1 className="text-lg font-bold text-[#0F172A] tracking-tight truncate leading-snug">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1320px] w-full mx-auto animate-fade-in">
          {children}
        </main>
      </div>

      {user && route !== 'assistant' && onSelectItem && (
        <AssistantWidget onNavigate={onNavigate} onSelectItem={onSelectItem} />
      )}
    </div>
  );
}
