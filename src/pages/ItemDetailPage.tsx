import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Calendar, Loader2, Lock, MapPin, ShieldCheck, Sparkles, Tag } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  formatShortDate,
  getVerificationQuestions,
  type AiMatchRecord,
  type CampusItem,
} from '../shared/constants.ts';
import { ItemImage, LoadingList, StatusText } from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

export function ItemDetailPage({
  itemType,
  itemId,
  onBack,
  onSelectItem,
  onNavigate,
  onToast,
}: {
  itemType: 'lost' | 'found';
  itemId: number;
  onBack: () => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onNavigate: (route: AppRoute) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const { user } = useAuth();
  const [item, setItem] = useState<CampusItem | null>(null);
  const [matches, setMatches] = useState<AiMatchRecord[]>([]);
  const [claimsCount, setClaimsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showClaimForm, setShowClaimForm] = useState(false);
  const [proofDetails, setProofDetails] = useState('');
  const [answerMap, setAnswerMap] = useState<Record<number, string>>({});
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        item: CampusItem;
        matches: AiMatchRecord[];
        claimsCount: number;
      }>(`/api/items/${itemType}/${itemId}`);
      setItem(res.item);
      setMatches(res.matches);
      setClaimsCount(res.claimsCount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load item details.');
    } finally {
      setLoading(false);
    }
  }, [itemType, itemId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item || item.itemType !== 'found') return;
    setSubmittingClaim(true);
    try {
      const questions = getVerificationQuestions(item.category);
      const verificationAnswers = questions
        .map((question, idx) => ({
          question,
          answer: (answerMap[idx] ?? '').trim(),
        }))
        .filter((qa) => qa.answer.length > 0);
      const linkedLost = matches.find((m) => m.lostItem.userId === user?.id)?.lostItemId ?? null;
      await apiRequest('/api/claims', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          foundItemId: item.id,
          lostItemId: linkedLost,
          proofDetails,
          verificationAnswers,
          additionalNotes: additionalNotes || null,
        }),
      });
      onToast('success', 'Claim submitted! Once approved, you will receive a one-time handover code.');
      setShowClaimForm(false);
      setProofDetails('');
      setAnswerMap({});
      setAdditionalNotes('');
      await loadDetail();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to submit claim.');
    } finally {
      setSubmittingClaim(false);
    }
  };

  if (loading) return <LoadingList rows={4} />;
  if (error || !item) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A]">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <div className="p-5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
          {error ?? 'Report not found.'}
        </div>
      </div>
    );
  }

  const isOwnerOrAdmin = user && (user.role === 'admin' || user.id === item.userId);
  const canClaim =
    item.itemType === 'found' &&
    item.status !== 'returned' &&
    item.status !== 'archived' &&
    user?.id !== item.userId;

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A]"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to reports</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Image gallery */}
        <div className="lg:col-span-5 space-y-3">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden">
            <ItemImage
              src={item.images[0]?.imageUrl}
              alt={item.title}
              category={item.category}
              className="w-full h-72 sm:h-80"
            />
          </div>
          {item.images.length > 1 && (
            <div className="grid grid-cols-3 gap-2">
              {item.images.slice(1).map((img) => (
                <ItemImage
                  key={img.id}
                  src={img.imageUrl}
                  alt={item.title}
                  category={item.category}
                  className="w-full h-24 rounded-xl border border-[#E2E8F0]"
                />
              ))}
            </div>
          )}
          {item.images[0]?.aiDescription && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 text-xs text-[#475569] space-y-1">
              <div className="font-semibold text-[#0F172A] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
                <span>Photo Observation</span>
              </div>
              <p>{item.images[0].aiDescription}</p>
            </div>
          )}
        </div>

        {/* Details & actions */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-5">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={item.itemType === 'lost' ? 'font-semibold text-[#B91C1C]' : 'font-semibold text-[#15803D]'}>
                  {item.itemType === 'lost' ? 'Lost Item Report' : 'Found Item Report'} · {item.category}
                </span>
                <StatusText status={item.status} />
              </div>
              <h2 className="font-display text-2xl font-bold text-[#0F172A] tracking-tight mt-2">
                {item.title}
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed mt-3">
                {item.description}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E2E8F0] text-sm">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#0284C7] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-[#64748B]">Campus Location</div>
                  <div className="font-medium text-[#0F172A]">{item.location}</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Calendar className="w-4 h-4 text-[#0284C7] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-[#64748B]">Date & Time</div>
                  <div className="font-medium font-mono tabular-nums text-[#0F172A]">
                    {formatShortDate(item.eventDate)}{item.eventTime ? ` · ${item.eventTime}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <Tag className="w-4 h-4 text-[#0284C7] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-[#64748B]">Color & Category</div>
                  <div className="font-medium text-[#0F172A]">
                    {item.color} · {item.category}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0284C7] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-[#64748B]">Reported By</div>
                  <div className="font-medium text-[#0F172A]">
                    {item.reporterName}
                    {item.reporterDepartment ? ` · ${item.reporterDepartment}` : ''}
                  </div>
                </div>
              </div>
            </div>

            {item.aiVisualTags.length > 0 && (
              <div className="pt-4 border-t border-[#E2E8F0] text-xs text-[#64748B]">
                <span className="font-medium text-[#334155]">Visual & semantic tags: </span>
                <span>{item.aiVisualTags.join(' · ')}</span>
              </div>
            )}

            {/* Private notes strictly visible to owner or admin */}
            {isOwnerOrAdmin && item.privateProofNotes && (
              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F172A]">
                  <Lock className="w-3.5 h-3.5 text-[#475569]" />
                  <span>Private Identifying Note (Visible only to you and Admins)</span>
                </div>
                <p className="text-xs text-[#475569]">{item.privateProofNotes}</p>
              </div>
            )}

            {/* Claim button */}
            {canClaim && (
              <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-[#64748B]">
                  {claimsCount > 0
                    ? `${claimsCount} claim request${claimsCount === 1 ? '' : 's'} submitted`
                    : 'Think this belongs to you? Verify ownership privately.'}
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => setShowClaimForm((v) => !v)}
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors whitespace-nowrap"
                  >
                    {showClaimForm ? 'Close Claim Form' : 'Request to Claim Item'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onNavigate('login')}
                    className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg transition-colors whitespace-nowrap"
                  >
                    Sign In to Claim
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline Claim Form */}
          {showClaimForm && (
            <form
              onSubmit={handleClaimSubmit}
              className="bg-white border border-[#BAE6FD] rounded-2xl p-6 space-y-4"
            >
              <div>
                <h3 className="text-base font-bold text-[#0F172A]">Ownership Verification Form</h3>
                <p className="text-xs text-[#64748B] mt-1">
                  Your answers stay strictly private. If approved, you will receive a single-use 6-character handover code to collect the item.
                </p>
              </div>
              <div className="space-y-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Verification Questions ({item.category})
                </div>
                {getVerificationQuestions(item.category).map((q, idx) => (
                  <div key={q}>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      {idx + 1}. {q}
                    </label>
                    <input
                      type="text"
                      required
                      value={answerMap[idx] ?? ''}
                      onChange={(e) =>
                        setAnswerMap((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      placeholder="Enter your answer..."
                      className="w-full px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Additional Identifying Proof Details
                </label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={proofDetails}
                  onChange={(e) => setProofDetails(e.target.value)}
                  placeholder="Describe unique scratches, stickers, inner contents, serial digits, or lock-screen details."
                  className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7] resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                  Preferred Pickup Note (Optional)
                </label>
                <input
                  type="text"
                  value={additionalNotes}
                  onChange={(e) => setAdditionalNotes(e.target.value)}
                  placeholder="e.g. Available after 3:30 PM at Library Desk"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
                />
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowClaimForm(false)}
                  className="px-4 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingClaim}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg inline-flex items-center gap-2 disabled:opacity-60"
                >
                  {submittingClaim && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Submit Claim Request</span>
                </button>
              </div>
            </form>
          )}

          {/* Related AI Matches */}
          <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-bold text-[#0F172A]">
              Possible Matches ({matches.length})
            </h3>
            {matches.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                No strong matches have been linked to this report yet. New reports are compared automatically on submission.
              </p>
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {matches.map((m) => {
                  const other = item.itemType === 'lost' ? m.foundItem : m.lostItem;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectItem(other.itemType, other.id)}
                      className="w-full text-left py-3.5 flex items-center gap-4 hover:bg-[#F8FAFC] transition-colors rounded-lg px-2 -mx-2"
                    >
                      <ItemImage
                        src={other.images[0]?.imageUrl}
                        alt={other.title}
                        category={other.category}
                        className="w-16 h-12 rounded-lg shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#0F172A] truncate">
                            {other.title}
                          </span>
                          <span className="font-mono tabular-nums text-xs font-bold text-[#0284C7] shrink-0">
                            {m.score}%
                          </span>
                        </div>
                        <div className="text-xs text-[#64748B] truncate mt-0.5">
                          {other.location} · {m.analysisMethod === 'gemini' ? 'Gemini AI Analysis' : 'Similarity Estimate'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
