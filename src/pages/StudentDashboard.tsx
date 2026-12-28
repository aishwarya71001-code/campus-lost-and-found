import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, FilePlus2, MapPin, SearchCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  formatShortDate,
  type AiMatchRecord,
  type CampusItem,
  type NotificationRecord,
} from '../shared/constants.ts';
import {
  EmptyState,
  ItemImage,
  LoadingCards,
  LoadingList,
  StatusText,
} from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

interface DashboardData {
  stats: {
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    returnedCount: number;
    myReportsCount: number;
    unreadNotifications: number;
  };
  recentLost: CampusItem[];
  recentFound: CampusItem[];
  topMatches: AiMatchRecord[];
  notifications: NotificationRecord[];
}

export function StudentDashboard({
  onNavigate,
  onSelectItem,
  onUnreadUpdate,
}: {
  onNavigate: (route: AppRoute) => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onUnreadUpdate: (count: number) => void;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<DashboardData>('/api/dashboard/student', { requireAuthToken: true })
      .then((res) => {
        if (!active) return;
        setData(res);
        onUnreadUpdate(res.stats.unreadNotifications);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      });
    return () => {
      active = false;
    };
  }, [onUnreadUpdate]);

  if (error) {
    return (
      <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-xl p-5 text-sm">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Welcome & Quick Actions */}
      <section className="bg-[#0F172A] text-white rounded-2xl p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="text-xs font-medium text-[#38BDF8]">
            {user?.department || 'Student Portal'}{user?.usn ? ` · ${user.usn}` : ''}
          </div>
          <h2 className="font-display text-2xl sm:text-[26px] font-bold tracking-tight mt-1">
            Welcome back, {user?.name?.split(' ')[0] || 'Student'}
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1.5 max-w-xl">
            Report a missing belonging or log an item you picked up on campus. Automated matching scans new reports right away.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="px-4 py-2.5 bg-[#0284C7] hover:bg-[#0369A1] text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Report Lost Item</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap border border-white/15"
          >
            <SearchCheck className="w-4 h-4" />
            <span>Report Found Item</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('campus-map')}
            className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap border border-white/15"
          >
            <MapPin className="w-4 h-4 text-[#38BDF8]" />
            <span>Campus Map</span>
          </button>
        </div>
      </section>

      {/* KPI Row */}
      {!data ? (
        <LoadingCards count={4} />
      ) : (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Total Lost Items', value: data.stats.totalLost, sub: 'Open & tracked reports', route: 'browse' as AppRoute },
            { label: 'Total Found Items', value: data.stats.totalFound, sub: 'Logged across campus', route: 'browse' as AppRoute },
            { label: 'Possible AI Matches', value: data.stats.totalMatches, sub: 'Ready to review', route: 'matches' as AppRoute },
            { label: 'Returned Items', value: data.stats.returnedCount, sub: 'Verified handovers', route: 'claims' as AppRoute },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onNavigate(stat.route)}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl p-5 transition-colors"
            >
              <div className="text-xs font-medium text-[#64748B]">{stat.label}</div>
              <div className="font-mono tabular-nums text-3xl font-semibold text-[#0F172A] mt-2">
                {stat.value}
              </div>
              <div className="text-xs text-[#64748B] mt-1">{stat.sub}</div>
            </button>
          ))}
        </section>
      )}

      {/* Main 2-column content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Lost & Found */}
        <div className="lg:col-span-8 space-y-6">
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-[#0F172A]">Recently Found Items</h3>
              <button
                type="button"
                onClick={() => onNavigate('browse')}
                className="text-xs font-semibold text-[#0284C7] hover:underline inline-flex items-center gap-1"
              >
                <span>See all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {!data ? (
              <LoadingList rows={3} />
            ) : data.recentFound.length === 0 ? (
              <EmptyState
                title="No found items yet"
                description="Found something on campus? Submit a report to help its owner recover it."
                actionLabel="Report Found Item"
                onAction={() => onNavigate('report-found')}
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
                {data.recentFound.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectItem('found', item.id)}
                    className="w-full text-left p-4 flex items-center gap-4 hover:bg-[#F8FAFC] transition-colors"
                  >
                    <ItemImage
                      src={item.images[0]?.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-16 h-12 rounded-lg shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A] truncate">
                          {item.title}
                        </span>
                        <StatusText status={item.status} />
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 truncate">
                        {item.category} · {item.color} · {item.location} · {formatShortDate(item.eventDate)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-[#0F172A]">Recent Lost Reports</h3>
              <button
                type="button"
                onClick={() => onNavigate('report-lost')}
                className="text-xs font-semibold text-[#0284C7] hover:underline"
              >
                + Report Lost
              </button>
            </div>
            {!data ? (
              <LoadingList rows={3} />
            ) : data.recentLost.length === 0 ? (
              <EmptyState
                title="No lost reports"
                description="All clear right now. Report a lost item if something went missing."
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
                {data.recentLost.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectItem('lost', item.id)}
                    className="w-full text-left p-4 flex items-center gap-4 hover:bg-[#F8FAFC] transition-colors"
                  >
                    <ItemImage
                      src={item.images[0]?.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="w-16 h-12 rounded-lg shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A] truncate">
                          {item.title}
                        </span>
                        <StatusText status={item.status} />
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 truncate">
                        {item.category} · {item.color} · {item.location} · {formatShortDate(item.eventDate)}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right rail: AI Matches & Notifications */}
        <div className="lg:col-span-4 space-y-6">
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#0284C7]" />
                <h3 className="text-sm font-bold text-[#0F172A]">Top Matches</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('matches')}
                className="text-xs font-semibold text-[#0284C7] hover:underline"
              >
                View all
              </button>
            </div>
            {data && data.topMatches.length > 0 ? (
              <div className="space-y-3">
                {data.topMatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onNavigate('matches')}
                    className="w-full text-left p-3 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A] truncate">
                        {m.foundItem.title}
                      </span>
                      <span className="font-mono tabular-nums text-xs font-semibold text-[#0284C7] shrink-0">
                        {m.score}%
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-1 truncate">
                      Paired with {m.lostItem.title}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B] leading-relaxed">
                Matches tied to your submitted reports will appear here automatically.
              </p>
            )}
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#475569]" />
                <h3 className="text-sm font-bold text-[#0F172A]">Recent Alerts</h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notifications')}
                className="text-xs font-semibold text-[#0284C7] hover:underline"
              >
                History
              </button>
            </div>
            {data && data.notifications.length > 0 ? (
              <div className="space-y-3">
                {data.notifications.slice(0, 4).map((n) => (
                  <div
                    key={n.id}
                    className={`pb-3 border-b border-[#F1F5F9] last:border-0 last:pb-0 ${
                      !n.isRead ? 'text-[#0F172A]' : 'text-[#64748B]'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-snug">{n.title}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-2">{n.message}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">No alerts yet.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
