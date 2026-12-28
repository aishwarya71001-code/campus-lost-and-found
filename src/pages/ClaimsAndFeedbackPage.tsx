import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, Loader2, Lock, Star, XCircle } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import {
  formatRelativeDate,
  type ClaimRequestRecord,
  type FeedbackRecord,
  type ReturnedItemRecord,
} from '../shared/constants.ts';
import { EmptyState, ItemImage, LoadingList, StatusText } from '../components/ui.tsx';

export function ClaimsPage({
  onSelectItem,
  onToast,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState<'claims' | 'returns' | 'feedback'>('claims');
  const [claims, setClaims] = useState<ClaimRequestRecord[]>([]);
  const [returns, setReturns] = useState<ReturnedItemRecord[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [handoverLocation, setHandoverLocation] = useState('Campus Security Desk');
  const [busyId, setBusyId] = useState<number | null>(null);

  const [verifyCodeMap, setVerifyCodeMap] = useState<Record<number, string>>({});
  const [verifyLocationMap, setVerifyLocationMap] = useState<Record<number, string>>({});
  const [verifyingId, setVerifyingId] = useState<number | null>(null);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingFb, setSubmittingFb] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, rRes, fRes] = await Promise.all([
        apiRequest<{ claims: ClaimRequestRecord[] }>('/api/claims', { requireAuthToken: true }),
        apiRequest<{ returns: ReturnedItemRecord[] }>('/api/returns', { requireAuthToken: true }),
        apiRequest<{ feedback: FeedbackRecord[] }>('/api/feedback', { requireAuthToken: true }),
      ]);
      setClaims(cRes.claims);
      setReturns(rRes.returns);
      setFeedbackList(fRes.feedback);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to load claims data.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleDecision = async (claimId: number, decision: 'approved' | 'rejected') => {
    setBusyId(claimId);
    try {
      await apiRequest(`/api/claims/${claimId}/review`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({
          decision,
          reviewNotes,
          handoverLocation,
        }),
      });
      onToast(
        'success',
        decision === 'approved'
          ? 'Claim approved! A one-time handover code was issued to the claimant.'
          : 'Claim rejected and claimant notified.',
      );
      setReviewingId(null);
      setReviewNotes('');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyHandover = async (claimId: number) => {
    const code = (verifyCodeMap[claimId] ?? '').trim().toUpperCase();
    if (code.length < 4) {
      onToast('error', 'Enter the 6-character handover code from the claimant.');
      return;
    }
    setVerifyingId(claimId);
    try {
      await apiRequest(`/api/claims/${claimId}/verify-handover`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          code,
          handoverLocation: (verifyLocationMap[claimId] ?? 'Campus Security Desk').trim() || 'Campus Security Desk',
        }),
      });
      onToast('success', 'Handover code verified! Item has been permanently marked as returned.');
      setVerifyCodeMap((prev) => ({ ...prev, [claimId]: '' }));
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setVerifyingId(null);
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onToast('success', `Copied handover code ${code}`);
    } catch {
      onToast('info', `Handover code: ${code}`);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingFb(true);
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ rating, comment }),
      });
      setComment('');
      onToast('success', 'Thank you for sharing your CampusFind feedback.');
      await loadAll();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to submit feedback.');
    } finally {
      setSubmittingFb(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center p-1 bg-[#E2E8F0]/70 rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('claims')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            tab === 'claims' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Claim Requests ({claims.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('returns')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            tab === 'returns' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Return History ({returns.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('feedback')}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            tab === 'feedback' ? 'bg-white text-[#0F172A] shadow-sm' : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Feedback
        </button>
      </div>

      {loading ? (
        <LoadingList rows={4} />
      ) : tab === 'claims' ? (
        claims.length === 0 ? (
          <EmptyState
            title="No claim requests yet"
            description="Claims you submit or claims on items you found will appear here for private verification."
          />
        ) : (
          <div className="space-y-4">
            {claims.map((claim) => {
              const canReview =
                claim.status === 'pending' &&
                user &&
                (user.role === 'admin' || claim.foundItem.userId === user.id);

              return (
                <div
                  key={claim.id}
                  className="bg-white border border-[#E2E8F0] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onSelectItem('found', claim.foundItem.id)}
                      className="flex items-start gap-4 text-left min-w-0"
                    >
                      <ItemImage
                        src={claim.foundItem.images[0]?.imageUrl}
                        alt={claim.foundItem.title}
                        category={claim.foundItem.category}
                        className="w-20 h-16 rounded-xl shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs text-[#64748B]">
                          {claim.foundItem.category} · {claim.foundItem.location} · {formatRelativeDate(claim.createdAt)}
                        </div>
                        <h3 className="text-base font-bold text-[#0F172A] truncate mt-0.5">
                          {claim.foundItem.title}
                        </h3>
                        <div className="text-xs text-[#475569] mt-1">
                          Claimant: <strong className="text-[#0F172A]">{claim.claimantName}</strong>
                          {claim.claimantUsn ? ` (${claim.claimantUsn})` : ''}
                          {claim.claimantDepartment ? ` · ${claim.claimantDepartment}` : ''}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-3 shrink-0">
                      <StatusText status={claim.status} />
                      {canReview && (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewingId(reviewingId === claim.id ? null : claim.id)
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg whitespace-nowrap"
                        >
                          {reviewingId === claim.id ? 'Close' : 'Review Proof'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Private proof block */}
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#334155]">
                      <Lock className="w-3.5 h-3.5 text-[#64748B]" />
                      <span>Private Proof of Ownership</span>
                    </div>
                    {claim.verificationAnswers && claim.verificationAnswers.length > 0 && (
                      <div className="space-y-1.5 border-b border-[#E2E8F0] pb-2">
                        {claim.verificationAnswers.map((qa, idx) => (
                          <div key={idx} className="text-xs">
                            <span className="text-[#64748B]">{qa.question}</span>
                            <div className="font-medium text-[#0F172A] mt-0.5">{qa.answer}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    <p className="text-xs text-[#475569] leading-relaxed">{claim.proofDetails}</p>
                    {claim.additionalNotes && (
                      <p className="text-xs text-[#64748B] pt-1">Note: {claim.additionalNotes}</p>
                    )}
                  </div>

                  {/* One-time Handover Code Section */}
                  {claim.status === 'approved' && !claim.handoverVerifiedAt && (
                    <div className="p-4 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#0369A1]">
                          <KeyRound className="w-4 h-4" />
                          <span>One-Time Handover Verification Required</span>
                        </div>
                        {claim.handoverExpiresAt && (
                          <span className="text-[11px] font-mono text-[#64748B]">
                            Expires {formatRelativeDate(claim.handoverExpiresAt)}
                          </span>
                        )}
                      </div>

                      {claim.handoverCode && (user?.id === claim.claimantId || user?.role === 'admin') && (
                        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#BAE6FD] rounded-lg px-4 py-2.5">
                          <div>
                            <div className="text-[11px] text-[#64748B]">
                              {user?.id === claim.claimantId
                                ? 'Show this code at pickup to finalize your return:'
                                : 'Issued handover code (keep confidential — verify in person):'}
                            </div>
                            <div className="font-mono text-xl font-bold tracking-[0.2em] text-[#0F172A] mt-0.5">
                              {claim.handoverCode}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyCode(claim.handoverCode!)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#0369A1] bg-[#E0F2FE] hover:bg-[#BAE6FD] rounded-lg inline-flex items-center gap-1.5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </button>
                        </div>
                      )}

                      {user && (user.role === 'admin' || claim.foundItem.userId === user.id) && (
                        <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 pt-1">
                          <input
                            type="text"
                            maxLength={10}
                            value={verifyCodeMap[claim.id] ?? ''}
                            onChange={(e) =>
                              setVerifyCodeMap((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value.toUpperCase(),
                              }))
                            }
                            placeholder="Enter 6-char code"
                            className="px-3 py-2 text-xs font-mono uppercase bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
                          />
                          <input
                            type="text"
                            value={verifyLocationMap[claim.id] ?? 'Campus Security Desk'}
                            onChange={(e) =>
                              setVerifyLocationMap((prev) => ({
                                ...prev,
                                [claim.id]: e.target.value,
                              }))
                            }
                            placeholder="Handover location"
                            className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
                          />
                          <button
                            type="button"
                            disabled={verifyingId === claim.id}
                            onClick={() => handleVerifyHandover(claim.id)}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                          >
                            {verifyingId === claim.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            )}
                            <span>Verify & Finalize Return</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {claim.handoverVerifiedAt && (
                    <div className="text-xs text-[#15803D] font-medium flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Handover verified with one-time code on {formatRelativeDate(claim.handoverVerifiedAt)}.</span>
                    </div>
                  )}

                  {claim.reviewNotes && (
                    <div className="text-xs text-[#475569]">
                      <strong className="text-[#0F172A]">Decision note ({claim.reviewerName ?? 'Reviewer'}):</strong>{' '}
                      {claim.reviewNotes}
                    </div>
                  )}

                  {reviewingId === claim.id && canReview && (
                    <div className="pt-4 border-t border-[#E2E8F0] space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#334155] mb-1">
                            Pickup Location
                          </label>
                          <input
                            type="text"
                            value={handoverLocation}
                            onChange={(e) => setHandoverLocation(e.target.value)}
                            className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
                          />
                        </div>
                        <div className="text-[11px] text-[#64748B] flex items-end pb-2">
                          Approving generates a single-use 6-character code required before marking the item returned.
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="Add verification remarks for the claimant..."
                        className="w-full px-3 py-2 text-xs border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7] resize-none"
                      />
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => handleDecision(claim.id, 'rejected')}
                          className="px-3.5 py-2 text-xs font-semibold text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] hover:bg-[#FEE2E2] rounded-lg inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject Claim</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === claim.id}
                          onClick={() => handleDecision(claim.id, 'approved')}
                          className="px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg inline-flex items-center gap-1.5"
                        >
                          {busyId === claim.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>Approve & Issue Code</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'returns' ? (
        returns.length === 0 ? (
          <EmptyState
            title="No completed returns yet"
            description="Verified item handovers will be permanently recorded here."
          />
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Item</th>
                  <th className="px-4 py-3 font-semibold">Owner</th>
                  <th className="px-4 py-3 font-semibold">Finder</th>
                  <th className="px-4 py-3 font-semibold">Handover Point</th>
                  <th className="px-4 py-3 font-semibold">Verified By</th>
                  <th className="px-4 py-3 font-semibold text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {returns.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-medium text-[#0F172A]">
                      {r.itemTitle}
                      <div className="text-[11px] font-normal text-[#64748B]">{r.itemCategory}</div>
                    </td>
                    <td className="px-4 py-3 text-[#334155]">{r.ownerName}</td>
                    <td className="px-4 py-3 text-[#334155]">{r.finderName}</td>
                    <td className="px-4 py-3 text-[#334155]">{r.handoverLocation}</td>
                    <td className="px-4 py-3 text-[#334155]">{r.verifiedByName}</td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#64748B] text-right">
                      {formatRelativeDate(r.returnedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleFeedbackSubmit}
            className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-2xl p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-[#0F172A]">Share Feedback</h3>
              <p className="text-xs text-[#64748B] mt-1">
                Help improve CampusFind matching accuracy and handover experience.
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-2">Rating</label>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 focus:outline-none"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-5 h-5 ${
                        star <= rating
                          ? 'fill-[#D97706] text-[#D97706]'
                          : 'text-[#CBD5E1]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">Comment</label>
              <textarea
                required
                minLength={5}
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Tell us about your lost, found, or claim experience..."
                className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7] resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={submittingFb}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors"
            >
              {submittingFb ? 'Submitting...' : 'Submit Feedback'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h3 className="text-sm font-bold text-[#0F172A]">
              {user?.role === 'admin' ? 'All Student Feedback' : 'Your Submitted Feedback'}
            </h3>
            {feedbackList.length === 0 ? (
              <EmptyState
                title="No feedback submitted yet"
                description="Share how CampusFind worked for you using the form on the left."
              />
            ) : (
              <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0]">
                {feedbackList.map((fb) => (
                  <div key={fb.id} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F172A]">{fb.userName}</span>
                      <span className="font-mono tabular-nums text-[#64748B]">
                        {fb.rating}/5 · {formatRelativeDate(fb.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] leading-relaxed">{fb.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
