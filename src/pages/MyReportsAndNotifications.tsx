import React, { useCallback, useEffect, useState } from 'react';
import { Archive, Bell, BookmarkPlus, CheckCheck, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  formatRelativeDate,
  formatShortDate,
  type CampusItem,
  type NotificationRecord,
  type WatchlistRecord,
} from '../shared/constants.ts';
import { EmptyState, ItemImage, LoadingList, StatusText } from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

export function MyReportsPage({
  onSelectItem,
  onNavigate,
  onToast,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onNavigate: (route: AppRoute) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [items, setItems] = useState<CampusItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [loading, setLoading] = useState(true);

  const loadMine = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: CampusItem[] }>('/api/items/mine', {
        requireAuthToken: true,
      });
      setItems(res.items);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load your reports.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadMine();
  }, [loadMine]);

  const handleArchive = async (item: CampusItem) => {
    const nextStatus = item.status === 'archived' ? 'open' : 'archived';
    try {
      await apiRequest(`/api/items/${item.itemType}/${item.id}/status`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ status: nextStatus }),
      });
      setItems((prev) =>
        prev.map((i) =>
          i.id === item.id && i.itemType === item.itemType ? { ...i, status: nextStatus } : i,
        ),
      );
      onToast('info', nextStatus === 'archived' ? 'Report archived.' : 'Report reopened.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Status update failed.');
    }
  };

  const visible = items.filter((i) => (filter === 'all' ? true : i.itemType === filter));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-[#E2E8F0]/70 rounded-lg">
          {(['all', 'lost', 'found'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md capitalize transition-colors ${
                filter === tab ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab === 'all' ? 'All Reports' : tab}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('report-lost')}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg whitespace-nowrap"
          >
            + Report Lost
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found')}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg whitespace-nowrap"
          >
            + Report Found
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingList rows={4} />
      ) : visible.length === 0 ? (
        <EmptyState
          title="No reports submitted yet"
          description="Items you report as lost or found will appear here along with live match and return status."
          actionLabel="Report Lost Item"
          onAction={() => onNavigate('report-lost')}
        />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
          {visible.map((item) => (
            <div
              key={`${item.itemType}-${item.id}`}
              className="p-4 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#F8FAFC] transition-colors"
            >
              <button
                type="button"
                onClick={() => onSelectItem(item.itemType, item.id)}
                className="flex items-center gap-4 flex-1 min-w-0 text-left"
              >
                <ItemImage
                  src={item.images[0]?.imageUrl}
                  alt={item.title}
                  category={item.category}
                  className="w-16 h-12 rounded-lg shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F172A] truncate">
                      {item.title}
                    </span>
                    <span className={`text-[11px] font-medium ${item.itemType === 'lost' ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                      {item.itemType === 'lost' ? 'Lost' : 'Found'}
                    </span>
                  </div>
                  <div className="text-xs text-[#64748B] truncate mt-0.5">
                    {item.category} · {item.location} · {formatShortDate(item.eventDate)}
                    {item.isAnonymous ? ' · Posted anonymously' : ''}
                  </div>
                </div>
              </button>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                <StatusText status={item.status} />
                {item.status !== 'returned' && (
                  <button
                    type="button"
                    onClick={() => handleArchive(item)}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg inline-flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>{item.status === 'archived' ? 'Reopen' : 'Archive'}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function NotificationsPage({
  onSelectItem,
  onNavigate,
  onUnreadUpdate,
  onToast,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onNavigate: (route: AppRoute) => void;
  onUnreadUpdate: (count: number) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [watchlist, setWatchlist] = useState<WatchlistRecord[]>([]);
  const [watchCategory, setWatchCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [watchLocation, setWatchLocation] = useState<string>('All');
  const [savingWatch, setSavingWatch] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, wRes] = await Promise.all([
        apiRequest<{ notifications: NotificationRecord[] }>('/api/notifications', {
          requireAuthToken: true,
        }),
        apiRequest<{ subscriptions: WatchlistRecord[] }>('/api/watchlist', {
          requireAuthToken: true,
        }),
      ]);
      setItems(nRes.notifications);
      setWatchlist(wRes.subscriptions);
      onUnreadUpdate(nRes.notifications.filter((n) => !n.isRead).length);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [onUnreadUpdate, onToast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleAddWatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWatch(true);
    try {
      const res = await apiRequest<{ subscription: WatchlistRecord }>('/api/watchlist', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          category: watchCategory,
          location: watchLocation === 'All' ? null : watchLocation,
        }),
      });
      setWatchlist((prev) => {
        const filtered = prev.filter((w) => w.category !== res.subscription.category);
        return [res.subscription, ...filtered];
      });
      onToast('success', `Watching ${watchCategory}${watchLocation === 'All' ? ' across campus' : ` near ${watchLocation}`}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to save watchlist preference.');
    } finally {
      setSavingWatch(false);
    }
  };

  const handleRemoveWatch = async (sub: WatchlistRecord) => {
    try {
      await apiRequest(`/api/watchlist/${sub.id}`, {
        method: 'DELETE',
        requireAuthToken: true,
      });
      setWatchlist((prev) => prev.filter((w) => w.id !== sub.id));
      onToast('info', `Removed ${sub.category} from watchlist.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to remove watchlist item.');
    }
  };

  const markRead = async (n: NotificationRecord) => {
    if (!n.isRead) {
      await apiRequest(`/api/notifications/${n.id}/read`, {
        method: 'PATCH',
        requireAuthToken: true,
      }).catch(() => {});
      const updated = items.map((i) => (i.id === n.id ? { ...i, isRead: true } : i));
      setItems(updated);
      onUnreadUpdate(updated.filter((i) => !i.isRead).length);
    }
    if (n.relatedClaimId) {
      onNavigate('claims');
    } else if (n.relatedMatchId) {
      onNavigate('matches');
    } else if (
      (n.relatedItemType === 'lost' || n.relatedItemType === 'found') &&
      n.relatedItemId
    ) {
      onSelectItem(n.relatedItemType, n.relatedItemId);
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', {
        method: 'PATCH',
        requireAuthToken: true,
      });
      setItems((prev) => prev.map((i) => ({ ...i, isRead: true })));
      onUnreadUpdate(0);
      onToast('success', 'All notifications marked as read.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const unread = items.filter((i) => !i.isRead).length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Notification history */}
      <div className="lg:col-span-8 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs text-[#64748B] font-mono tabular-nums">
            {unread} unread · {items.length} total (duplicates prevented)
          </div>
          {unread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg inline-flex items-center gap-1.5"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        {loading ? (
          <LoadingList rows={4} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No notifications yet"
            description="You will be alerted here about AI matches, watched categories, claim decisions, and verified handovers."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
            {items.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => markRead(n)}
                className={`w-full text-left p-4 flex items-start gap-3.5 hover:bg-[#F8FAFC] transition-colors ${
                  !n.isRead ? 'bg-[#F0F9FF]/60' : ''
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    !n.isRead ? 'bg-[#E0F2FE] text-[#0284C7]' : 'bg-[#F1F5F9] text-[#64748B]'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm ${!n.isRead ? 'font-bold text-[#0F172A]' : 'font-medium text-[#334155]'}`}>
                      {n.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[#64748B] shrink-0">
                      {formatRelativeDate(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-1 leading-relaxed">{n.message}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Category Watchlist Manager */}
      <aside className="lg:col-span-4 space-y-4">
        <div className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <BookmarkPlus className="w-4 h-4 text-[#0284C7] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-[#0F172A]">Category Watchlist</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Get notified automatically when new found items are reported in these categories.
              </p>
            </div>
          </div>

          <form onSubmit={handleAddWatch} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Item Category
              </label>
              <select
                value={watchCategory}
                onChange={(e) => setWatchCategory(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              >
                {ITEM_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Campus Area (Optional)
              </label>
              <select
                value={watchLocation}
                onChange={(e) => setWatchLocation(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              >
                <option value="All">All Campus Locations</option>
                {CAMPUS_LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={savingWatch}
              className="w-full py-2 px-3.5 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors disabled:opacity-60"
            >
              {savingWatch ? 'Saving...' : 'Add Watch Alert'}
            </button>
          </form>

          <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Active Subscriptions ({watchlist.length})
            </div>
            {watchlist.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No watched categories yet. Add one above to receive instant alerts.
              </p>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {watchlist.map((sub) => (
                  <div
                    key={sub.id}
                    className="py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] truncate">{sub.category}</div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {sub.location ? `Near ${sub.location}` : 'All campus locations'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveWatch(sub)}
                      aria-label={`Remove ${sub.category} alert`}
                      className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded-md transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
