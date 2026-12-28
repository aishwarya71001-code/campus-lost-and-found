import React, { useEffect, useState } from 'react';
import { ArrowRight, MapPin, ShieldCheck, Sparkles } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { formatShortDate, type CampusItem } from '../shared/constants.ts';
import { ItemImage, StatusText } from '../components/ui.tsx';
import type { AppRoute } from '../components/Layout.tsx';

interface PublicOverview {
  stats: {
    lostCount: number;
    foundCount: number;
    matchCount: number;
    returnedCount: number;
  };
  recentFound: CampusItem[];
  testimonials: Array<{
    id: number;
    rating: number;
    comment: string;
    authorName: string;
    department: string;
  }>;
}

export function LandingPage({
  onNavigate,
  onSelectItem,
}: {
  onNavigate: (route: AppRoute) => void;
  onSelectItem: (type: 'lost' | 'found', id: number) => void;
}) {
  const { user } = useAuth();
  const [overview, setOverview] = useState<PublicOverview | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<PublicOverview>('/api/overview/public')
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch(() => {
        // Leave graceful empty state if API unreachable temporarily
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0]">
        <div className="max-w-[1280px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onNavigate('landing')}
            className="font-display text-lg font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0"
          >
            CampusFind
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#475569]">
            <a href="#how-it-works" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#recent-found" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
              Recently Found
            </a>
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
            >
              Browse Reports
            </button>
            <button
              type="button"
              onClick={() => onNavigate('campus-map')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <MapPin className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>Campus Map</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0"
            >
              Register
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(user ? 'dashboard' : 'login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E293B] transition-colors whitespace-nowrap shrink-0"
            >
              {user ? 'Open Dashboard' : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-[1280px] mx-auto px-6 pt-12 pb-10 lg:pt-16 lg:pb-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <h1 className="font-display font-bold tracking-tight text-[#0F172A] text-[clamp(2.25rem,4vw,3.4rem)] leading-[1.08]">
                Reunite campus belongings without searching ten chat groups
              </h1>
              <p className="mt-5 text-base sm:text-[17px] text-[#475569] leading-relaxed max-w-[54ch]">
                CampusFind replaces scattered notice boards and desk logs with one verified portal. Report lost or found items in seconds, detect matches across wording and photographs, and hand items back privately.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate(user ? 'report-lost' : 'register')}
                  className="px-5 py-3 text-sm font-semibold text-white bg-[#0284C7] rounded-lg hover:bg-[#0369A1] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <span>{user ? 'Report Lost Item' : 'Create Student Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('browse')}
                  className="px-5 py-3 text-sm font-semibold text-[#0F172A] bg-white border border-[#CBD5E1] rounded-lg hover:bg-[#F1F5F9] transition-colors whitespace-nowrap"
                >
                  Browse Found Items
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('campus-map')}
                  className="px-5 py-3 text-sm font-semibold text-[#0284C7] bg-[#F0F9FF] border border-[#BAE6FD] rounded-lg hover:bg-[#E0F2FE] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <MapPin className="w-4 h-4" />
                  <span>Campus Map</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] rounded-2xl overflow-hidden border border-[#E2E8F0] bg-[#0F172A]">
                <img
                  src="/src/assets/images/hero_campus_library_1798118242001.jpg"
                  alt="Modern university library commons and study tables"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/75 via-[#0F172A]/15 to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 text-white">
                  <div className="text-xs font-medium text-[#E0F2FE]">
                    Centralized Campus Recovery
                  </div>
                  <div className="text-lg font-semibold leading-snug mt-1">
                    Library, Canteen, Laboratories, Classrooms, Hostels, and Security Desks — indexed in one place.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column recovery stats row */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E8F0] rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-[#E2E8F0]">
            {[
              { label: 'Active Lost Reports', value: overview?.stats.lostCount ?? '—' },
              { label: 'Items Found on Campus', value: overview?.stats.foundCount ?? '—' },
              { label: 'Matches Identified', value: overview?.stats.matchCount ?? '—' },
              { label: 'Successfully Returned', value: overview?.stats.returnedCount ?? '—' },
            ].map((metric) => (
              <div key={metric.label} className="px-6 py-5">
                <div className="text-xs font-medium text-[#64748B]">{metric.label}</div>
                <div className="font-mono tabular-nums text-2xl font-semibold text-[#0F172A] mt-1">
                  {metric.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How AI Matching Works (concrete mechanism-to-outcome example) */}
        <section id="how-it-works" className="bg-white border-y border-[#E2E8F0] py-16">
          <div className="max-w-[1280px] mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                How CampusFind matches different descriptions automatically
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-[#475569] leading-relaxed">
                Students rarely describe the same item with identical words. Every new report is compared across wording meaning, object category, color, uploaded photographs, campus proximity, and report timing.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#B91C1C]">Lost Report</div>
                  <h3 className="text-lg font-semibold text-[#0F172A] mt-1.5">
                    “Black Bluetooth earbuds lost near the library.”
                  </h3>
                  <p className="text-sm text-[#64748B] mt-3 leading-relaxed">
                    Earphones · Black · Library · Private proof stored securely for verification only
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex items-center gap-2 text-xs text-[#475569]">
                  <MapPin className="w-3.5 h-3.5 text-[#0284C7]" />
                  <span>Quiet Reading Zone, 2nd Floor</span>
                </div>
              </div>

              <div className="lg:col-span-2 flex flex-col items-center justify-center text-center py-2">
                <div className="w-12 h-12 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="font-mono tabular-nums text-xl font-bold text-[#0F172A] mt-2">
                  Linked
                </div>
                <div className="text-xs text-[#64748B] mt-0.5 leading-snug">
                  earbuds ↔ earphones<br />bluetooth ↔ wireless
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#15803D]">Found Report</div>
                  <h3 className="text-lg font-semibold text-[#0F172A] mt-1.5">
                    “I found black wireless earphones close to the library.”
                  </h3>
                  <p className="text-sm text-[#64748B] mt-3 leading-relaxed">
                    Earphones · Black · Library · Handed to Library Security Desk
                  </p>
                </div>
                <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex items-center gap-2 text-xs text-[#475569]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#15803D]" />
                  <span>Private claim review before handover</span>
                </div>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-8 pt-8 border-t border-[#E2E8F0]">
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">01. Upload & Classify</div>
                <p className="text-sm text-[#64748B] mt-1.5 leading-relaxed">
                  Attach a photo when reporting. Image analysis suggests the category, color, and visible tags with one-click manual correction.
                </p>
              </div>
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">02. Transparent Match Scores</div>
                <p className="text-sm text-[#64748B] mt-1.5 leading-relaxed">
                  Inspect exact reasoning across text, photo cues, location proximity, and date—clearly labeled as Gemini AI analysis or estimated similarity.
                </p>
              </div>
              <div>
                <div className="text-sm font-semibold text-[#0F172A]">03. Private Claim Verification</div>
                <p className="text-sm text-[#64748B] mt-1.5 leading-relaxed">
                  Identifying marks stay hidden from public view. Finders and campus admins verify proof before approving handover and logging returns.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Recently Found Items */}
        <section id="recent-found" className="max-w-[1280px] mx-auto px-6 py-16">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F172A]">
                Recently found on campus
              </h2>
              <p className="text-sm text-[#64748B] mt-1.5">
                Missing an item? Check the latest entries logged by students and security desks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="text-sm font-semibold text-[#0284C7] hover:text-[#0369A1] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span>View all reports</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {(overview?.recentFound ?? []).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem('found', item.id)}
                className="text-left bg-white border border-[#E2E8F0] rounded-xl overflow-hidden hover:border-[#CBD5E1] transition-colors flex flex-col group"
              >
                <div className="overflow-hidden">
                  <ItemImage
                    src={item.images[0]?.imageUrl}
                    alt={item.title}
                    category={item.category}
                    className="w-full h-48 group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                    <span className="truncate">{item.category} · {item.color}</span>
                    <StatusText status={item.status} />
                  </div>
                  <h3 className="text-base font-semibold text-[#0F172A] mt-2 line-clamp-1">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[#64748B] mt-1 line-clamp-2 flex-1">
                    {item.description}
                  </p>
                  <div className="mt-4 pt-3 border-t border-[#F1F5F9] flex items-center justify-between text-xs text-[#64748B]">
                    <span className="truncate">{item.location}</span>
                    <span className="font-mono tabular-nums shrink-0">{formatShortDate(item.eventDate)}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Student Feedback */}
        {overview && overview.testimonials.length > 0 && (
          <section className="max-w-[1280px] mx-auto px-6 pb-16">
            <div className="bg-[#0F172A] text-white rounded-2xl p-8 sm:p-10">
              <h2 className="font-display text-2xl font-bold tracking-tight">
                Verified return feedback from students
              </h2>
              <div className="mt-7 grid grid-cols-1 md:grid-cols-2 gap-6">
                {overview.testimonials.slice(0, 2).map((t) => (
                  <div key={t.id} className="bg-[#1E293B] border border-white/10 rounded-xl p-6">
                    <p className="text-sm sm:text-[15px] text-[#E2E8F0] leading-relaxed">
                      “{t.comment}”
                    </p>
                    <div className="mt-4 text-xs text-[#94A3B8]">
                      <span className="font-semibold text-white">{t.authorName}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{t.department}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-[#E2E8F0] py-8">
        <div className="max-w-[1280px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#64748B]">
          <div className="font-display font-bold text-[#0F172A] text-sm">CampusFind</div>
          <div>Centralized AI-assisted campus lost and found portal</div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate('browse')} className="hover:text-[#0F172A]">
              Browse Items
            </button>
            <button type="button" onClick={() => onNavigate('login')} className="hover:text-[#0F172A]">
              Sign In
            </button>
            <button type="button" onClick={() => onNavigate('register')} className="hover:text-[#0F172A]">
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
