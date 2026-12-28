import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  AreaChart,
  Area,
} from 'recharts';
import { Archive, Download, Search, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { generateAnalyticsPdf } from '../lib/pdfReport.ts';
import {
  formatShortDate,
  type CampusItem,
  type ClaimRequestRecord,
  type UserProfile,
} from '../shared/constants.ts';
import { EmptyState, LoadingCards, LoadingList, StatusText } from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

interface AdminOverviewData {
  stats: {
    totalStudents: number;
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    pendingClaims: number;
    returnedItems: number;
  };
  claims: ClaimRequestRecord[];
  reports: CampusItem[];
}

export function AdminDashboardPage({
  onSelectItem,
  onNavigate,
  onToast,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onNavigate: (route: AppRoute) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [reportFilter, setReportFilter] = useState<'all' | 'lost' | 'found' | 'flagged'>('all');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<AdminOverviewData>('/api/admin/overview', {
        requireAuthToken: true,
      });
      setData(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleDeleteReport = async (item: CampusItem) => {
    try {
      await apiRequest(`/api/admin/items/${item.itemType}/${item.id}`, {
        method: 'DELETE',
        requireAuthToken: true,
      });
      setConfirmDeleteKey(null);
      onToast('success', 'Report removed.');
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to remove report.');
    }
  };

  const handleArchiveExpired = async () => {
    try {
      const res = await apiRequest<{ archivedCount: number }>('/api/admin/archive-expired', {
        method: 'POST',
        requireAuthToken: true,
      });
      onToast('info', `Archived ${res.archivedCount} open report${res.archivedCount === 1 ? '' : 's'} older than 45 days.`);
      await loadOverview();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Archive operation failed.');
    }
  };

  const visibleReports = (data?.reports ?? []).filter((r) => {
    if (reportFilter === 'lost') return r.itemType === 'lost';
    if (reportFilter === 'found') return r.itemType === 'found';
    if (reportFilter === 'flagged') return r.isDuplicateFlagged;
    return true;
  });

  const pendingClaims = (data?.claims ?? []).filter((c) => c.status === 'pending');

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      {loading || !data ? (
        <LoadingCards count={6} />
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Students', value: data.stats.totalStudents, route: 'admin-users' as AppRoute },
            { label: 'Lost Reports', value: data.stats.totalLost, route: 'browse' as AppRoute },
            { label: 'Found Reports', value: data.stats.totalFound, route: 'browse' as AppRoute },
            { label: 'AI Matches', value: data.stats.totalMatches, route: 'matches' as AppRoute },
            { label: 'Pending Claims', value: data.stats.pendingClaims, route: 'claims' as AppRoute },
            { label: 'Returned Items', value: data.stats.returnedItems, route: 'claims' as AppRoute },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={() => onNavigate(k.route)}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl p-4 transition-colors"
            >
              <div className="text-[11px] font-medium text-[#64748B] truncate">{k.label}</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#0F172A] mt-1.5">
                {k.value}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Pending Claims Queue */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#0F172A]">Pending Claims Queue</h2>
          <button
            type="button"
            onClick={() => onNavigate('claims')}
            className="text-xs font-semibold text-[#0284C7] hover:underline"
          >
            Open Claim Console
          </button>
        </div>
        {loading ? (
          <LoadingList rows={2} />
        ) : pendingClaims.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 text-xs text-[#64748B]">
            All claim requests have been reviewed.
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
            {pendingClaims.map((claim) => (
              <div key={claim.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#0F172A] truncate">
                    {claim.foundItem.title}
                  </div>
                  <div className="text-xs text-[#64748B] mt-0.5 truncate">
                    Claimant: {claim.claimantName} · {claim.claimantUsn || claim.claimantEmail} · Proof: “{claim.proofDetails}”
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('claims')}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg whitespace-nowrap shrink-0"
                >
                  Review & Decide
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Report Moderation Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center p-1 bg-[#E2E8F0]/70 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Reports' },
                { id: 'lost', label: 'Lost' },
                { id: 'found', label: 'Found' },
                { id: 'flagged', label: 'Duplicate Flags' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportFilter(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  reportFilter === t.id ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleArchiveExpired}
            className="px-3.5 py-2 text-xs font-semibold text-[#334155] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Archive Expired (45d+)</span>
          </button>
        </div>

        {loading ? (
          <LoadingList rows={5} />
        ) : visibleReports.length === 0 ? (
          <EmptyState
            title="No reports in this view"
            description="Switch filters to view other campus reports."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Reporter</th>
                  <th className="px-4 py-3 font-semibold">Location</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {visibleReports.map((item) => (
                  <tr key={`${item.itemType}-${item.id}`} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectItem(item.itemType, item.id)}
                        className="font-semibold text-[#0F172A] hover:text-[#0284C7] text-left"
                      >
                        {item.title}
                      </button>
                      <div className="text-[11px] text-[#64748B]">
                        {item.category} · {item.color}
                        {item.isDuplicateFlagged ? ' · Possible duplicate' : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      <span className={item.itemType === 'lost' ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                        {item.itemType === 'lost' ? 'Lost' : 'Found'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#334155]">
                      {item.reporterName}
                      {item.reporterUsn ? (
                        <span className="font-mono text-[11px] text-[#64748B]"> · {item.reporterUsn}</span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-[#334155]">{item.location}</td>
                    <td className="px-4 py-3"><StatusText status={item.status} /></td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#64748B]">
                      {formatShortDate(item.eventDate)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {confirmDeleteKey === `${item.itemType}-${item.id}` ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteReport(item)}
                            className="px-2 py-1 text-[11px] font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-2 py-1 text-[11px] font-medium text-[#475569] hover:text-[#0F172A] bg-[#F1F5F9] rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(`${item.itemType}-${item.id}`)}
                          className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-lg transition-colors"
                          title="Delete report"
                          aria-label="Delete report"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function AdminUsersPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ users: UserProfile[] }>('/api/admin/users', {
        requireAuthToken: true,
      });
      setUsers(res.users);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const toggleActive = async (u: UserProfile) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      onToast('success', `${u.name} ${u.isActive ? 'deactivated' : 'reactivated'}.`);
      await loadUsers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const toggleRole = async (u: UserProfile) => {
    const nextRole = u.role === 'admin' ? 'student' : 'admin';
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ role: nextRole }),
      });
      onToast('success', `Updated ${u.name} role to ${nextRole}.`);
      await loadUsers();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Role update failed.');
    }
  };

  const filtered = users.filter((u) => {
    if (!search.trim()) return true;
    const hay = `${u.name} ${u.email} ${u.usn ?? ''} ${u.department ?? ''}`.toLowerCase();
    return hay.includes(search.toLowerCase());
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, USN, email, or department..."
            className="w-full pl-9 pr-4 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
          />
        </div>
        <div className="text-xs font-mono tabular-nums text-[#64748B]">
          {filtered.length} account{filtered.length === 1 ? '' : 's'}
        </div>
      </div>

      {loading ? (
        <LoadingList rows={5} />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[760px]">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
              <tr>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">USN</th>
                <th className="px-4 py-3 font-semibold">Department</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((u) => (
                <tr key={u.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#0F172A]">{u.name}</div>
                    <div className="text-[11px] text-[#64748B]">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#334155]">{u.usn ?? '—'}</td>
                  <td className="px-4 py-3 text-[#334155]">
                    {u.department ?? '—'}
                    {u.semester && u.semester !== 'Staff' ? ` · Sem ${u.semester}` : ''}
                  </td>
                  <td className="px-4 py-3 font-medium">
                    <span className={u.role === 'admin' ? 'text-[#0284C7]' : 'text-[#475569]'}>
                      {u.role === 'admin' ? 'Admin' : 'Student'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={u.isActive ? 'text-[#15803D] font-medium' : 'text-[#B91C1C] font-medium'}>
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => toggleRole(u)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-[#334155] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Shield className="w-3 h-3" />
                        <span>{u.role === 'admin' ? 'Make Student' : 'Make Admin'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-[#334155] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {u.isActive ? <UserX className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                        <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

interface AnalyticsData {
  summary: {
    totalStudents: number;
    pendingClaims: number;
    totalLost: number;
    totalFound: number;
    totalMatches: number;
    totalReturns: number;
    averageMatchScore: number;
    recoveryRate: number;
    geminiMatches: number;
    fallbackMatches: number;
  };
  byCategory: Array<{ category: string; lost: number; found: number }>;
  topLostCategories: Array<{ category: string; lost: number; found: number }>;
  byLocation: Array<{ location: string; lost: number; found: number; total: number }>;
  trend: Array<{ date: string; lost: number; found: number; returned: number }>;
  monthly: Array<{ month: string; lost: number; found: number; returned: number }>;
}

export function AdminAnalyticsPage({
  onToast,
}: {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<AnalyticsData>('/api/admin/analytics', { requireAuthToken: true })
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) onToast('error', err instanceof Error ? err.message : 'Unable to load analytics.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onToast]);

  const handleExportPdf = () => {
    if (!data) return;
    setExporting(true);
    try {
      generateAnalyticsPdf(data);
      onToast('success', 'Styled analytics PDF report downloaded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not generate PDF report.');
    } finally {
      setExporting(false);
    }
  };

  if (loading || !data) return <LoadingCards count={6} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#64748B]">
          Live statistics calculated directly from PostgreSQL records.
        </p>
        <button
          type="button"
          onClick={handleExportPdf}
          disabled={exporting}
          className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg inline-flex items-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span>{exporting ? 'Generating PDF...' : 'Download PDF Report'}</span>
        </button>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { label: 'Students', value: data.summary.totalStudents, sub: 'Registered accounts' },
          { label: 'Lost Reports', value: data.summary.totalLost, sub: 'All-time logged' },
          { label: 'Found Reports', value: data.summary.totalFound, sub: 'All-time logged' },
          { label: 'AI Matches', value: data.summary.totalMatches, sub: `${data.summary.averageMatchScore}% avg score` },
          { label: 'Pending Claims', value: data.summary.pendingClaims, sub: 'Awaiting review' },
          { label: 'Returned Items', value: data.summary.totalReturns, sub: `${data.summary.recoveryRate}% recovery` },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E2E8F0] rounded-xl p-4">
            <div className="text-[11px] font-medium text-[#64748B]">{kpi.label}</div>
            <div className="font-mono tabular-nums text-2xl font-bold text-[#0F172A] mt-1">
              {kpi.value}
            </div>
            <div className="text-[11px] text-[#64748B] mt-0.5 truncate">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* 6-Month Monthly Statistics */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-bold text-[#0F172A]">Monthly Statistics (Last 6 Months)</h2>
            <p className="text-xs text-[#64748B] mt-0.5">Monthly lost, found, and verified returned item totals.</p>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#64748B]">
            Gemini: {data.summary.geminiMatches} · Fallback: {data.summary.fallbackMatches}
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.monthly} margin={{ top: 5, right: 16, left: -12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="lost" name="Lost" fill="#D97706" radius={[4, 4, 0, 0]} />
              <Bar dataKey="found" name="Found" fill="#0284C7" radius={[4, 4, 0, 0]} />
              <Bar dataKey="returned" name="Returned" fill="#16A34A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Side-by-side Commonly Lost Categories & Location Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6">
          <h3 className="text-base font-bold text-[#0F172A]">Commonly Lost Items by Category</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">Ranked by lost report frequency across campus.</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topLostCategories} margin={{ top: 5, right: 12, left: -16, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="category" tick={{ fontSize: 10, fill: '#64748B' }} angle={-22} textAnchor="end" interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="lost" name="Lost" fill="#0F172A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="found" name="Found" fill="#0284C7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6">
          <h3 className="text-base font-bold text-[#0F172A]">Location-Based Analytics</h3>
          <p className="text-xs text-[#64748B] mt-0.5 mb-5">Lost vs. found report volume by campus building.</p>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.byLocation} layout="vertical" margin={{ top: 5, right: 16, left: 20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="location" tick={{ fontSize: 11, fill: '#334155' }} width={104} />
                <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="lost" name="Lost" fill="#D97706" radius={[0, 4, 4, 0]} />
                <Bar dataKey="found" name="Found" fill="#0284C7" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* 11-Day Activity Trend */}
      <section className="bg-white border border-[#E2E8F0] rounded-2xl p-6">
        <h2 className="text-base font-bold text-[#0F172A]">Recent Daily Activity (Last 11 Days)</h2>
        <p className="text-xs text-[#64748B] mt-0.5 mb-5">Short-term daily lost, found, and returned item flow.</p>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.trend} margin={{ top: 5, right: 16, left: -12, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip contentStyle={{ borderRadius: 10, borderColor: '#E2E8F0', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="lost" name="Lost" stroke="#0F172A" fill="#0F172A" fillOpacity={0.12} strokeWidth={2} />
              <Area type="monotone" dataKey="found" name="Found" stroke="#0284C7" fill="#0284C7" fillOpacity={0.18} strokeWidth={2} />
              <Area type="monotone" dataKey="returned" name="Returned" stroke="#16A34A" fill="#16A34A" fillOpacity={0.18} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
