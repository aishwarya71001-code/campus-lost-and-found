import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  formatShortDate,
  type CampusItem,
} from '../shared/constants.ts';
import { EmptyState, ItemImage, LoadingList, StatusText } from '../components/ui.tsx';

interface SmartSearchMeta {
  parsed: {
    keywords: string[];
    category: string | null;
    color: string | null;
    location: string | null;
    itemType: 'all' | 'lost' | 'found';
    dateFrom: string | null;
    dateTo: string | null;
    explanation: string;
    method: 'gemini' | 'similarity_fallback';
  };
  query: string;
}

const EXAMPLE_QUERIES = [
  'black earbuds near library',
  'blue backpack lost last week',
  'water bottle found in canteen',
  'brown leather wallet',
];

export function BrowseItemsPage({
  onSelectItem,
  onReportLost,
  onReportFound,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onReportLost: () => void;
  onReportFound: () => void;
}) {
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [category, setCategory] = useState('All');
  const [location, setLocation] = useState('All');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [smartActive, setSmartActive] = useState(false);
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartMeta, setSmartMeta] = useState<SmartSearchMeta | null>(null);

  const [items, setItems] = useState<CampusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runSmartSearch = useCallback(
    async (rawQuery: string) => {
      const clean = rawQuery.trim();
      if (!clean) {
        setSmartActive(false);
        setSmartMeta(null);
        return;
      }
      setSmartLoading(true);
      setLoading(true);
      setError(null);
      setSmartActive(true);
      try {
        const res = await apiRequest<{
          items: CampusItem[];
          parsed: SmartSearchMeta['parsed'];
        }>('/api/items/smart-search', {
          method: 'POST',
          body: JSON.stringify({
            query: clean,
            type: typeFilter,
            category,
            location,
            dateFrom,
            dateTo,
          }),
        });
        setItems(res.items);
        setSmartMeta({ parsed: res.parsed, query: clean });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to execute smart search.');
      } finally {
        setSmartLoading(false);
        setLoading(false);
      }
    },
    [typeFilter, category, location, dateFrom, dateTo],
  );

  // Regular live filtering when AI Smart Search mode is not pinned
  useEffect(() => {
    if (smartActive) return;
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      params.set('type', typeFilter);
      if (category !== 'All') params.set('category', category);
      if (location !== 'All') params.set('location', location);
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('q', search.trim());
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);

      apiRequest<{ items: CampusItem[] }>(`/api/items?${params.toString()}`)
        .then((res) => {
          if (active) setItems(res.items);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'Unable to load reports.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [smartActive, typeFilter, category, location, status, search, dateFrom, dateTo]);

  const clearFilters = () => {
    setCategory('All');
    setLocation('All');
    setStatus('all');
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setTypeFilter('all');
    setSmartActive(false);
    setSmartMeta(null);
  };

  const exitSmartMode = () => {
    setSmartActive(false);
    setSmartMeta(null);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Segmented type control */}
          <div className="flex items-center p-1 bg-[#F1F5F9] rounded-lg shrink-0">
            {(
              [
                { id: 'all', label: 'All Items' },
                { id: 'found', label: 'Found' },
                { id: 'lost', label: 'Lost' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setTypeFilter(tab.id);
                  if (smartActive) exitSmartMode();
                }}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  typeFilter === tab.id
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <form
            className="relative flex-1 min-w-0 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runSmartSearch(search);
            }}
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (smartActive && e.target.value.trim() === '') exitSmartMode();
                }}
                placeholder='Try: "black earbuds lost near library yesterday"...'
                className="w-full pl-9 pr-4 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0284C7]/25 focus:border-[#0284C7]"
              />
            </div>
            <button
              type="submit"
              disabled={smartLoading || !search.trim()}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {smartLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>AI Search</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              showFilters
                ? 'bg-[#0F172A] text-white border-[#0F172A]'
                : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
          </button>
        </div>

        {/* Example NL prompts */}
        {!smartActive && !search.trim() && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-[#94A3B8] mr-1">Smart examples:</span>
            {EXAMPLE_QUERIES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setSearch(ex);
                  void runSmartSearch(ex);
                }}
                className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-medium text-[#475569] hover:border-[#0284C7] hover:text-[#0369A1] transition-colors"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {/* Active AI Smart Search summary banner */}
        {smartActive && smartMeta && (
          <div className="p-3.5 rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#0284C7]" />
                <span className="font-semibold text-[#0369A1]">
                  AI Smart Search ({smartMeta.parsed.method === 'gemini' ? 'Gemini NL Parser' : 'Semantic Fallback'})
                </span>
                <span className="text-[#64748B]">· “{smartMeta.query}”</span>
              </div>
              <p className="text-[#334155]">{smartMeta.parsed.explanation}</p>
              <div className="flex flex-wrap gap-2 pt-0.5 text-[11px] font-medium text-[#0369A1]">
                {smartMeta.parsed.category && <span>Category: {smartMeta.parsed.category}</span>}
                {smartMeta.parsed.color && <span>· Color: {smartMeta.parsed.color}</span>}
                {smartMeta.parsed.location && <span>· Location: {smartMeta.parsed.location}</span>}
                {smartMeta.parsed.dateFrom && <span>· From: {smartMeta.parsed.dateFrom}</span>}
                {smartMeta.parsed.dateTo && <span>· To: {smartMeta.parsed.dateTo}</span>}
              </div>
            </div>
            <button
              type="button"
              onClick={exitSmartMode}
              className="px-3 py-1.5 text-xs font-semibold text-[#0369A1] bg-white border border-[#BAE6FD] hover:bg-[#E0F2FE] rounded-lg inline-flex items-center gap-1 shrink-0 self-start sm:self-center"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear AI Mode</span>
            </button>
          </div>
        )}

        {showFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-3 border-t border-[#E2E8F0]">
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                if (smartActive) exitSmartMode();
              }}
              className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              aria-label="Filter by category"
            >
              <option value="All">All Categories</option>
              {ITEM_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>

            <select
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (smartActive) exitSmartMode();
              }}
              className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              aria-label="Filter by campus location"
            >
              <option value="All">All Locations</option>
              {CAMPUS_LOCATIONS.map((loc) => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                if (smartActive) exitSmartMode();
              }}
              className="px-3 py-2 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              aria-label="Filter by status"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="matched">Match Found</option>
              <option value="claim_pending">Claim Pending</option>
              <option value="returned">Returned</option>
            </select>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                if (smartActive) exitSmartMode();
              }}
              className="px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              aria-label="Filter from date"
            />

            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                if (smartActive) exitSmartMode();
              }}
              className="px-3 py-2 text-xs font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0284C7]"
              aria-label="Filter to date"
            />

            <button
              type="button"
              onClick={clearFilters}
              className="px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-[#F8FAFC] hover:bg-[#F1F5F9] rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        )}
      </div>

      {/* Results count */}
      <div className="flex items-center justify-between text-xs text-[#64748B]">
        <span className="font-mono tabular-nums">
          {loading
            ? 'Searching campus reports...'
            : `${items.length} report${items.length === 1 ? '' : 's'} shown`}
        </span>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onReportLost} className="text-[#0284C7] font-semibold hover:underline">
            + Report Lost
          </button>
          <button type="button" onClick={onReportFound} className="text-[#0284C7] font-semibold hover:underline">
            + Report Found
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      {loading ? (
        <LoadingList rows={5} />
      ) : items.length === 0 ? (
        <EmptyState
          title={smartActive ? `No reports matched “${search.trim()}”` : 'No matching campus reports'}
          description={
            smartActive
              ? 'We could not find an item matching those details right now. Try broadening your description, resetting filters, or adding the category to your Watchlist.'
              : 'Try widening your search query, location, or date filters — or submit a new report.'
          }
          actionLabel="Reset Search & Filters"
          onAction={clearFilters}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((item) => (
            <button
              key={`${item.itemType}-${item.id}`}
              type="button"
              onClick={() => onSelectItem(item.itemType, item.id)}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-xl overflow-hidden transition-colors flex flex-col group"
            >
              <div className="overflow-hidden">
                <ItemImage
                  src={item.images[0]?.imageUrl}
                  alt={item.title}
                  category={item.category}
                  className="w-full h-44 group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      item.itemType === 'lost' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                    }`}
                  >
                    {item.itemType === 'lost' ? 'Lost' : 'Found'} · {item.category}
                  </span>
                  <StatusText status={item.status} />
                </div>
                <h3 className="text-base font-semibold text-[#0F172A] mt-2 line-clamp-1">
                  {item.title}
                </h3>
                <p className="text-xs text-[#64748B] mt-1 line-clamp-2 flex-1 leading-relaxed">
                  {item.description}
                </p>
                <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
                  <span className="truncate">{item.location} · {item.color}</span>
                  <span className="font-mono tabular-nums shrink-0">{formatShortDate(item.eventDate)}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
