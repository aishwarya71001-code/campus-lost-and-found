import React from 'react';
import type { MapLocationSummary } from '../shared/constants';

interface CampusZoneMeta {
  location: string;
  shortLabel: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rx?: number;
  accent?: boolean;
  kind?: 'building' | 'field' | 'gate' | 'other';
}

const ZONES: CampusZoneMeta[] = [
  { location: 'Library', shortLabel: 'Library', subtitle: 'Reading Halls', x: 76, y: 74, w: 158, h: 98, rx: 10, accent: true, kind: 'building' },
  { location: 'Classrooms', shortLabel: 'Classrooms', subtitle: 'Academic Block', x: 274, y: 66, w: 184, h: 106, rx: 10, kind: 'building' },
  { location: 'Laboratories', shortLabel: 'Laboratories', subtitle: 'Tech & Science Wing', x: 498, y: 74, w: 168, h: 98, rx: 10, kind: 'building' },
  { location: 'Auditorium', shortLabel: 'Auditorium', subtitle: 'Main Seminar Hall', x: 76, y: 218, w: 158, h: 92, rx: 10, kind: 'building' },
  { location: 'Canteen', shortLabel: 'Canteen', subtitle: 'Food Court', x: 498, y: 218, w: 168, h: 92, rx: 10, kind: 'building' },
  { location: 'Hostel', shortLabel: 'Hostel', subtitle: 'Student Residence', x: 526, y: 348, w: 140, h: 92, rx: 10, kind: 'building' },
  { location: 'Playground', shortLabel: 'Playground', subtitle: 'Sports Quad', x: 274, y: 214, w: 184, h: 100, rx: 14, kind: 'field' },
  { location: 'Parking Area', shortLabel: 'Parking Area', subtitle: 'Two & Four Wheeler', x: 76, y: 348, w: 164, h: 92, rx: 10, kind: 'building' },
  { location: 'College Entrance', shortLabel: 'Main Gate', subtitle: 'College Entrance', x: 282, y: 364, w: 168, h: 68, rx: 10, kind: 'gate' },
  { location: 'Other Locations', shortLabel: 'Other Areas', subtitle: 'Corridors & Misc', x: 560, y: 14, w: 112, h: 42, rx: 8, kind: 'other' },
];

export interface CampusMapProps {
  selectedLocation: string | null;
  onSelectLocation: (location: string) => void;
  counts?: MapLocationSummary[];
  mode?: 'view' | 'picker';
}

