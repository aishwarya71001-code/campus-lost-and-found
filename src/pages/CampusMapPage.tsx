import React, { useEffect, useState } from 'react';
import { Loader2, MapPin, PlusCircle, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  CAMPUS_LOCATIONS,
  formatShortDate,
  type CampusItem,
  type MapLocationSummary,
} from '../shared/constants.ts';
import { CampusMap } from '../components/CampusMap.tsx';
import { CampusGoogleMap } from '../components/CampusGoogleMap.tsx';
import { EmptyState, ItemImage, StatusText } from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

const HAS_GOOGLE_MAPS_KEY = Boolean((import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim());

export function CampusMapPage({
  onSelectItem,
  onNavigate,
}: {
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
  onNavigate: (route: AppRoute, prefillLocation?: string) => void;
}) {
  const [counts, setCounts] = useState<MapLocationSummary[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<string>('Library');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found'>('all');
  const [items, setItems] = useState<CampusItem[]>([]);
  const [loadingCounts, setLoadingCounts] = useState(true);
  const [loadingItems, setLoadingItems] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<'google' | 'diagram'>(
    HAS_GOOGLE_MAPS_KEY ? 'google' : 'diagram',
  );

  useEffect(() => {
    let active = true;
    setLoadingCounts(true);
    apiRequest<{ locations: MapLocationSummary[] }>('/api/map/locations')
      .then((res) => {
        if (!active) return;
        setCounts(res.locations);
        const lib = res.locations.find((l) => l.location === 'Library');
        if (!lib || lib.totalCount === 0) {
          const busiest = [...res.locations].sort((a, b) => b.totalCount - a.totalCount)[0];
          if (busiest && busiest.totalCount > 0) setSelectedLocation(busiest.location);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load map counts.');
      })
      .finally(() => {
        if (active) setLoadingCounts(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingItems(true);
    const params = new URLSearchParams({
      location: selectedLocation,
      type: typeFilter,
    });
    apiRequest<{ items: CampusItem[] }>(`/api/items?${params.toString()}`)
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load zone reports.');
      })
      .finally(() => {
        if (active) setLoadingItems(false);
      });
    return () => {
      active = false;
    };
  }, [selectedLocation, typeFilter]);

  const activeSummary = counts.find((c) => c.location === selectedLocation) ?? {
    location: selectedLocation,
    lostCount: 0,
    foundCount: 0,
    totalCount: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-[#64748B]">
          Click any campus building to inspect active lost and found reports while keeping personal details private.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#CBD5E1] bg-[#F1F5F9] p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setMapMode('google')}
              className={`rounded-md px-3 py-1.5 transition-colors whitespace-nowrap ${
                mapMode === 'google'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Google Map
            </button>
            <button
              type="button"
              onClick={() => setMapMode('diagram')}
              className={`rounded-md px-3 py-1.5 transition-colors whitespace-nowrap ${
                mapMode === 'diagram'
                  ? 'bg-white text-[#0F172A] shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              Campus Diagram
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('report-lost', selectedLocation)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC] whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5 text-[#B45309]" />
            <span>Report Lost Here</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('report-found', selectedLocation)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0284C7] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0369A1] whitespace-nowrap"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            <span>Report Found Here</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
          {error}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1.55fr_1fr] items-start">
        <div className="space-y-4">
          {loadingCounts ? (
            <div className="flex h-80 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white">
              <div className="flex items-center gap-2 text-xs text-[#64748B]">
                <Loader2 className="h-4 w-4 animate-spin text-[#0284C7]" />
                <span>Loading campus zone counts...</span>
              </div>
            </div>
          ) : mapMode === 'google' ? (
            <CampusGoogleMap
              selectedLocation={selectedLocation}
              onSelectLocation={setSelectedLocation}
              counts={counts}
              mode="view"
              onSwitchToDiagram={() => setMapMode('diagram')}
            />
          ) : (
            <CampusMap
              selectedLocation={selectedLocation}
              onSelectLocation={setSelectedLocation}
              counts={counts}
              mode="view"
            />
          )}

          <div className="flex flex-wrap gap-1.5">
            {CAMPUS_LOCATIONS.map((loc) => {
              const summary = counts.find((c) => c.location === loc);
              const isActive = loc === selectedLocation;
              return (
                <button
                  key={loc}
                  type="button"
                  onClick={() => setSelectedLocation(loc)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0284C7] hover:text-[#0284C7]'
                  }`}
                >
                  <span>{loc}</span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums ${
                      isActive ? 'text-[#38BDF8]' : 'text-[#94A3B8]'
                    }`}
                  >
                    {summary?.totalCount ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <section className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white overflow-hidden">
          <div className="border-b border-[#E2E8F0] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <MapPin className="h-4 w-4 text-[#0284C7]" />
                  <h2 className="text-base font-bold">{selectedLocation}</h2>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">
                  <span className="font-mono font-semibold tabular-nums text-[#B45309]">
                    {activeSummary.lostCount}
                  </span>{' '}
                  lost ·{' '}
                  <span className="font-mono font-semibold tabular-nums text-[#0369A1]">
                    {activeSummary.foundCount}
                  </span>{' '}
                  found
                </p>
              </div>
              <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 text-[11px] font-semibold">
                {(['all', 'lost', 'found'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`rounded-md px-2.5 py-1 capitalize transition-colors ${
                      typeFilter === t
                        ? 'bg-white text-[#0F172A] shadow-sm'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex items-center gap-1.5 text-[11.5px] text-[#64748B]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#15803D] shrink-0" />
              <span>Anonymous reporter details &amp; private proof notes stay hidden.</span>
            </div>
          </div>

          <div className="flex-1 divide-y divide-[#E2E8F0] overflow-y-auto max-h-[440px]">
            {loadingItems ? (
              <div className="flex h-48 items-center justify-center">
                <div className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0284C7]" />
                  <span>Loading {selectedLocation} reports...</span>
                </div>
              </div>
            ) : items.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={`No ${typeFilter === 'all' ? '' : typeFilter + ' '}reports at ${selectedLocation}`}
                  description="Switch to another campus zone or report an item if you lost or found something here."
                />
              </div>
            ) : (
              items.map((item) => (
                <button
                  key={`${item.itemType}-${item.id}`}
                  type="button"
                  onClick={() => onSelectItem(item.itemType, item.id)}
                  className="flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:bg-[#F8FAFC]"
                >
                  <ItemImage
                    src={item.images[0]?.imageUrl}
                    alt={item.title}
                    category={item.category}
                    className="w-16 h-12 rounded-lg shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold text-[#0F172A]">
                        {item.title}
                      </p>
                      <span
                        className={`shrink-0 text-[10.5px] font-bold uppercase tracking-wider ${
                          item.itemType === 'lost' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {item.itemType}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#64748B]">
                      {item.category} · {item.color} · {formatShortDate(item.eventDate)}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#64748B]">
                      <span className="truncate">
                        {item.reporterName ?? 'Campus Member'}
                      </span>
                      <StatusText status={item.status} />
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
