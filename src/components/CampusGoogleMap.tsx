import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { MapLocationSummary } from '../shared/constants.ts';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
const STORAGE_CAMPUS_KEY = 'campusfind.gmaps.campusCenter.v1';
const STORAGE_ZONE_OFFSETS_KEY = 'campusfind.gmaps.zonePositions.v1';

interface LatLng {
  lat: number;
  lng: number;
}

interface CampusCenter {
  lat: number;
  lng: number;
  label: string;
}

interface NearbyPlacePin {
  id: string;
  name: string;
  address: string;
  location: LatLng;
  category: string;
}

const DEFAULT_CAMPUS: CampusCenter = {
  lat: 12.9716,
  lng: 77.5946,
  label: 'Campus Area (search your college to center)',
};

// Relative meter-scale offsets used only to space out CampusFind's own Lost & Found
// zone pins until a student places them directly on their real campus buildings.
const DEFAULT_ZONE_OFFSETS: Record<string, { dLat: number; dLng: number; shortLabel: string }> = {
  Library: { dLat: 0.0012, dLng: -0.0016, shortLabel: 'Library' },
  Classrooms: { dLat: 0.0013, dLng: 0.0001, shortLabel: 'Classrooms' },
  Laboratories: { dLat: 0.0011, dLng: 0.0018, shortLabel: 'Labs' },
  Auditorium: { dLat: 0.0, dLng: -0.0018, shortLabel: 'Auditorium' },
  Playground: { dLat: 0.0, dLng: 0.0001, shortLabel: 'Playground' },
  Canteen: { dLat: -0.0001, dLng: 0.0018, shortLabel: 'Canteen' },
  'Parking Area': { dLat: -0.0013, dLng: -0.0015, shortLabel: 'Parking' },
  'College Entrance': { dLat: -0.0014, dLng: 0.0001, shortLabel: 'Main Gate' },
  Hostel: { dLat: -0.0012, dLng: 0.0017, shortLabel: 'Hostel' },
  'Other Locations': { dLat: 0.0021, dLng: 0.0015, shortLabel: 'Other' },
};

const NEARBY_FILTERS = [
  { id: 'library', label: 'Libraries', query: 'university library' },
  { id: 'parking', label: 'Parking', query: 'parking' },
  { id: 'canteen', label: 'Canteen / Cafe', query: 'campus canteen cafe' },
  { id: 'hostel', label: 'Hostels', query: 'student hostel' },
];

function isQuotaError(err: unknown): boolean {
  const s = String(err ?? '').toLowerCase();
  const obj = err as { status?: unknown; code?: unknown } | null;
  return (
    obj?.status === 429 ||
    obj?.status === 'OVER_QUERY_LIMIT' ||
    obj?.status === 'RESOURCE_EXHAUSTED' ||
    obj?.code === 429 ||
    obj?.code === 'RESOURCE_EXHAUSTED' ||
    s.includes('quota') ||
    s.includes('resource_exhausted') ||
    s.includes('over_query_limit') ||
    s.includes('429')
  );
}

function loadSavedCampus(): CampusCenter {
  try {
    const raw = localStorage.getItem(STORAGE_CAMPUS_KEY);
    if (!raw) return DEFAULT_CAMPUS;
    const parsed = JSON.parse(raw) as Partial<CampusCenter>;
    if (
      typeof parsed.lat === 'number' &&
      typeof parsed.lng === 'number' &&
      typeof parsed.label === 'string'
    ) {
      return { lat: parsed.lat, lng: parsed.lng, label: parsed.label };
    }
  } catch {
    // ignore storage parse failures
  }
  return DEFAULT_CAMPUS;
}

function loadSavedZonePositions(): Record<string, LatLng> {
  try {
    const raw = localStorage.getItem(STORAGE_ZONE_OFFSETS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, LatLng>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export interface CampusGoogleMapProps {
  selectedLocation: string | null;
  onSelectLocation: (location: string) => void;
  counts?: MapLocationSummary[];
  mode?: 'view' | 'picker';
  onSwitchToDiagram?: () => void;
}

function MapViewportSync({ center, zoom }: { center: LatLng; zoom: number }) {
  const map = useMap();
  const prevKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map) return;
    const key = `${center.lat.toFixed(5)},${center.lng.toFixed(5)},${zoom}`;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;
    map.panTo(center);
    map.setZoom(zoom);
  }, [map, center.lat, center.lng, zoom]);

  return null;
}

