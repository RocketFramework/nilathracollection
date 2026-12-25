"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, CalendarDays, ShieldCheck, Sparkles } from "lucide-react";

export interface MonthlyAllocationSlot {
  /** YYYY-MM key (ready for future DB linkage to tours / requests) */
  monthKey: string;
  monthLabel: string;
  shortMonth: string;
  year: number;
  seasonNote: string;
  capacity: number;
  reserved: number;
  remaining: number;
  status: "waitlist" | "limited" | "open";
}

const PEAK_MONTHS = new Set([0, 1, 7, 10, 11]); // Jan, Feb, Aug, Nov, Dec
const SHOULDER_MONTHS = new Set([2, 3, 6]); // Mar, Apr, Jul

const SEASON_NOTES: Record<number, { note: string; isPeak: boolean }> = {
  0: { note: "South-West & Highlands Peak", isPeak: true },
  1: { note: "Prime Dry Season", isPeak: true },
  2: { note: "Highland & Whale Season", isPeak: false },
  3: { note: "Hill Country & Avurudu", isPeak: false },
  4: { note: "East Coast & Cultural Triangle", isPeak: false },
  5: { note: "Trincomalee & Pasikudah Coast", isPeak: false },
  6: { note: "Minneriya Gathering & Kandy", isPeak: false },
  7: { note: "Esala Perahera & Wildlife Peak", isPeak: true },
  8: { note: "East Coast & Tea Country", isPeak: false },
  9: { note: "Quiet Sanctuary Season", isPeak: false },
  10: { note: "Early South Coast Peak", isPeak: true },
  11: { note: "Festive & Winter Peak", isPeak: true },
};

/**
 * Deterministic pseudo-random picker seeded by target year/month + current date bucket
 * so SSR and client hydration always match (no React hydration mismatch and no jarring jumps on refresh).
 */
