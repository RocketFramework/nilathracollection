'use client';

import React, { useState } from 'react';
import {
  MessageSquareQuote,
  X,
  Loader2,
  Sparkles,
  Search,
  CheckCircle2,
  ArrowRight,
  BookOpen,
  Globe,
  MessagesSquare,
  Inbox,
} from 'lucide-react';
import { TrendCountryCode, TrendCountryOptionDTO } from '@/dtos/google-trends.dto';
import {
  TravellerPromptBriefSuggestionDTO,
  TravellerPromptSourceId,
  TravellerPromptsResearchResultDTO,
} from '@/dtos/traveller-prompts.dto';
import { BlogWriterBriefDTO } from '@/dtos/ai-workforce.dto';
import {
  researchTravellerPromptsForAriaAction,
  saveTravellerPromptsToKnowledgeAction,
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

const SOURCE_OPTIONS: Array<{
  id: TravellerPromptSourceId;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'conversational_search',
    label: 'Conversational AI Prompts',
    subtitle: 'Question & decision stems across target markets',
    icon: <Globe size={13} />,
  },
  {
    id: 'travel_communities',
    label: 'Luxury Travel Communities',
    subtitle: 'Real traveller questions (r/fattravel, r/chubbytravel, r/srilanka)',
    icon: <MessagesSquare size={13} />,
  },
  {
    id: 'nilathra_inquiries',
    label: 'Nilathra Inquiries (Anonymized)',
    subtitle: 'PII-scrubbed patterns from your custom requests & SPOC inbox',
    icon: <Inbox size={13} />,
  },
];

const SOURCE_LABEL_MAP: Record<TravellerPromptSourceId, string> = {
  conversational_search: 'Conversational Search',
  travel_communities: 'Travel Communities',
  nilathra_inquiries: 'Nilathra Inquiries',
};