function CampusGoogleMapInner({
  selectedLocation,
  onSelectLocation,
  counts = [],
  mode = 'view',
  onSwitchToDiagram,
}: CampusGoogleMapProps) {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [campus, setCampus] = useState<CampusCenter>(loadSavedCampus);
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [customZoneCoords, setCustomZoneCoords] = useState<Record<string, LatLng>>(
    loadSavedZonePositions,
  );
  const [pinMode, setPinMode] = useState(false);
  const [activeInfoZone, setActiveInfoZone] = useState<string | null>(null);
  const [activeNearbyPin, setActiveNearbyPin] = useState<NearbyPlacePin | null>(null);
  const [nearbyPins, setNearbyPins] = useState<NearbyPlacePin[]>([]);
  const [activeNearbyFilter, setActiveNearbyFilter] = useState<string | null>(null);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [placesError, setPlacesError] = useState<string | null>(null);

  // Autocomplete search state (modern Places API New — AutocompleteSuggestion)
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef('');
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Keep count lookup in plain Record (never shadow global Map)
  const countsByLocation: Record<string, MapLocationSummary> = {};
  for (const c of counts) {
    countsByLocation[c.location] = c;
  }

  // Close autocomplete dropdown on outside click
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  // Debounced Places API (New) AutocompleteSuggestion lookup
  useEffect(() => {
    const q = searchInput.trim();
    if (!placesLib || q.length < 3) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    if (lastFetchedQueryRef.current === q) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setPlacesError(null);
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: q,
          sessionToken: sessionTokenRef.current,
          includedPrimaryTypes: ['university', 'school', 'college_campus', 'establishment'],
        });
        if (!cancelled) {
          lastFetchedQueryRef.current = q;
          setSuggestions(res.suggestions.slice(0, 5));
          setShowDropdown(true);
        }
      } catch (err) {
        if (!cancelled) {
          lastFetchedQueryRef.current = q;
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
            setPlacesError('Google Maps search quota reached.');
          } else {
            setPlacesError('Unable to fetch place suggestions right now.');
          }
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchInput, placesLib]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      const prediction = suggestion.placePrediction;
      if (!prediction) return;

      setShowDropdown(false);
      setSearching(true);
      setPlacesError(null);

      try {
        const place = prediction.toPlace();
        await place.fetchFields({ fields: ['displayName', 'location', 'formattedAddress'] });
        const loc = place.location;
        if (!loc) {
          setPlacesError('That place did not return map coordinates.');
          return;
        }
        const nextCampus: CampusCenter = {
          lat: loc.lat(),
          lng: loc.lng(),
          label: place.displayName || prediction.mainText?.text || searchInput.trim(),
        };
        setCampus(nextCampus);
        setSearchInput(nextCampus.label);
        lastFetchedQueryRef.current = nextCampus.label;
        setNearbyPins([]);
        setActiveNearbyFilter(null);
        setActiveNearbyPin(null);
        setCustomZoneCoords({});
        try {
          localStorage.setItem(STORAGE_CAMPUS_KEY, JSON.stringify(nextCampus));
          localStorage.removeItem(STORAGE_ZONE_OFFSETS_KEY);
        } catch {
          // ignore storage quota errors
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setPlacesError('Google Maps search quota reached.');
        } else {
          setPlacesError('Could not load details for that campus.');
        }
      } finally {
        sessionTokenRef.current = null;
        setSearching(false);
      }
    },
    [searchInput],
  );

  const handleFindNearby = useCallback(
    async (filterId: string, query: string) => {
      if (activeNearbyFilter === filterId) {
        setActiveNearbyFilter(null);
        setNearbyPins([]);
        setActiveNearbyPin(null);
        return;
      }
      if (!placesLib) {
        setPlacesError('Places library is still loading. Try again in a moment.');
        return;
      }

      setLoadingNearby(true);
      setPlacesError(null);
      setActiveNearbyFilter(filterId);
      setActiveNearbyPin(null);

      try {
        const { places } = await placesLib.Place.searchByText({
          textQuery: query,
          locationBias: {
            center: { lat: campus.lat, lng: campus.lng },
            radius: 750,
          },
          maxResultCount: 6,
          fields: ['id', 'displayName', 'location', 'formattedAddress'],
        });

        const pins: NearbyPlacePin[] = (places ?? [])
          .filter((p) => Boolean(p.location && p.displayName))
          .map((p, idx) => ({
            id: p.id || `${filterId}-${idx}`,
            name: p.displayName || 'Place',
            address: p.formattedAddress || '',
            location: { lat: p.location!.lat(), lng: p.location!.lng() },
            category: filterId,
          }));

        setNearbyPins(pins);
        if (pins.length === 0) {
          setPlacesError(`No nearby "${filterId}" places found around this map view.`);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setPlacesError('Google Maps quota reached while searching nearby places.');
        } else {
          setPlacesError('Unable to search nearby places right now.');
        }
        setNearbyPins([]);
        setActiveNearbyFilter(null);
      } finally {
        setLoadingNearby(false);
      }
    },
    [activeNearbyFilter, campus.lat, campus.lng, placesLib],
  );

  const handleResetZones = () => {
    setCustomZoneCoords({});
    try {
      localStorage.removeItem(STORAGE_ZONE_OFFSETS_KEY);
    } catch {
      // ignore
    }
  };

  const getZonePosition = (location: string): LatLng => {
    const custom = customZoneCoords[location];
    if (custom) return custom;
    const offset = DEFAULT_ZONE_OFFSETS[location] ?? { dLat: 0, dLng: 0 };
    return {
      lat: campus.lat + offset.dLat,
      lng: campus.lng + offset.dLng,
    };
  };

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-amber-950">
          Google Maps could not load right now.
        </p>
        <p className="text-xs text-amber-800 max-w-md mx-auto">
          Please check your network or API quota, or switch to the built-in Campus Diagram view to inspect zones and reports immediately.
        </p>
        {onSwitchToDiagram && (
          <button
            type="button"
            onClick={onSwitchToDiagram}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
          >
            Open Campus Diagram
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      {/* Top Map Toolbar: Search College + Satellite/Roadmap + Nearby Filters */}
      <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div ref={searchBoxRef} className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                if (e.target.value.trim().length >= 3) setShowDropdown(true);
              }}
              onFocus={() => {
                if (suggestions.length > 0) setShowDropdown(true);
              }}
              placeholder="Search your college or campus on Google Maps..."
              aria-label="Search college or campus on Google Maps"
              className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-8 pr-8 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#0284C7]/20"
            />
            {searching ? (
              <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[#0284C7]" />
            ) : searchInput ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSuggestions([]);
                  setShowDropdown(false);
                  lastFetchedQueryRef.current = '';
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#94A3B8] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}

            {showDropdown && suggestions.length > 0 && (
              <ul className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-[#E2E8F0] bg-white shadow-lg">
                {suggestions.map((s, idx) => {
                  const pred = s.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || idx}>
                      <button
                        type="button"
                        onClick={() => handleSelectSuggestion(s)}
                        className="flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-[#F1F5F9]"
                      >
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0284C7]" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-[#0F172A]">
                            {pred.mainText?.text || pred.text.text}
                          </div>
                          {pred.secondaryText?.text && (
                            <div className="truncate text-[11px] text-[#64748B]">
                              {pred.secondaryText.text}
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMapTypeId((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-semibold text-[#0F172A] hover:bg-[#F1F5F9] whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5 text-[#0284C7]" />
            <span>{mapTypeId === 'roadmap' ? 'Satellite' : 'Map View'}</span>
          </button>

          {selectedLocation && (
            <button
              type="button"
              onClick={() => setPinMode((v) => !v)}
              title="Click on the map to move the selected zone pin to the exact building"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                pinMode
                  ? 'border-[#0284C7] bg-[#0284C7] text-white'
                  : 'border-[#CBD5E1] bg-white text-[#0F172A] hover:bg-[#F1F5F9]'
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span>{pinMode ? `Click map to place ${selectedLocation}` : 'Move Pin'}</span>
            </button>
          )}
        </div>

        {/* Live Google Places Nearby Finder + Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] mr-1">
              <Sparkles className="h-3 w-3 text-[#0284C7]" />
              Nearby on Google Maps:
            </span>
            {NEARBY_FILTERS.map((f) => {
              const active = activeNearbyFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => handleFindNearby(f.id, f.query)}
                  disabled={loadingNearby}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#0F172A] bg-[#0F172A] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0284C7] hover:text-[#0284C7]'
                  }`}
                >
                  {loadingNearby && active ? 'Finding...' : f.label}
                </button>
              );
            })}
            {Object.keys(customZoneCoords).length > 0 && (
              <button
                type="button"
                onClick={handleResetZones}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#64748B] hover:text-[#0F172A]"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset pins</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-[11px] font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
              Lost
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
              Found
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
              Google Place
            </span>
          </div>
        </div>

        {placesError && (
          <div className="text-[11.5px] font-medium text-[#B45309]">{placesError}</div>
        )}
      </div>

      {/* Explicit sized container (CF2) */}
      <div className={mode === 'picker' ? 'h-[360px] w-full relative' : 'h-[470px] w-full relative'}>
        {apiStatus === APILoadingStatus.LOADING && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#F8FAFC]/85">
            <div className="flex items-center gap-2 text-xs font-medium text-[#475569]">
              <Loader2 className="h-4 w-4 animate-spin text-[#0284C7]" />
              <span>Loading Google Maps...</span>
            </div>
          </div>
        )}

        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={{ lat: campus.lat, lng: campus.lng }}
          defaultZoom={16}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          streetViewControl={true}
          mapTypeControl={false}
          fullscreenControl={true}
          className="h-full w-full"
          style={{ width: '100%', height: '100%' }}
          onClick={(ev) => {
            setActiveInfoZone(null);
            setActiveNearbyPin(null);
            if (pinMode && selectedLocation && ev.detail.latLng) {
              const nextCoords: Record<string, LatLng> = {
                ...customZoneCoords,
                [selectedLocation]: {
                  lat: ev.detail.latLng.lat,
                  lng: ev.detail.latLng.lng,
                },
              };
              setCustomZoneCoords(nextCoords);
              setPinMode(false);
              try {
                localStorage.setItem(STORAGE_ZONE_OFFSETS_KEY, JSON.stringify(nextCoords));
              } catch {
                // ignore
              }
            }
          }}
        >
          <MapViewportSync center={{ lat: campus.lat, lng: campus.lng }} zoom={16} />

          {/* CampusFind Lost & Found Zone Markers */}
          {Object.entries(DEFAULT_ZONE_OFFSETS).map(([location, meta]) => {
            const pos = getZonePosition(location);
            const summary = countsByLocation[location];
            const lostCount = summary?.lostCount ?? 0;
            const foundCount = summary?.foundCount ?? 0;
            const isSelected = selectedLocation === location;

            return (
              <AdvancedMarker
                key={location}
                position={pos}
                title={`${location} (${lostCount} lost, ${foundCount} found)`}
                zIndex={isSelected ? 20 : 10}
                onClick={() => {
                  onSelectLocation(location);
                  setActiveNearbyPin(null);
                  setActiveInfoZone(location);
                }}
              >
                <div
                  className={`flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1 text-[11px] font-bold shadow-md transition-transform cursor-pointer ${
                    isSelected
                      ? 'scale-110 border-[#38BDF8] bg-[#0F172A] text-white'
                      : lostCount > 0 && foundCount === 0
                        ? 'border-amber-500 bg-white text-[#0F172A] hover:scale-105'
                        : foundCount > 0
                          ? 'border-[#0284C7] bg-white text-[#0F172A] hover:scale-105'
                          : 'border-[#94A3B8] bg-white text-[#334155] hover:scale-105'
                  }`}
                >
                  <MapPin
                    className={`h-3 w-3 shrink-0 ${
                      isSelected
                        ? 'text-[#38BDF8]'
                        : foundCount > 0
                          ? 'text-[#0284C7]'
                          : lostCount > 0
                            ? 'text-amber-500'
                            : 'text-[#64748B]'
                    }`}
                  />
                  <span className="whitespace-nowrap">{meta.shortLabel}</span>
                  {mode === 'view' && (lostCount > 0 || foundCount > 0) && (
                    <span className="flex items-center gap-0.5 font-mono text-[10px]">
                      {lostCount > 0 && (
                        <span className={isSelected ? 'text-amber-300' : 'text-amber-700'}>
                          {lostCount}L
                        </span>
                      )}
                      {foundCount > 0 && (
                        <span className={isSelected ? 'text-sky-300' : 'text-sky-700'}>
                          {foundCount}F
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Selected Zone InfoWindow */}
          {activeInfoZone && (
            <InfoWindow
              position={getZonePosition(activeInfoZone)}
              pixelOffset={[0, -34]}
              onCloseClick={() => setActiveInfoZone(null)}
            >
              <div className="min-w-[160px] space-y-1 text-[#0F172A]">
                <div className="text-xs font-bold">{activeInfoZone}</div>
                <div className="text-[11px] text-[#475569]">
                  {countsByLocation[activeInfoZone]?.lostCount ?? 0} lost ·{' '}
                  {countsByLocation[activeInfoZone]?.foundCount ?? 0} found
                </div>
                <div className="text-[10.5px] text-[#64748B]">
                  CampusFind zone pin. Use &ldquo;Move Pin&rdquo; to place it directly on your building.
                </div>
              </div>
            </InfoWindow>
          )}

          {/* Live Google Maps Nearby Place Pins */}
          {nearbyPins.map((pin) => (
            <AdvancedMarker
              key={pin.id}
              position={pin.location}
              title={pin.name}
              zIndex={5}
              onClick={() => {
                setActiveInfoZone(null);
                setActiveNearbyPin(pin);
              }}
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-emerald-600 text-white shadow-md cursor-pointer hover:scale-110 transition-transform">
                <span className="text-[10px] font-bold">P</span>
              </div>
            </AdvancedMarker>
          ))}

          {activeNearbyPin && (
            <InfoWindow
              position={activeNearbyPin.location}
              pixelOffset={[0, -24]}
              onCloseClick={() => setActiveNearbyPin(null)}
            >
              <div className="max-w-[210px] space-y-1 text-[#0F172A]">
                <div className="text-xs font-bold">{activeNearbyPin.name}</div>
                {activeNearbyPin.address && (
                  <div className="text-[11px] text-[#475569]">{activeNearbyPin.address}</div>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      {/* Footer note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-[11px] text-[#64748B]">
        <span className="truncate">
          Centered on: <strong className="text-[#0F172A]">{campus.label}</strong>
        </span>
        <span className="whitespace-nowrap">
          {pinMode
            ? `Tap any spot on the map to move ${selectedLocation}`
            : 'Click any zone pin to inspect reports'}
        </span>
      </div>
    </div>
  );
}

export function CampusGoogleMap(props: CampusGoogleMapProps) {
  if (!MAPS_API_KEY) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-amber-950">
          Google Maps key is not configured in this environment.
        </p>
        <p className="text-xs text-amber-800 max-w-md mx-auto">
          Switch to the Campus Diagram view to continue selecting buildings and viewing live lost &amp; found reports.
        </p>
        {props.onSwitchToDiagram && (
          <button
            type="button"
            onClick={props.onSwitchToDiagram}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E293B]"
          >
            Open Campus Diagram
          </button>
        )}
      </div>
    );
  }

  return (
    <APIProvider apiKey={MAPS_API_KEY} libraries={['marker', 'places']} language="en">
      <CampusGoogleMapInner {...props} />
    </APIProvider>
  );
}