function pickDeterministicRandom<T>(options: readonly T[], seed: number): T {
  let x = (seed ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  x = (x ^ (x >>> 16)) >>> 0;
  return options[x % options.length];
}

/**
 * Generates a realistic, seasonally calibrated 6-month private allocation ledger.
 * Structured around `MonthlyAllocationSlot` so live `tours` / `requests` counts
 * can replace the simulated reservations later without changing the UI.
 */
function buildProjectedAllocations(referenceDate: Date): MonthlyAllocationSlot[] {
  const startOffset = referenceDate.getDate() >= 18 ? 1 : 0;
  const slots: MonthlyAllocationSlot[] = [];

  for (let i = 0; i < 6; i++) {
    const target = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth() + startOffset + i,
      1
    );
    const year = target.getFullYear();
    const monthIdx = target.getMonth();
    const monthKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}`;
    const monthLabel = target.toLocaleDateString("en-US", { month: "long" });
    const shortMonth = target.toLocaleDateString("en-US", { month: "short" });
    const season = SEASON_NOTES[monthIdx] || { note: "Private Season", isPeak: false };

    // Strict monthly limit of 8 private groups
    const capacity = 8;

    // Seed shifts every ~3 days per (year, month) so availability varies organically without hydration mismatch
    const dayBucket = Math.floor(referenceDate.getUTCDate() / 3);
    const seed = year * 10007 + (monthIdx + 1) * 313 + dayBucket * 97 + i * 17;

    let remaining: number;
    if (PEAK_MONTHS.has(monthIdx)) {
      // Peak (Nov, Dec, Jan, Feb, Aug): randomly 1, 2, or 3 slots
      remaining = pickDeterministicRandom([1, 2, 3], seed);
    } else if (SHOULDER_MONTHS.has(monthIdx)) {
      // Shoulder (Mar, Apr, Jul): randomly 3, 4, or 5 slots
      remaining = pickDeterministicRandom([3, 4, 5], seed);
    } else {
      // Other months (May, Jun, Sep, Oct): randomly 5, 6, 7, or 8 slots
      remaining = pickDeterministicRandom([5, 6, 7, 8], seed);
    }

    const clampedRemaining = Math.max(0, Math.min(capacity, remaining));
    const reserved = capacity - clampedRemaining;
    const status: MonthlyAllocationSlot["status"] =
      clampedRemaining === 0
        ? "waitlist"
        : clampedRemaining <= 3
          ? "limited"
          : "open";

    slots.push({
      monthKey,
      monthLabel,
      shortMonth,
      year,
      seasonNote: season.note,
      capacity,
      reserved,
      remaining: clampedRemaining,
      status,
    });
  }

  return slots;
}

export default function MonthlyAllocationSection() {
  const allocations = useMemo(() => buildProjectedAllocations(new Date()), []);
  // Default highlight: nearest month with limited slots remaining (or first slot)
  const defaultFocusIdx = useMemo(() => {
    const idx = allocations.findIndex((s) => s.remaining > 0 && s.remaining <= 3);
    return idx >= 0 ? idx : 0;
  }, [allocations]);

  const [selectedIdx, setSelectedIdx] = useState<number>(defaultFocusIdx);
  const featuredSlot = allocations[defaultFocusIdx] || allocations[0];
  const activeSlot = allocations[selectedIdx] || featuredSlot;

  return (
    <section
      aria-label="Monthly Private Group Allocation Ledger"
      className="relative py-20 md:py-24 px-6 md:px-12 bg-[#081311] text-white overflow-hidden border-y border-[#D4AF37]/20"
    >
      {/* Subtle architectural radial glow */}
      <div className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[780px] h-[280px] rounded-full bg-[#D4AF37]/10 blur-[110px]" />

      <div className="relative z-10 max-w-7xl mx-auto space-y-10">
        {/* Top Editorial Statement */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
          <div className="lg:col-span-8 space-y-4">
            <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-[#D4AF37]/30">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E8C868] opacity-65" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D4AF37]" />
              </span>
              <span className="text-[10px] font-bold uppercase tracking-[0.28em] text-[#E8C868]">
                Private Commission Ledger · 8 Groups / Month
              </span>
            </div>

            <h2 className="font-serif text-3xl sm:text-4xl md:text-[2.75rem] leading-[1.12] text-white">
              Intentionally Limited to{" "}
              <span className="italic font-light text-[#E8C868]">
                8 Private Groups
              </span>{" "}
              Each Month.
            </h2>

            <p className="text-white/75 text-sm md:text-base font-light leading-relaxed max-w-3xl">
              At Nilathra, even a five-minute wait is treated as a service failure.
              Our commissions reflect the reality that you are not purchasing a
              fixed itinerary — you are retaining our entire concierge and
              operations team alongside you throughout the journey, adapting and
              reshaping every hour in real time to suit your mood and dynamic
              needs. That level of flexibility cannot be scaled, which is why we
              strictly cap intake at{" "}
              <span className="text-white font-medium">8 private groups per month</span>.
              {featuredSlot && (
                <>
                  {" "}
                  Currently{" "}
                  <span className="text-[#E8C868] font-medium">
                    {featuredSlot.remaining}{" "}
                    {featuredSlot.remaining === 1 ? "allocation" : "allocations"}{" "}
                    remaining for {featuredSlot.monthLabel} {featuredSlot.year}
                  </span>
                  .
                </>
              )}
            </p>
          </div>

          {/* Right-side Quiet Concierge Assurance */}
          <div className="lg:col-span-4 flex flex-col items-start lg:items-end justify-end gap-2 text-left lg:text-right">
            <div className="inline-flex items-center gap-2 text-xs text-white/80">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
              <span>Zero-Delay Standard · Live Team Throughout</span>
            </div>
            <p className="text-[11px] text-white/50 tracking-wide">
              Full itinerary fluidity on the ground · Select a departure window below.
            </p>
          </div>
        </div>

        {/* 6-Month Rolling Allocation Horizon */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
          {allocations.map((slot, idx) => {
            const isSelected = idx === selectedIdx;
            const fillPct = Math.round((slot.reserved / slot.capacity) * 100);

            return (
              <motion.button
                key={slot.monthKey}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                whileHover={{ y: -2 }}
                transition={{ duration: 0.2 }}
                className={`text-left rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  isSelected
                    ? "bg-[#112622] border-[#D4AF37] shadow-[0_12px_35px_rgba(212,175,55,0.16)]"
                    : "bg-white/[0.03] border-white/10 hover:border-[#D4AF37]/45 hover:bg-white/[0.05]"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-white/45">
                      {slot.year}
                    </span>
                    <span
                      className={`whitespace-nowrap shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] px-2 py-0.5 rounded-full border ${
                        slot.status === "waitlist"
                          ? "bg-white/10 text-white/70 border-white/15"
                          : slot.status === "limited"
                            ? "bg-[#D4AF37]/15 text-[#E8C868] border-[#D4AF37]/40"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      }`}
                    >
                      {slot.status === "waitlist"
                        ? "Waitlist"
                        : slot.remaining <= 2
                          ? `Final ${slot.remaining}`
                          : slot.status === "limited"
                            ? "Limited"
                            : "Open"}
                    </span>
                  </div>

                  <p className="font-serif text-xl text-white leading-tight">
                    {slot.monthLabel}
                  </p>
                  <p className="text-[10px] text-white/45 leading-snug line-clamp-1">
                    {slot.seasonNote}
                  </p>
                </div>

                <div className="space-y-2">
                  {/* Thin brushed-gold capacity bar */}
                  <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        slot.status === "limited" || slot.status === "waitlist"
                          ? "bg-gradient-to-r from-[#C89D28] to-[#E8C868]"
                          : "bg-emerald-400/80"
                      }`}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>

                  <div className="flex items-baseline justify-between gap-2 text-[11px]">
                    <span
                      className={`whitespace-nowrap ${
                        slot.remaining <= 3
                          ? "font-semibold text-[#E8C868]"
                          : "font-medium text-white/85"
                      }`}
                    >
                      {slot.remaining === 0
                        ? "Fully allocated"
                        : `${slot.remaining} ${slot.remaining === 1 ? "slot" : "slots"} left`}
                    </span>
                    <span className="font-mono text-[10px] text-white/40 whitespace-nowrap">
                      {slot.reserved}/{slot.capacity}
                    </span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Selected Month Concierge Action Bar */}
        {activeSlot && (
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-white/[0.03] backdrop-blur-md px-5 py-4 md:px-7 md:py-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                <CalendarDays className="w-4 h-4 text-[#E8C868]" />
              </div>
              <div>
                <p className="text-sm text-white font-medium">
                  {activeSlot.monthLabel} {activeSlot.year} —{" "}
                  <span className="text-[#E8C868]">
                    {activeSlot.remaining === 0
                      ? "Waitlist open for priority cancellations"
                      : `${activeSlot.remaining} of ${activeSlot.capacity} private group ${activeSlot.remaining === 1 ? "allocation" : "allocations"} available`}
                  </span>
                </p>
                <p className="text-xs text-white/55 mt-0.5">
                  {activeSlot.seasonNote} · Complimentary 48-hour courtesy hold while we design your itinerary.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href={`/contact?month=${activeSlot.monthKey}`}
                className="group inline-flex items-center gap-2.5 px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#E5C76B] to-[#C89D28] text-[#0B1A17] text-[11px] font-bold uppercase tracking-[0.2em] shadow-[0_10px_30px_rgba(212,175,55,0.28)] hover:scale-[1.02] transition-all"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {activeSlot.status === "waitlist"
                    ? `Join ${activeSlot.shortMonth} Waitlist`
                    : `Reserve ${activeSlot.shortMonth} Allocation`}
                </span>
                <ArrowUpRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
