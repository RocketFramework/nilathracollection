'use client';

import React, { useState } from 'react';
import {
  TrendingUp,
  X,
  Loader2,
  Sparkles,
  Search,
  CheckCircle2,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import {
  GoogleTrendsResearchResultDTO,
  TrendBlogBriefSuggestionDTO,
  TrendCountryCode,
  TrendCountryOptionDTO,
} from '@/dtos/google-trends.dto';
import { BlogWriterBriefDTO } from '@/dtos/ai-workforce.dto';
import {
  researchGoogleTrendsForAriaAction,
  saveGoogleTrendsToKnowledgeAction,
} from '@/actions/ai-workforce.actions';

interface Props {
  isOpen: boolean;
  agentId: string;
  onClose: () => void;
  onApplyBrief: (brief: BlogWriterBriefDTO, autoRun: boolean) => void;
  onKnowledgeSaved?: (msg: string) => void;
}

const COUNTRY_OPTIONS: TrendCountryOptionDTO[] = [
  { code: 'DE', name: 'Germany', regionGroup: 'Europe', flag: '🇩🇪' },
  { code: 'FR', name: 'France', regionGroup: 'Europe', flag: '🇫🇷' },
  { code: 'AE', name: 'UAE / Dubai', regionGroup: 'Middle East', flag: '🇦🇪' },
  { code: 'SA', name: 'Saudi Arabia', regionGroup: 'Middle East', flag: '🇸🇦' },
  { code: 'QA', name: 'Qatar', regionGroup: 'Middle East', flag: '🇶🇦' },
  { code: 'GB', name: 'United Kingdom', regionGroup: 'Europe', flag: '🇬🇧' },
  { code: 'CH', name: 'Switzerland', regionGroup: 'Europe', flag: '🇨🇭' },
  { code: 'NL', name: 'Netherlands', regionGroup: 'Europe', flag: '🇳🇱' },
  { code: 'IT', name: 'Italy', regionGroup: 'Europe', flag: '🇮🇹' },
  { code: 'US', name: 'United States', regionGroup: 'Americas', flag: '🇺🇸' },
  { code: 'IN', name: 'India', regionGroup: 'Asia-Pacific', flag: '🇮🇳' },
  { code: 'SG', name: 'Singapore', regionGroup: 'Asia-Pacific', flag: '🇸🇬' },
  { code: 'AU', name: 'Australia', regionGroup: 'Asia-Pacific', flag: '🇦🇺' },
];

const QUICK_PRESETS: Array<{ label: string; codes: TrendCountryCode[] }> = [
  { label: 'DE + FR + Middle East', codes: ['DE', 'FR', 'AE', 'SA', 'QA'] },
  { label: 'Middle East Only', codes: ['AE', 'SA', 'QA'] },
  { label: 'Europe Luxury', codes: ['DE', 'FR', 'GB', 'CH', 'NL', 'IT'] },
  { label: 'All Global Luxury', codes: ['DE', 'FR', 'AE', 'SA', 'QA', 'GB', 'CH', 'US', 'IN', 'SG', 'AU'] },
];

export default function GoogleTrendsBriefModal({
  isOpen,
  agentId,
  onClose,
  onApplyBrief,
  onKnowledgeSaved,
}: Props) {
  const [selectedCountries, setSelectedCountries] = useState<TrendCountryCode[]>([
    'DE',
    'FR',
    'AE',
    'SA',
    'QA',
  ]);
  const [loading, setLoading] = useState(false);
  const [savingKb, setSavingKb] = useState(false);
  const [kbSavedMsg, setKbSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GoogleTrendsResearchResultDTO | null>(null);

  if (!isOpen) return null;

  const toggleCountry = (code: TrendCountryCode) => {
    setSelectedCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleResearch = async () => {
    if (selectedCountries.length === 0) {
      setError('Select at least one source country first.');
      return;
    }
    setLoading(true);
    setError(null);
    setKbSavedMsg(null);
    try {
      const res = await researchGoogleTrendsForAriaAction(selectedCountries);
      if (!res.success || !res.result) {
        setError(res.error || 'Failed to fetch live Google Trends.');
        return;
      }
      setResult(res.result);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveToKnowledgeBase = async () => {
    if (!result || !agentId) return;
    setSavingKb(true);
    setError(null);
    try {
      const res = await saveGoogleTrendsToKnowledgeAction(agentId, result);
      if (!res.success || !res.saved) {
        setError(res.error || 'Failed to save trends to Knowledge Base.');
        return;
      }
      const msg = res.saved.updated
        ? `Updated "${res.saved.title}" in Aria's Knowledge Base!`
        : `Saved "${res.saved.title}" to Aria's Knowledge Base!`;
      setKbSavedMsg(msg);
      onKnowledgeSaved?.(msg);
    } finally {
      setSavingKb(false);
    }
  };

  const toBlogBrief = (s: TrendBlogBriefSuggestionDTO): BlogWriterBriefDTO => ({
    topic: s.title,
    targetAudience: s.targetAudience,
    category: s.category,
    tone: 'Evocative, refined Condé Nast Traveler editorial with authoritative local DMC expertise',
    wordCount: 1500,
    destinations: s.destinations,
    mustInclude: `${s.mustInclude}\n\nTarget Live Google Search Queries (${s.countryName}): ${s.searchQueries.join(', ')}\nBuyer Decision Intent: ${s.buyerIntent}`,
    heroImage: s.recommendedHeroImage,
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#E5E7EB] overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2421] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center">
              <TrendingUp size={18} className="text-[#E8C868]" />
            </div>
            <div>
              <h3 className="text-base font-bold font-playfair tracking-wide">
                Live Google Trends &amp; Source-Country Knowledge Base
              </h3>
              <p className="text-xs text-white/70">
                Pick any combination of source countries, scan live luxury Sri Lanka travel agency searches, save directly to Aria&apos;s Knowledge Base, or draft immediately.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>

        {/* Country Picker Controls */}
        <div className="px-6 py-4 bg-[#FAF8F4] border-b border-[#E5E0D8] space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 mr-1">
                Quick Presets:
              </span>
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setSelectedCountries(p.codes)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-neutral-200 hover:border-emerald-500 text-[11px] font-semibold text-neutral-700"
                >
                  {p.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedCountries([])}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold text-neutral-500 hover:text-rose-600"
              >
                Clear
              </button>
            </div>

            <button
              type="button"
              disabled={loading || selectedCountries.length === 0}
              onClick={handleResearch}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs disabled:opacity-50"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              {loading
                ? 'Scanning Live Google Demand...'
                : `Scan Trends (${selectedCountries.length} ${selectedCountries.length === 1 ? 'Country' : 'Countries'})`}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {COUNTRY_OPTIONS.map((c) => {
              const active = selectedCountries.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  onClick={() => toggleCountry(c.code)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                    active
                      ? 'bg-[#0F2421] text-white border-[#0F2421] shadow-xs'
                      : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-400'
                  }`}
                >
                  <span>{c.flag}</span>
                  <span>{c.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              {error}
            </div>
          )}

          {kbSavedMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
              {kbSavedMsg}
            </div>
          )}

          {!result && !loading && (
            <div className="py-12 text-center space-y-3">
              <TrendingUp size={36} className="mx-auto text-[#D4AF37]" />
              <h4 className="text-sm font-bold text-[#2B2B2B]">
                Select Your Target Source Countries Above &amp; Scan Live Google Demand
              </h4>
              <p className="text-xs text-neutral-500 max-w-lg mx-auto">
                Toggle any countries you want to target, click <strong>Scan Trends</strong>, and either save the full live search intelligence into <strong>Aria&apos;s Knowledge Base</strong> (so every future article uses it automatically) or draft one of the 5 briefs immediately.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-neutral-600">
              <Loader2 size={28} className="animate-spin text-emerald-700" />
              <p className="text-xs font-semibold">
                Pulling live Google search demand for {selectedCountries.join(', ')} and synthesizing 5 high-intent blog briefs...
              </p>
            </div>
          )}

          {result && !loading && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-3 bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-3">
                <div className="text-xs text-emerald-900 font-semibold flex items-center gap-2">
                  <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
                  <span>
                    Analyzed <strong>{result.signals.length}</strong> live Google queries across{' '}
                    <strong>{result.countries.join(', ')}</strong> ({new Date(result.fetchedAt).toLocaleTimeString()})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingKb || !agentId}
                  onClick={handleSaveToKnowledgeBase}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0F2421] hover:bg-black text-[#E8C868] text-xs font-bold shadow-xs disabled:opacity-50"
                >
                  {savingKb ? <Loader2 size={13} className="animate-spin" /> : <BookOpen size={13} />}
                  {savingKb ? 'Saving to Knowledge Base...' : 'Save to Aria’s Knowledge Base'}
                </button>
              </div>

              <div className="space-y-3.5">
                {result.briefSuggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5 hover:border-emerald-300 transition-colors shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3 flex-wrap">
                      <div className="space-y-1 flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-full bg-[#0F2421] text-[#E8C868] text-[10px] font-bold uppercase tracking-wider">
                            {s.countryName} ({s.countryCode})
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                            {s.category}
                          </span>
                        </div>
                        <h4 className="text-sm font-bold text-[#2B2B2B] leading-snug">
                          {s.title}
                        </h4>
                      </div>
                    </div>

                    <p className="text-xs text-neutral-600 leading-relaxed">
                      <strong className="text-neutral-800">Buyer Intent:</strong> {s.buyerIntent}
                    </p>

                    {s.searchQueries.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {s.searchQueries.map((q, qi) => (
                          <span
                            key={qi}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 text-emerald-900 text-[10px] font-mono"
                          >
                            <Search size={9} /> {q}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="text-[11px] text-neutral-500">
                      <strong>Target Audience:</strong> {s.targetAudience} · <strong>Regions:</strong> {s.destinations}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyBrief(toBlogBrief(s), false);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-bold"
                      >
                        Load into Brief Form <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyBrief(toBlogBrief(s), true);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0F2421] hover:bg-black text-white text-xs font-bold shadow-xs"
                      >
                        <Sparkles size={12} className="text-[#E8C868]" />
                        Draft Immediately with Aria
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
