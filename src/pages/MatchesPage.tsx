import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { formatShortDate, type AiMatchRecord } from '../shared/constants.ts';
import { EmptyState, ItemImage, LoadingList, ScoreBar, StatusText } from '../components/ui.tsx';

export function MatchesPage({
  onSelectItem,
  onToast,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const { user } = useAuth();
  const [matches, setMatches] = useState<AiMatchRecord[]>([]);
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'gemini' | 'similarity_fallback'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (scope === 'mine' && user) params.set('scope', 'mine');
      if (methodFilter !== 'all') params.set('method', methodFilter);
      const res = await apiRequest<{ matches: AiMatchRecord[] }>(`/api/matches?${params.toString()}`);
      setMatches(res.matches);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load matches.');
    } finally {
      setLoading(false);
    }
  }, [scope, methodFilter, user, onToast]);

  useEffect(() => {
    loadMatches();
  }, [loadMatches]);

  const handleRescan = async () => {
    setScanning(true);
    try {
      const res = await apiRequest<{ newMatches: number; scannedReports: number }>('/api/matches/run', {
        method: 'POST',
        requireAuthToken: true,
      });
      onToast(
        'success',
        `Scanned ${res.scannedReports} open lost reports. ${res.newMatches} new match${res.newMatches === 1 ? '' : 'es'} added.`,
      );
      await loadMatches();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Match scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleDismiss = async (id: number) => {
    try {
      await apiRequest(`/api/matches/${id}/dismiss`, {
        method: 'PATCH',
        requireAuthToken: true,
      });
      setMatches((prev) => prev.filter((m) => m.id !== id));
      onToast('info', 'Match dismissed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to dismiss match.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center p-1 bg-[#F1F5F9] rounded-lg">
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                scope === 'all' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              All Matches
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  scope === 'mine' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                My Items
              </button>
            )}
          </div>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'all' | 'gemini' | 'similarity_fallback')}
            className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
            aria-label="Filter by match source"
          >
            <option value="all">All Match Sources</option>
            <option value="gemini">Gemini AI Analysis</option>
            <option value="similarity_fallback">Similarity Estimates</option>
          </select>
        </div>

        {user && (
          <button
            type="button"
            onClick={handleRescan}
            disabled={scanning}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>{scanning ? 'Scanning Reports...' : 'Run AI Match Scan'}</span>
          </button>
        )}
      </div>

      {/* Transparency note */}
      <div className="text-xs text-[#64748B] flex items-center gap-2 px-1">
        <Sparkles className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
        <span>
          Scores combine semantic wording, category, color, uploaded photographs, campus proximity, and date timing. Each card clearly states whether it is a <strong>Gemini AI Analysis</strong> or a <strong>Similarity Estimate</strong>.
        </span>
      </div>

      {loading ? (
        <LoadingList rows={4} />
      ) : matches.length === 0 ? (
        <EmptyState
          title="No matches found for this filter"
          description="Submit a lost or found item report or run a fresh AI match scan to discover potential pairs."
          actionLabel={user ? 'Run AI Match Scan' : undefined}
          onAction={user ? handleRescan : undefined}
        />
      ) : (
        <div className="space-y-4">
          {matches.map((match) => {
            const expanded = expandedId === match.id;
            const canDismiss =
              user &&
              (user.role === 'admin' ||
                match.lostItem.userId === user.id ||
                match.foundItem.userId === user.id);

            return (
              <article
                key={match.id}
                className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden"
              >
                {/* Header bar */}
                <div className="px-5 py-3.5 border-b border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFC]">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <span className="font-mono tabular-nums text-sm font-bold text-[#0284C7]">
                      {match.score}% match
                    </span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <span className="font-medium text-[#334155]">
                      {match.analysisMethod === 'gemini'
                        ? 'Gemini AI Analysis'
                        : 'Similarity Estimate'}
                    </span>
                    <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
                    <StatusText status={match.status} />
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : match.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#334155] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
                    >
                      {expanded ? 'Hide Breakdown' : 'Score Breakdown'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectItem('found', match.foundItem.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>View Match</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    {canDismiss && match.status === 'suggested' && (
                      <button
                        type="button"
                        onClick={() => handleDismiss(match.id)}
                        className="p-1.5 text-[#94A3B8] hover:text-[#DC2626] rounded-lg hover:bg-white"
                        title="Dismiss match"
                        aria-label="Dismiss match"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Side-by-side comparison */}
                <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Lost side */}
                  <button
                    type="button"
                    onClick={() => onSelectItem('lost', match.lostItem.id)}
                    className="text-left flex gap-4 group min-w-0"
                  >
                    <ItemImage
                      src={match.lostItem.images[0]?.imageUrl}
                      alt={match.lostItem.title}
                      category={match.lostItem.category}
                      className="w-24 h-20 rounded-xl shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-[#B91C1C]">Lost Report</div>
                      <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#0284C7] transition-colors truncate mt-0.5">
                        {match.lostItem.title}
                      </h3>
                      <p className="text-xs text-[#64748B] line-clamp-2 mt-1">
                        {match.lostItem.description}
                      </p>
                      <div className="text-[11px] text-[#64748B] mt-1.5 truncate">
                        {match.lostItem.location} · {match.lostItem.color} · {formatShortDate(match.lostItem.eventDate)}
                      </div>
                    </div>
                  </button>

                  {/* Found side */}
                  <button
                    type="button"
                    onClick={() => onSelectItem('found', match.foundItem.id)}
                    className="text-left flex gap-4 group min-w-0 lg:pl-6 lg:border-l lg:border-[#E2E8F0]"
                  >
                    <ItemImage
                      src={match.foundItem.images[0]?.imageUrl}
                      alt={match.foundItem.title}
                      category={match.foundItem.category}
                      className="w-24 h-20 rounded-xl shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-[#15803D]">Found Report</div>
                      <h3 className="text-sm font-bold text-[#0F172A] group-hover:text-[#0284C7] transition-colors truncate mt-0.5">
                        {match.foundItem.title}
                      </h3>
                      <p className="text-xs text-[#64748B] line-clamp-2 mt-1">
                        {match.foundItem.description}
                      </p>
                      <div className="text-[11px] text-[#64748B] mt-1.5 truncate">
                        {match.foundItem.location} · {match.foundItem.color} · {formatShortDate(match.foundItem.eventDate)}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Matching reasons */}
                <div className="px-5 pb-4 text-xs text-[#475569] flex flex-wrap gap-x-4 gap-y-1">
                  <span className="font-semibold text-[#0F172A]">Why it matched:</span>
                  {match.reasons.map((reason, idx) => (
                    <span key={idx}>{reason}</span>
                  ))}
                </div>

                {/* Expandable factor bars */}
                {expanded && (
                  <div className="px-5 py-4 border-t border-[#E2E8F0] bg-[#F8FAFC] grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                    <ScoreBar label="Text Meaning" value={match.textScore} compact />
                    <ScoreBar label="Category" value={match.categoryScore} compact />
                    <ScoreBar label="Color" value={match.colorScore} compact />
                    <ScoreBar label="Photo Visuals" value={match.imageScore} compact />
                    <ScoreBar label="Location" value={match.locationScore} compact />
                    <ScoreBar label="Timing" value={match.timeScore} compact />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
