import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, MapPin, Sparkles, Upload, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  ITEM_COLORS,
  type CampusItem,
} from '../shared/constants.ts';
import { CampusMap } from '../components/CampusMap.tsx';
import type { AppRoute } from '../components/Layout.tsx';

interface DuplicateSuggestion {
  id: number;
  title: string;
  location: string;
  category: string;
  date: string;
  similarity: number;
}

interface ImageAnalysis {
  suggestedCategory: string;
  dominantColor: string;
  objectLabel: string;
  visualTags: string[];
  description: string;
  method: 'gemini' | 'similarity_fallback';
}

export function ReportFormPage({
  itemType,
  initialLocation,
  onNavigate,
  onSubmitted,
  onToast,
}: {
  itemType: 'lost' | 'found';
  initialLocation?: string | null;
  onNavigate: (route: AppRoute) => void;
  onSubmitted: (type: 'lost' | 'found', id: number, matchesCreated: number) => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const isLost = itemType === 'lost';
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[2]);
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string>(ITEM_COLORS[0]);
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('');
  const [location, setLocation] = useState<string>(() =>
    initialLocation && CAMPUS_LOCATIONS.includes(initialLocation as (typeof CAMPUS_LOCATIONS)[number])
      ? initialLocation
      : CAMPUS_LOCATIONS[0],
  );
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [privateProofNotes, setPrivateProofNotes] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);

  const [images, setImages] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<ImageAnalysis | null>(null);
  const [descriptionAutoFilled, setDescriptionAutoFilled] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateSuggestion[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setDuplicates([]);
  }, [itemType]);

  useEffect(() => {
    if (initialLocation && CAMPUS_LOCATIONS.includes(initialLocation as (typeof CAMPUS_LOCATIONS)[number])) {
      setLocation(initialLocation);
    }
  }, [initialLocation]);

  // Lightweight duplicate detection check when user finishes typing title/description
  useEffect(() => {
    if (title.trim().length < 4) {
      setDuplicates([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest<{ duplicates: DuplicateSuggestion[] }>('/api/items/check-duplicate', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          itemType,
          title,
          category,
          location,
          color,
          description,
        }),
      })
        .then((res) => setDuplicates(res.duplicates))
        .catch(() => {});
    }, 600);
    return () => clearTimeout(timer);
  }, [itemType, title, category, location, color, description]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please upload a JPEG, PNG, or WebP photograph.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image size must be 5 MB or smaller.');
      return;
    }
    if (images.length >= 3) {
      setError('You can attach up to 3 photographs per report.');
      return;
    }

    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setImages((prev) => [...prev, dataUrl]);

      // Run AI image recognition on the first uploaded photograph
      if (images.length === 0) {
        setAnalyzing(true);
        try {
          const res = await apiRequest<{ analysis: ImageAnalysis }>('/api/ai/analyze-image', {
            method: 'POST',
            requireAuthToken: true,
            body: JSON.stringify({ imageDataUrl: dataUrl }),
          });
          setAiAnalysis(res.analysis);
          if (res.analysis.method === 'gemini') {
            if (ITEM_CATEGORIES.includes(res.analysis.suggestedCategory as (typeof ITEM_CATEGORIES)[number])) {
              setCategory(res.analysis.suggestedCategory);
            }
            if (ITEM_COLORS.includes(res.analysis.dominantColor as (typeof ITEM_COLORS)[number])) {
              setColor(res.analysis.dominantColor);
            }
            if (!title.trim() && res.analysis.objectLabel && res.analysis.objectLabel !== 'Uploaded item photo') {
              setTitle(res.analysis.objectLabel);
            }
            if (res.analysis.description && (!description.trim() || descriptionAutoFilled)) {
              setDescription(res.analysis.description);
              setDescriptionAutoFilled(true);
            }
            onToast('info', `Image scanned: suggested ${res.analysis.suggestedCategory} (${res.analysis.dominantColor}). You can edit every field.`);
          } else {
            onToast('info', 'AI vision is unavailable right now — please enter item details manually.');
          }
        } catch {
          onToast('info', 'Image analysis skipped — please confirm item details manually.');
        } finally {
          setAnalyzing(false);
        }
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const removeImage = (idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
    if (idx === 0) setAiAnalysis(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = isLost ? '/api/lost-items' : '/api/found-items';
      const res = await apiRequest<{
        item: CampusItem;
        matchesCreated: number;
        duplicateFlagged: boolean;
      }>(endpoint, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          title,
          category,
          description,
          color,
          eventDate,
          eventTime: eventTime || null,
          location,
          privateProofNotes: privateProofNotes || null,
          isAnonymous,
          aiSuggestedCategory: aiAnalysis?.suggestedCategory ?? null,
          aiVisualTags: aiAnalysis?.visualTags ?? [],
          imageDataUrls: images,
          imageAnalysis: aiAnalysis
            ? {
                objectLabel: aiAnalysis.objectLabel,
                dominantColor: aiAnalysis.dominantColor,
                description: aiAnalysis.description,
              }
            : undefined,
        }),
      });

      const matchNote =
        res.matchesCreated > 0
          ? ` Found ${res.matchesCreated} possible match${res.matchesCreated > 1 ? 'es' : ''}!`
          : '';
      onToast(
        'success',
        `${isLost ? 'Lost' : 'Found'} item report submitted.${matchNote}`,
      );
      onSubmitted(itemType, res.item.id, res.matchesCreated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
      <div className="bg-white border border-[#E2E8F0] rounded-2xl p-6 sm:p-8 space-y-6">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0F172A]">
            {isLost ? 'Report a Lost Item' : 'Report a Found Item'}
          </h2>
          <p className="text-sm text-[#64748B] mt-1">
            {isLost
              ? 'Provide clear details and an optional photo. CampusFind immediately compares your report against open found items.'
              : 'Log where and when you found this belonging. Our matching engine will alert matching owners without exposing private desk notes.'}
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
            {error}
          </div>
        )}

        {/* Duplicate warning */}
        {duplicates.length > 0 && (
          <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#92400E]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Similar {isLost ? 'lost' : 'found'} report already exists</span>
            </div>
            <div className="space-y-1 text-xs text-[#78350F]">
              {duplicates.map((d) => (
                <div key={d.id}>
                  “{d.title}” · {d.location} · {d.date} ({d.similarity}% similar)
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Photo upload + AI recognition */}
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-[#334155]">
            Item Photograph (Optional, up to 3 — JPEG, PNG, or WebP)
          </label>
          <div className="flex flex-wrap items-start gap-3">
            {images.map((src, idx) => (
              <div
                key={idx}
                className="relative w-28 h-24 rounded-xl overflow-hidden border border-[#CBD5E1] bg-[#F1F5F9]"
              >
                <img src={src} alt={`Upload ${idx + 1}`} className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => removeImage(idx)}
                  className="absolute top-1 right-1 w-6 h-6 rounded-full bg-[#0F172A]/80 text-white flex items-center justify-center hover:bg-[#0F172A]"
                  aria-label="Remove image"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            {images.length < 3 && (
              <label className="w-28 h-24 rounded-xl border border-dashed border-[#94A3B8] hover:border-[#0284C7] hover:bg-[#F0F9FF] transition-colors flex flex-col items-center justify-center gap-1.5 cursor-pointer text-[#475569]">
                <Upload className="w-4 h-4" />
                <span className="text-[11px] font-medium">Upload Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {analyzing && (
            <div className="flex items-center gap-2 text-xs text-[#0284C7]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Analyzing photograph for category, dominant color, and visual tags...</span>
            </div>
          )}

          {aiAnalysis && !analyzing && (
            <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#0369A1]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {aiAnalysis.method === 'gemini'
                    ? 'AI Image Recognition Complete'
                    : 'Manual Category Confirmation Recommended'}
                </span>
              </div>
              <div className="text-[#334155]">
                Detected: <strong>{aiAnalysis.objectLabel}</strong> · Category: <strong>{aiAnalysis.suggestedCategory}</strong> · Color: <strong>{aiAnalysis.dominantColor}</strong>
              </div>
              {aiAnalysis.visualTags.length > 0 && (
                <div className="text-[#64748B]">
                  Visual cues: {aiAnalysis.visualTags.join(' · ')}
                </div>
              )}
              <div className="text-[11px] text-[#64748B]">
                You can manually change the category or color fields below at any time.
              </div>
            </div>
          )}
        </div>

        {/* Core fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              Item Name
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isLost ? 'e.g. Black Bluetooth Earbuds' : 'e.g. Black Wireless Earphones in Case'}
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
            >
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              Primary Color
            </label>
            <select
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
            >
              {ITEM_COLORS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#334155]">
                {isLost ? 'Location Last Seen' : 'Location Found'}
              </label>
              <button
                type="button"
                onClick={() => setShowMapPicker((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0284C7] hover:underline"
              >
                <MapPin className="w-3 h-3" />
                <span>{showMapPicker ? 'Hide Map' : 'Pick on Map'}</span>
              </button>
            </div>
            <select
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
            >
              {CAMPUS_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                {isLost ? 'Date Lost' : 'Date Found'}
              </label>
              <input
                type="date"
                required
                value={eventDate}
                max={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#334155] mb-1.5">
                Approx Time
              </label>
              <input
                type="time"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-mono border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
              />
            </div>
          </div>

          {showMapPicker && (
            <div className="sm:col-span-2">
              <CampusMap
                selectedLocation={location}
                onSelectLocation={(loc) => {
                  setLocation(loc);
                  setShowMapPicker(false);
                }}
                mode="picker"
              />
            </div>
          )}

          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-[#334155]">
                Detailed Description
              </label>
              {descriptionAutoFilled && (
                <span className="text-[11px] font-medium text-[#0284C7]">
                  AI-drafted · Editable
                </span>
              )}
            </div>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (descriptionAutoFilled) setDescriptionAutoFilled(false);
              }}
              placeholder={
                isLost
                  ? 'Describe brand, shape, case, scratches, and exact spot last seen.'
                  : 'Describe the item clearly without revealing secret serial numbers or contents.'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7] resize-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#334155] mb-1.5">
              {isLost
                ? 'Private Identifying Information (Hidden from public)'
                : 'Private Storage / Verification Note (Hidden from public)'}
            </label>
            <textarea
              rows={2}
              value={privateProofNotes}
              onChange={(e) => setPrivateProofNotes(e.target.value)}
              placeholder={
                isLost
                  ? 'e.g. Unique sticker, initials inside lid, wallpaper, or serial digits for admin verification.'
                  : 'e.g. Deposited at Library Front Desk locker #4, card inside sleeve, etc.'
              }
              className="w-full px-3.5 py-2.5 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7] resize-none"
            />
          </div>
        </div>

        {/* Anonymous toggle */}
        <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer">
          <input
            type="checkbox"
            checked={isAnonymous}
            onChange={(e) => setIsAnonymous(e.target.checked)}
            className="mt-0.5 w-4 h-4 accent-[#0284C7]"
          />
          <div>
            <div className="text-sm font-medium text-[#0F172A]">Post anonymously on public listings</div>
            <div className="text-xs text-[#64748B]">
              Hides your name and department from other students while keeping your account verified with administrators.
            </div>
          </div>
        </label>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="px-4 py-2.5 text-sm font-medium text-[#475569] hover:text-[#0F172A]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || analyzing}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0284C7] hover:bg-[#0369A1] rounded-lg transition-colors inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {submitting
                ? 'Saving & Running Match Scan...'
                : isLost
                  ? 'Submit Lost Item & Find Matches'
                  : 'Submit Found Item & Find Matches'}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
}
