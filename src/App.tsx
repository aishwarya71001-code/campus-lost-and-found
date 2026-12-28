import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext.tsx';
import { AppShell, type AppRoute } from './components/Layout.tsx';
import { ToastContainer, type ToastMessage } from './components/ui.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { CompleteProfilePage, LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { StudentDashboard } from './pages/StudentDashboard.tsx';
import { ReportFormPage } from './pages/ReportFormPage.tsx';
import { BrowseItemsPage } from './pages/BrowseItemsPage.tsx';
import { MatchesPage } from './pages/MatchesPage.tsx';
import { ItemDetailPage } from './pages/ItemDetailPage.tsx';
import { MyReportsPage, NotificationsPage } from './pages/MyReportsAndNotifications.tsx';
import { ClaimsPage } from './pages/ClaimsAndFeedbackPage.tsx';
import { AdminAnalyticsPage, AdminDashboardPage, AdminUsersPage } from './pages/AdminPages.tsx';
import { CampusMapPage } from './pages/CampusMapPage.tsx';
import { AssistantPage } from './components/AssistantWidget.tsx';

function CampusFindApp() {
  const { user, loading } = useAuth();
  const [route, setRoute] = useState<AppRoute>('landing');
  const [selectedItem, setSelectedItem] = useState<{ type: 'lost' | 'found'; id: number } | null>(null);
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('browse');
  const [prefillLocation, setPrefillLocation] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((next: AppRoute, locationPrefill?: string) => {
    if (locationPrefill) {
      setPrefillLocation(locationPrefill);
    } else if (next !== 'report-lost' && next !== 'report-found') {
      setPrefillLocation(null);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectItem = useCallback(
    (type: 'lost' | 'found', id: number) => {
      setPreviousRoute(route === 'item-detail' ? 'browse' : route);
      setSelectedItem({ type, id });
      setRoute('item-detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [route],
  );

  // Protect authenticated & admin routes smoothly
  useEffect(() => {
    if (loading) return;
    const authOnlyRoutes: AppRoute[] = [
      'dashboard',
      'report-lost',
      'report-found',
      'assistant',
      'my-reports',
      'notifications',
      'claims',
      'complete-profile',
      'admin',
      'admin-users',
      'admin-analytics',
    ];
    const adminRoutes: AppRoute[] = ['admin', 'admin-users', 'admin-analytics'];

    if (!user && authOnlyRoutes.includes(route)) {
      setRoute('login');
      return;
    }
    if (user && adminRoutes.includes(route) && user.role !== 'admin') {
      pushToast('error', 'Administrator access is required for that section.');
      setRoute('dashboard');
    }
  }, [user, loading, route, pushToast]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm font-medium text-[#475569]">
          <Loader2 className="w-4 h-4 animate-spin text-[#0284C7]" />
          <span>Loading CampusFind...</span>
        </div>
      </div>
    );
  }

  let content: React.ReactNode;

  if (route === 'landing') {
    content = <LandingPage onNavigate={navigate} onSelectItem={handleSelectItem} />;
  } else if (route === 'login') {
    content = <LoginPage onNavigate={navigate} onToast={pushToast} />;
  } else if (route === 'register') {
    content = <RegisterPage onNavigate={navigate} onToast={pushToast} />;
  } else if (route === 'complete-profile') {
    content = <CompleteProfilePage onNavigate={navigate} onToast={pushToast} />;
  } else {
    const meta: Record<string, { title: string; breadcrumb: string; action?: React.ReactNode }> = {
      dashboard: { title: 'Student Dashboard', breadcrumb: 'CampusFind / Workspace' },
      browse: {
        title: 'Browse Campus Reports',
        breadcrumb: 'CampusFind / Directory',
        action: (
          <button
            type="button"
            onClick={() => navigate(user ? 'report-lost' : 'login')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Report Item' : 'Sign In'}
          </button>
        ),
      },
      'report-lost': { title: 'Report Lost Item', breadcrumb: 'CampusFind / New Report' },
      'report-found': { title: 'Report Found Item', breadcrumb: 'CampusFind / New Report' },
      'campus-map': { title: 'Interactive Campus Map', breadcrumb: 'CampusFind / Locations' },
      matches: { title: 'AI Matching Results', breadcrumb: 'CampusFind / Match Engine' },
      assistant: { title: 'CampusFind Assistant', breadcrumb: 'CampusFind / AI Help' },
      'item-detail': { title: 'Item Details', breadcrumb: 'CampusFind / Report Detail' },
      notifications: { title: 'Notifications & Watchlist', breadcrumb: 'CampusFind / Activity History' },
      'my-reports': { title: 'My Reports', breadcrumb: 'CampusFind / Submitted Items' },
      claims: { title: 'Claims, Returns & Feedback', breadcrumb: 'CampusFind / Verification' },
      admin: {
        title: 'Admin Dashboard',
        breadcrumb: 'CampusFind / Administration',
        action: (
          <button
            type="button"
            onClick={() => navigate('admin-analytics')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            View Analytics
          </button>
        ),
      },
      'admin-users': { title: 'User Management', breadcrumb: 'CampusFind / Administration' },
      'admin-analytics': { title: 'Analytics & Reports', breadcrumb: 'CampusFind / Administration' },
    };

    const currentMeta = meta[route] ?? { title: 'CampusFind', breadcrumb: 'CampusFind' };

    let inner: React.ReactNode = null;
    if (route === 'dashboard') {
      inner = (
        <StudentDashboard
          onNavigate={navigate}
          onSelectItem={handleSelectItem}
          onUnreadUpdate={setUnreadCount}
        />
      );
    } else if (route === 'browse') {
      inner = (
        <BrowseItemsPage
          onSelectItem={handleSelectItem}
          onReportLost={() => navigate(user ? 'report-lost' : 'login')}
          onReportFound={() => navigate(user ? 'report-found' : 'login')}
        />
      );
    } else if (route === 'campus-map') {
      inner = (
        <CampusMapPage
          onSelectItem={handleSelectItem}
          onNavigate={navigate}
        />
      );
    } else if (route === 'assistant') {
      inner = (
        <AssistantPage
          onNavigate={navigate}
          onSelectItem={handleSelectItem}
        />
      );
    } else if (route === 'report-lost' || route === 'report-found') {
      inner = (
        <ReportFormPage
          itemType={route === 'report-lost' ? 'lost' : 'found'}
          initialLocation={prefillLocation}
          onNavigate={navigate}
          onSubmitted={(type, id, matchesCreated) => {
            if (matchesCreated > 0) {
              navigate('matches');
            } else {
              handleSelectItem(type, id);
            }
          }}
          onToast={pushToast}
        />
      );
    } else if (route === 'matches') {
      inner = <MatchesPage onSelectItem={handleSelectItem} onToast={pushToast} />;
    } else if (route === 'item-detail' && selectedItem) {
      inner = (
        <ItemDetailPage
          itemType={selectedItem.type}
          itemId={selectedItem.id}
          onBack={() => navigate(previousRoute)}
          onSelectItem={handleSelectItem}
          onNavigate={navigate}
          onToast={pushToast}
        />
      );
    } else if (route === 'my-reports') {
      inner = (
        <MyReportsPage
          onSelectItem={handleSelectItem}
          onNavigate={navigate}
          onToast={pushToast}
        />
      );
    } else if (route === 'notifications') {
      inner = (
        <NotificationsPage
          onSelectItem={handleSelectItem}
          onNavigate={navigate}
          onUnreadUpdate={setUnreadCount}
          onToast={pushToast}
        />
      );
    } else if (route === 'claims') {
      inner = <ClaimsPage onSelectItem={handleSelectItem} onToast={pushToast} />;
    } else if (route === 'admin') {
      inner = (
        <AdminDashboardPage
          onSelectItem={handleSelectItem}
          onNavigate={navigate}
          onToast={pushToast}
        />
      );
    } else if (route === 'admin-users') {
      inner = <AdminUsersPage onToast={pushToast} />;
    } else if (route === 'admin-analytics') {
      inner = <AdminAnalyticsPage onToast={pushToast} />;
    }

    content = (
      <AppShell
        route={route}
        onNavigate={navigate}
        onSelectItem={handleSelectItem}
        unreadCount={unreadCount}
        title={currentMeta.title}
        breadcrumb={currentMeta.breadcrumb}
        primaryAction={currentMeta.action}
      >
        {inner}
      </AppShell>
    );
  }

  return (
    <>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {content}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <CampusFindApp />
    </AuthProvider>
  );
}