export default function TravellerPromptsBriefModal({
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
  const [selectedSources, setSelectedSources] = useState<TravellerPromptSourceId[]>([
    'conversational_search',
    'travel_communities',
    'nilathra_inquiries',
  ]);
  const [loading, setLoading] = useState(false);
  const [savingKb, setSavingKb] = useState(false);
  const [kbSavedMsg, setKbSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TravellerPromptsResearchResultDTO | null>(null);

  if (!isOpen) return null;

  const toggleCountry = (code: TrendCountryCode) => {
    setSelectedCountries((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const toggleSource = (id: TravellerPromptSourceId) => {
    setSelectedSources((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    );
  };

  const handleScan = async () => {
    if (selectedSources.length === 0) {
      setError('Select at least one traveller prompt source first.');
      return;
    }
    setLoading(true);
    setError(null);
    setKbSavedMsg(null);
    try {
      const res = await researchTravellerPromptsForAriaAction(selectedCountries, selectedSources);
      if (!res.success || !res.result) {
        setError(res.error || 'Failed to scan Traveller AI Prompts.');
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
      const res = await saveTravellerPromptsToKnowledgeAction(agentId, result);
      if (!res.success || !res.saved) {
        setError(res.error || 'Failed to save Traveller Prompts to Knowledge Base.');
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

  const toBlogBrief = (s: TravellerPromptBriefSuggestionDTO): BlogWriterBriefDTO => ({
    topic: s.title,
    targetAudience: s.targetAudience,
    category: s.category,
    tone: 'Evocative, refined Condé Nast Traveler editorial structured for AI assistant citations (GEO/AEO)',
    wordCount: 1500,
    destinations: s.destinations,
    mustInclude: [
      `Primary Traveller AI Prompt to Answer Directly: "${s.primaryPrompt}"`,
      s.followUpPrompts.length > 0
        ? `Follow-Up Traveller Prompts (use as H2 question headings & FAQ items):\n${s.followUpPrompts.map((p) => `- ${p}`).join('\n')}`
        : '',
      s.aiCitationAngle ? `GEO / AI Citation Strategy: ${s.aiCitationAngle}` : '',
      s.mustInclude ? `Editorial Proof Points & Table Guidance: ${s.mustInclude}` : '',
      'GEO Structure Rule: Open every question-based H2 with a crisp 2-3 sentence direct answer so ChatGPT, Gemini, Perplexity, and Google AI Overviews can quote Nilathra cleanly, and include at least one structured Markdown comparison table.',
    ]
      .filter(Boolean)
      .join('\n\n'),
    heroImage: s.recommendedHeroImage,
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-[#E5E7EB] overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2421] text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-300/40 flex items-center justify-center">
              <MessageSquareQuote size={18} className="text-violet-200" />
            </div>
            <div>
              <h3 className="text-base font-bold font-playfair tracking-wide">
                Traveller AI Prompts &amp; Real Questions Radar (GEO / AEO)
              </h3>
              <p className="text-xs text-white/70">
                Discover the real prompts &amp; questions luxury travellers ask AI tools, communities, and your concierge — then write citation-ready blogs aligned to them.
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

        {/* Source & Market Controls */}
        <div className="px-6 py-4 bg-[#FAF8F4] border-b border-[#E5E0D8] space-y-3 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              Prompt Sources ({selectedSources.length}/3 Active)
            </span>
            <button
              type="button"
              disabled={loading || selectedSources.length === 0}
              onClick={handleScan}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {loading ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
              {loading ? 'Scanning Traveller Prompts...' : 'Scan Traveller Prompts'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {SOURCE_OPTIONS.map((src) => {
              const active = selectedSources.includes(src.id);
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => toggleSource(src.id)}
                  className={`text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-violet-50 border-violet-400 text-violet-950 shadow-2xs'
                      : 'bg-white border-neutral-200 text-neutral-600 hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <span className={active ? 'text-violet-700' : 'text-neutral-400'}>
                      {src.icon}
                    </span>
                    <span>{src.label}</span>
                  </div>
                  <p className="text-[10px] text-neutral-500 mt-0.5 leading-snug">{src.subtitle}</p>
                </button>
              );
            })}
          </div>

          {selectedSources.includes('conversational_search') && (
            <div className="space-y-1.5 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Markets for Conversational Prompts:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COUNTRY_OPTIONS.map((c) => {
                  const active = selectedCountries.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() => toggleCountry(c.code)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-[#0F2421] text-white border-[#0F2421]'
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
          )}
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
              <MessageSquareQuote size={36} className="mx-auto text-violet-600" />
              <h4 className="text-sm font-bold text-[#2B2B2B]">
                Scan Real Traveller Prompts &amp; Questions for Aria
              </h4>
              <p className="text-xs text-neutral-500 max-w-lg mx-auto">
                Click <strong>Scan Traveller Prompts</strong> to mine live conversational search prompts, real luxury traveller community questions, and anonymized Nilathra inquiries — then save them to <strong>Aria&apos;s Knowledge Base</strong> or draft a GEO-optimized article immediately.
              </p>
            </div>
          )}

          {loading && (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-neutral-600">
              <Loader2 size={28} className="animate-spin text-violet-700" />
              <p className="text-xs font-semibold">
                Scanning real traveller prompts across {selectedSources.length} source{selectedSources.length === 1 ? '' : 's'} and crafting 5 AI-citation-ready blog briefs...
              </p>
            </div>
          )}

          {result && !loading && (
            <>
              <div className="flex items-center justify-between flex-wrap gap-3 bg-violet-50/70 border border-violet-200 rounded-xl px-4 py-3">
                <div className="text-xs text-violet-950 font-semibold flex items-center gap-2 flex-wrap">
                  <CheckCircle2 size={15} className="text-violet-700 shrink-0" />
                  <span>
                    Analyzed <strong>{result.signals.length}</strong> real traveller prompts (
                    Search: {result.sourceCounts.conversational_search} · Communities:{' '}
                    {result.sourceCounts.travel_communities} · Nilathra Inquiries:{' '}
                    {result.sourceCounts.nilathra_inquiries})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={savingKb || !agentId}
                  onClick={handleSaveToKnowledgeBase}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0F2421] hover:bg-black text-[#E8C868] text-xs font-bold shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {savingKb ? <Loader2 size={13} className="animate-spin" /> : <BookOpen size={13} />}
                  {savingKb ? 'Saving to Knowledge Base...' : 'Save to Aria’s Knowledge Base'}
                </button>
              </div>

              <div className="space-y-3.5">
                {result.briefSuggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5 hover:border-violet-300 transition-colors shadow-2xs"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                        {s.category}
                      </span>
                      {s.sourceBreakdown.map((src) => (
                        <span
                          key={src}
                          className="px-2 py-0.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 text-[10px] font-semibold"
                        >
                          {SOURCE_LABEL_MAP[src] || src}
                        </span>
                      ))}
                    </div>

                    <h4 className="text-sm font-bold text-[#2B2B2B] leading-snug">{s.title}</h4>

                    {s.primaryPrompt && (
                      <div className="rounded-xl bg-[#F8F6FB] border border-violet-200/80 px-3.5 py-2.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-violet-700 mb-0.5">
                          Traveller AI Prompt
                        </div>
                        <p className="text-xs text-[#2B2B2B] italic">
                          &ldquo;{s.primaryPrompt}&rdquo;
                        </p>
                      </div>
                    )}

                    {s.aiCitationAngle && (
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        <strong className="text-neutral-800">AI Citation Angle (GEO):</strong>{' '}
                        {s.aiCitationAngle}
                      </p>
                    )}

                    {s.followUpPrompts.length > 0 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                          Follow-Up Prompts (H2s &amp; FAQ)
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {s.followUpPrompts.map((p, pi) => (
                            <span
                              key={pi}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-700 text-[10px]"
                            >
                              <MessageSquareQuote size={9} className="text-violet-600 shrink-0" />
                              {p}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="text-[11px] text-neutral-500">
                      <strong>Target Audience:</strong> {s.targetAudience} ·{' '}
                      <strong>Regions:</strong> {s.destinations}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          onApplyBrief(toBlogBrief(s), false);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-bold cursor-pointer"
                      >
                        Load into Brief Form <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyBrief(toBlogBrief(s), true);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[#0F2421] hover:bg-black text-white text-xs font-bold shadow-xs cursor-pointer"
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