export function CampusMap({
  selectedLocation,
  onSelectLocation,
  counts = [],
  mode = 'view',
}: CampusMapProps) {
  const countMap = new Map(counts.map((c) => [c.location, c]));

  return (
    <div className="w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="text-xs font-medium text-slate-600">
          {mode === 'picker'
            ? 'Click a campus zone to set this report location'
            : 'Click any building or zone to filter live reports'}
        </div>
        <div className="flex items-center gap-4 text-[11px] font-medium text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
            Lost
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            Found
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-slate-900" />
            Selected
          </span>
        </div>
      </div>

      <svg
        viewBox="0 0 720 468"
        className="block h-auto w-full select-none"
        role="img"
        aria-label="Interactive CampusFind College Campus Map"
      >
        <defs>
          <pattern id="campusGrid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#E2E8F0" strokeWidth="0.6" />
          </pattern>
        </defs>

        {/* Campus grounds background */}
        <rect x="0" y="0" width="720" height="468" fill="#F1F5F9" />
        <rect x="0" y="0" width="720" height="468" fill="url(#campusGrid)" opacity="0.65" />

        {/* Subtle perimeter boundary */}
        <rect
          x="24"
          y="24"
          width="672"
          height="428"
          rx="18"
          fill="#F8FAFC"
          stroke="#CBD5E1"
          strokeWidth="1.5"
          strokeDasharray="6 6"
        />

        {/* Walkways / roads */}
        <path d="M 254 56 L 254 446" stroke="#E2E8F0" strokeWidth="22" strokeLinecap="round" />
        <path d="M 478 56 L 478 446" stroke="#E2E8F0" strokeWidth="22" strokeLinecap="round" />
        <path d="M 56 194 L 680 194" stroke="#E2E8F0" strokeWidth="20" strokeLinecap="round" />
        <path d="M 56 332 L 680 332" stroke="#E2E8F0" strokeWidth="18" strokeLinecap="round" />

        {/* Dashed lane lines */}
        <path d="M 254 64 L 254 438" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="5 7" />
        <path d="M 478 64 L 478 438" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="5 7" />
        <path d="M 64 194 L 672 194" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="5 7" />
        <path d="M 64 332 L 672 332" stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="5 7" />

        {/* Campus trees / landscaping dots */}
        {[
          [48, 92], [48, 148], [48, 250], [48, 300], [48, 390],
          [682, 112], [682, 152], [682, 260], [682, 388],
          [268, 46], [420, 46], [140, 46],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="7" fill="#DCFCE7" stroke="#86EFAC" strokeWidth="1" />
            <circle cx={cx! - 1.5} cy={cy! - 1.5} r="2.2" fill="#BBF7D0" />
          </g>
        ))}

        {/* Campus Title Label */}
        <text x="42" y="42" fill="#64748B" fontSize="11" fontWeight="600" letterSpacing="0.06em">
          NORTH ACADEMIC QUAD
        </text>
        <text x="366" y="446" textAnchor="middle" fill="#64748B" fontSize="10.5" fontWeight="600" letterSpacing="0.06em">
          MAIN CAMPUS ROAD &amp; ENTRY
        </text>

        {/* Interactive Campus Zones */}
        {ZONES.map((z) => {
          const isSelected = selectedLocation === z.location;
          const summary = countMap.get(z.location);
          const lostCount = summary?.lostCount ?? 0;
          const foundCount = summary?.foundCount ?? 0;
          const total = lostCount + foundCount;

          const baseFill = isSelected
            ? '#0F172A'
            : z.kind === 'field'
              ? '#ECFDF5'
              : z.kind === 'gate'
                ? '#EFF6FF'
                : z.kind === 'other'
                  ? '#F8FAFC'
                  : '#FFFFFF';

          const baseStroke = isSelected
            ? '#0284C7'
            : z.kind === 'field'
              ? '#6EE7B7'
              : z.accent
                ? '#0284C7'
                : '#CBD5E1';

          const labelColor = isSelected ? '#FFFFFF' : '#0F172A';
          const subColor = isSelected ? '#93C5FD' : '#64748B';

          return (
            <g
              key={z.location}
              onClick={() => onSelectLocation(z.location)}
              className="cursor-pointer transition-opacity hover:opacity-95"
              role="button"
              tabIndex={0}
              aria-label={`${z.location}: ${lostCount} lost, ${foundCount} found`}
              aria-pressed={isSelected}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectLocation(z.location);
                }
              }}
            >
              {/* Subtle drop shadow */}
              <rect
                x={z.x + 2}
                y={z.y + 3}
                width={z.w}
                height={z.h}
                rx={z.rx ?? 10}
                fill="#0F172A"
                opacity={isSelected ? '0.18' : '0.05'}
              />

              {/* Outer active ring */}
              {isSelected && (
                <rect
                  x={z.x - 4}
                  y={z.y - 4}
                  width={z.w + 8}
                  height={z.h + 8}
                  rx={(z.rx ?? 10) + 3}
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth="2"
                  opacity="0.7"
                />
              )}

              {/* Building body */}
              <rect
                x={z.x}
                y={z.y}
                width={z.w}
                height={z.h}
                rx={z.rx ?? 10}
                fill={baseFill}
                stroke={baseStroke}
                strokeWidth={isSelected ? '2.2' : '1.4'}
              />

              {/* Playground court markings */}
              {z.kind === 'field' && !isSelected && (
                <g opacity="0.55">
                  <rect x={z.x + 16} y={z.y + 14} width={z.w - 32} height={z.h - 28} rx="4" fill="none" stroke="#34D399" strokeWidth="1.2" />
                  <circle cx={z.x + z.w / 2} cy={z.y + z.h / 2} r="18" fill="none" stroke="#34D399" strokeWidth="1.2" />
                </g>
              )}

              {/* Architectural top accent bar on buildings */}
              {z.kind === 'building' && (
                <rect
                  x={z.x}
                  y={z.y}
                  width={z.w}
                  height={6}
                  rx={3}
                  fill={isSelected ? '#38BDF8' : z.accent ? '#0284C7' : '#94A3B8'}
                  opacity={isSelected ? '1' : '0.35'}
                />
              )}

              {/* Building Title */}
              <text
                x={z.x + z.w / 2}
                y={z.kind === 'other' ? z.y + 18 : z.y + z.h / 2 - (mode === 'view' ? 8 : 2)}
                textAnchor="middle"
                fill={labelColor}
                fontSize={z.kind === 'other' ? '10.5' : '13'}
                fontWeight="700"
              >
                {z.shortLabel}
              </text>

              {/* Subtitle */}
              <text
                x={z.x + z.w / 2}
                y={z.kind === 'other' ? z.y + 32 : z.y + z.h / 2 + (mode === 'view' ? 8 : 13)}
                textAnchor="middle"
                fill={subColor}
                fontSize={z.kind === 'other' ? '8.5' : '10.5'}
                fontWeight="500"
              >
                {z.subtitle}
              </text>

              {/* Live Lost / Found counters in view mode */}
              {mode === 'view' && z.kind !== 'other' && (
                <g transform={`translate(${z.x + z.w / 2}, ${z.y + z.h - 20})`}>
                  {total === 0 ? (
                    <text
                      x="0"
                      y="3"
                      textAnchor="middle"
                      fill={isSelected ? '#CBD5E1' : '#94A3B8'}
                      fontSize="9.5"
                      fontWeight="500"
                    >
                      No active reports
                    </text>
                  ) : (
                    <>
                      <g transform="translate(-38, -9)">
                        <rect width="34" height="17" rx="8.5" fill={isSelected ? '#92400E' : '#FEF3C7'} />
                        <text
                          x="17"
                          y="12"
                          textAnchor="middle"
                          fill={isSelected ? '#FDE68A' : '#B45309'}
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          {lostCount}L
                        </text>
                      </g>
                      <g transform="translate(4, -9)">
                        <rect width="34" height="17" rx="8.5" fill={isSelected ? '#075985' : '#E0F2FE'} />
                        <text
                          x="17"
                          y="12"
                          textAnchor="middle"
                          fill={isSelected ? '#BAE6FD' : '#0369A1'}
                          fontSize="9.5"
                          fontWeight="700"
                        >
                          {foundCount}F
                        </text>
                      </g>
                    </>
                  )}
                </g>
              )}

              {/* Compact badge for Other Areas */}
              {mode === 'view' && z.kind === 'other' && total > 0 && (
                <g transform={`translate(${z.x + z.w - 10}, ${z.y + 4})`}>
                  <circle cx="0" cy="0" r="9.5" fill="#0284C7" />
                  <text x="0" y="3.5" textAnchor="middle" fill="#FFFFFF" fontSize="9.5" fontWeight="700">
                    {total}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
