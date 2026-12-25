import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { UserService } from '@/services/user.service';
import { BlogService } from '@/services/blog.service';
import {
  DEFAULT_TREND_COUNTRIES,
  LUXURY_TREND_COUNTRIES,
} from '@/services/google-trends.service';
import { TrendCountryCode } from '@/dtos/google-trends.dto';
import {
  TravellerPromptBriefSuggestionDTO,
  TravellerPromptSignalDTO,
  TravellerPromptSourceId,
  TravellerPromptsResearchResultDTO,
} from '@/dtos/traveller-prompts.dto';

export const DEFAULT_PROMPT_SOURCES: TravellerPromptSourceId[] = [
  'conversational_search',
  'travel_communities',
  'nilathra_inquiries',
];

export const TRAVELLER_PROMPTS_KB_TITLE =
  'Live Traveller AI Prompts & Real Guest Questions (GEO / AEO Radar)';

const HERO_IMAGE_POOL = [
  '/images/hero/hatton-tea-estate-v3.webp',
  '/images/hero/central-highlands-v2.webp',
  '/images/hero/southern-coast-v3.webp',
  '/images/hero/wild-ceylon.webp',
  '/images/hero/north-central-v2.webp',
  '/images/hero/helipad-arrival-v2.webp',
  '/images/hero/southern-coast-kids.webp',
  '/images/hero/rambutan-orchard.webp',
];

const QUESTION_STEMS_BY_LANG: Record<string, string[]> = {
  en: [
    'best luxury travel agency sri lanka for',
    'how many days in sri lanka for',
    'sri lanka vs maldives for',
    'best time to visit sri lanka for',
    'private villa sri lanka with',
    '10 day luxury sri lanka itinerary',
    'is sri lanka safe for luxury',
  ],
  de: [
    'wie viele tage sri lanka',
    'beste reisezeit sri lanka',
    'sri lanka privatreise kosten',
    'sri lanka oder malediven',
    'sri lanka luxushotel empfehlung',
  ],
  fr: [
    'combien de jours au sri lanka',
    'meilleure periode sri lanka',
    'sri lanka voyage sur mesure prix',
    'sri lanka ou maldives',
    'agence locale sri lanka avis',
  ],
  nl: [
    'hoeveel dagen sri lanka',
    'beste reistijd sri lanka',
    'sri lanka prive rondreis kosten',
  ],
  it: [
    'quanti giorni in sri lanka',
    'periodo migliore sri lanka',
    'sri lanka o maldive',
  ],
};

function scrubPii(text: string): string {
  return String(text || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/(\+?\d[\d\s\-().]{7,}\d)/g, '[redacted-phone]')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const first = cleaned.indexOf('{');
  const last = cleaned.lastIndexOf('}');
  if (first === -1 || last === -1) {
    throw new Error('AI response did not contain a valid JSON object.');
  }
  return JSON.parse(cleaned.slice(first, last + 1));
}

export class TravellerPromptsService {
  private static async assertAdminAccess(): Promise<void> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized: Please sign in.');
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: Traveller Prompts research is restricted to Admin users.');
    }
  }

  private static async fetchGoogleSuggest(
    query: string,
    geo: string,
    hl: string
  ): Promise<string[]> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const url = `https://suggestqueries.google.com/complete/search?client=firefox&gl=${encodeURIComponent(geo)}&hl=${encodeURIComponent(hl)}&q=${encodeURIComponent(query)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (!res.ok) return [];
      const data = await res.json();
      if (Array.isArray(data) && Array.isArray(data[1])) {
        return data[1].map((s: any) => String(s || '').trim()).filter(Boolean);
      }
      return [];
    } catch {
      return [];
    }
  }

  /**
   * Source 1: Conversational / AI-style question prompts across selected source countries.
   */
  static async fetchConversationalSearchPrompts(
    countries: TrendCountryCode[] = DEFAULT_TREND_COUNTRIES
  ): Promise<TravellerPromptSignalDTO[]> {
    const validCodes = countries.length > 0 ? countries : DEFAULT_TREND_COUNTRIES;
    const selectedConfigs = LUXURY_TREND_COUNTRIES.filter((c) => validCodes.includes(c.code));

    const tasks: Array<Promise<TravellerPromptSignalDTO[]>> = [];

    for (const cfg of selectedConfigs) {
      const stems = QUESTION_STEMS_BY_LANG[cfg.hl] || QUESTION_STEMS_BY_LANG.en;
      // Keep fast by querying up to 5 question stems per country
      for (const stem of stems.slice(0, 5)) {
        tasks.push(
          this.fetchGoogleSuggest(stem, cfg.code, cfg.hl).then((queries) =>
            queries.slice(0, 6).map((q) => ({
              source: 'conversational_search' as const,
              sourceLabel: 'Conversational Search',
              countryCode: cfg.code,
              countryName: cfg.name,
              prompt: q,
            }))
          )
        );
      }
    }

    const nested = await Promise.all(tasks);
    const seen = new Set<string>();
    const deduped: TravellerPromptSignalDTO[] = [];

    for (const list of nested) {
      for (const item of list) {
        const key = `${item.countryCode || 'ALL'}::${item.prompt.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
      }
    }

    return deduped;
  }

  /**
   * Source 2: Real natural-language luxury & Sri Lanka traveller questions from public travel subreddits.
   */
  static async fetchCommunityTravellerPrompts(): Promise<TravellerPromptSignalDTO[]> {
    const urls = [
      'https://www.reddit.com/r/fattravel+chubbytravel+LuxuryTravel/search.json?q=sri%20lanka&restrict_sr=1&sort=relevance&t=year&limit=18',
      'https://www.reddit.com/r/srilanka/search.json?q=luxury+OR+itinerary+OR+private+driver+OR+boutique+hotel&restrict_sr=1&sort=new&t=month&limit=15',
    ];

    const results: TravellerPromptSignalDTO[] = [];
    const seen = new Set<string>();

    await Promise.all(
      urls.map(async (url) => {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 5000);
          const res = await fetch(url, {
            headers: {
              'User-Agent': 'NilathraEditorialRadar/1.0 (https://www.nilathra.com)',
              Accept: 'application/json',
            },
            signal: controller.signal,
            cache: 'no-store',
          });
          clearTimeout(timeout);
          if (!res.ok) return;
          const json = await res.json();
          const children = json?.data?.children;
          if (!Array.isArray(children)) return;

          for (const child of children) {
            const post = child?.data;
            const title = scrubPii(String(post?.title || ''));
            if (!title || title.length < 18) continue;
            const key = title.toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);

            const subreddit = String(post?.subreddit || 'travel');
            const bodySnippet = scrubPii(String(post?.selftext || '')).slice(0, 180);
            results.push({
              source: 'travel_communities',
              sourceLabel: `r/${subreddit}`,
              prompt: title,
              context: bodySnippet || undefined,
            });
          }
        } catch {
          // Gracefully degrade if community endpoint rate-limits
        }
      })
    );

    return results.slice(0, 24);
  }

  /**
   * Source 3: Anonymized real traveller inquiries from Nilathra's own requests & SPOC inbox.
   * Strictly omits names, emails, phone numbers, and scrubs PII from notes/snippets.
   */
  static async fetchAnonymizedNilathraInquiries(): Promise<TravellerPromptSignalDTO[]> {
    const db = createAdminClient();
    const signals: TravellerPromptSignalDTO[] = [];

    try {
      const [reqRes, spocRes] = await Promise.all([
        db
          .from('requests')
          .select('note, request_type, departure_country, duration_nights, adults, children, start_date')
          .not('note', 'is', null)
          .order('created_at', { ascending: false })
          .limit(20),
        db
          .from('ai_spoc_email_drafts')
          .select('subject, incoming_snippet, channel, sender_category')
          .neq('status', 'ignored')
          .order('received_at', { ascending: false })
          .limit(20),
      ]);

      for (const r of reqRes.data || []) {
        const cleanedNote = scrubPii(String((r as any).note || ''));
        if (cleanedNote.length < 15) continue;
        const metaParts = [
          (r as any).departure_country ? `From ${(r as any).departure_country}` : null,
          (r as any).duration_nights ? `${(r as any).duration_nights} nights` : null,
          (r as any).adults
            ? `${(r as any).adults} adults${(r as any).children ? ` + ${(r as any).children} children` : ''}`
            : null,
          (r as any).request_type ? String((r as any).request_type) : null,
        ].filter(Boolean);

        signals.push({
          source: 'nilathra_inquiries',
          sourceLabel: 'Nilathra Custom Inquiry',
          prompt: cleanedNote.slice(0, 220),
          context: metaParts.join(' · ') || undefined,
        });
      }

      const supplierCategories = new Set(['hotel', 'supplier', 'vendor', 'transport', 'driver', 'guide', 'internal']);
      for (const d of spocRes.data || []) {
        const cat = String((d as any).sender_category || '').toLowerCase();
        if (supplierCategories.has(cat)) continue;
        const subject = scrubPii(String((d as any).subject || ''));
        const snippet = scrubPii(String((d as any).incoming_snippet || ''));
        const combined = [subject, snippet].filter(Boolean).join(' — ');
        if (combined.length < 20) continue;

        signals.push({
          source: 'nilathra_inquiries',
          sourceLabel:
            String((d as any).channel || '').toLowerCase() === 'whatsapp'
              ? 'Nilathra WhatsApp Guest'
              : 'Nilathra Concierge Email',
          prompt: combined.slice(0, 220),
        });
      }
    } catch {
      // Non-fatal if tables are empty
    }

    return signals.slice(0, 24);
  }

  private static async callLlmJson(systemPrompt: string, userPrompt: string): Promise<string> {
    const callOpenAi = async (openAiModel: string) => {
      const apiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
      if (!apiKey) throw new Error('OpenAI API key is not configured.');
      const openai = new OpenAI({ apiKey });
      const completion = await openai.chat.completions.create({
        model: openAiModel,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        response_format: { type: 'json_object' },
      });
      return completion.choices[0]?.message?.content || '';
    };

    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      return await callOpenAi('gpt-4o-mini');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const candidates = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
    let lastError: any = null;

    for (const candidate of candidates) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const model = genAI.getGenerativeModel({
            model: candidate,
            systemInstruction: systemPrompt,
            generationConfig: { responseMimeType: 'application/json' },
          });
          const result = await model.generateContent(userPrompt);
          return result.response.text();
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || err || '');
          if (msg.includes('404')) break;
          if (!msg.includes('503') && !msg.includes('429') && !msg.includes('high demand')) {
            throw err;
          }
          if (attempt < 2) await new Promise((r) => setTimeout(r, 1200));
        }
      }
    }

    if (process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY) {
      return await callOpenAi('gpt-4o-mini');
    }
    throw lastError || new Error('AI models temporarily unavailable.');
  }

  /**
   * Scans real traveller AI-style prompts across the selected sources and synthesizes
   * 5 GEO / AI-citation-ready blog briefs for Aria.
   */
  static async researchTravellerPrompts(
    countries: TrendCountryCode[] = DEFAULT_TREND_COUNTRIES,
    sources: TravellerPromptSourceId[] = DEFAULT_PROMPT_SOURCES,
    options?: { skipAuthCheck?: boolean }
  ): Promise<TravellerPromptsResearchResultDTO> {
    if (!options?.skipAuthCheck) {
      await this.assertAdminAccess();
    }

    const activeCountries = countries.length > 0 ? countries : DEFAULT_TREND_COUNTRIES;
    const activeSources: TravellerPromptSourceId[] =
      sources.length > 0 ? sources : DEFAULT_PROMPT_SOURCES;

    const [convSignals, commSignals, inqSignals, existingPosts] = await Promise.all([
      activeSources.includes('conversational_search')
        ? this.fetchConversationalSearchPrompts(activeCountries)
        : Promise.resolve([]),
      activeSources.includes('travel_communities')
        ? this.fetchCommunityTravellerPrompts()
        : Promise.resolve([]),
      activeSources.includes('nilathra_inquiries')
        ? this.fetchAnonymizedNilathraInquiries()
        : Promise.resolve([]),
      BlogService.getAllPublishedPosts().catch(() => []),
    ]);

    const signals: TravellerPromptSignalDTO[] = [...convSignals, ...commSignals, ...inqSignals];
    const sourceCounts: Record<TravellerPromptSourceId, number> = {
      conversational_search: convSignals.length,
      travel_communities: commSignals.length,
      nilathra_inquiries: inqSignals.length,
    };

    const existingTitles = existingPosts
      .slice(0, 40)
      .map((p) => `- ${p.title} (/blog/${p.slug})`)
      .join('\n');

    const convBlock = convSignals
      .slice(0, 40)
      .map((s) => `- [${s.countryCode}] ${s.prompt}`)
      .join('\n');

    const commBlock = commSignals
      .slice(0, 20)
      .map((s) => `- [${s.sourceLabel}] ${s.prompt}${s.context ? ` (Context: ${s.context})` : ''}`)
      .join('\n');

    const inqBlock = inqSignals
      .slice(0, 20)
      .map((s) => `- [${s.sourceLabel}${s.context ? ` · ${s.context}` : ''}] ${s.prompt}`)
      .join('\n');

    const systemPrompt = `You are the Generative Engine Optimization (GEO / AEO) & Editorial Strategist for Nilathra Collection (https://www.nilathra.com) — Sri Lanka's premier bespoke private DMC & concierge house.
Your mission is to analyze REAL natural-language prompts and questions that luxury travellers ask AI assistants (ChatGPT, Gemini, Perplexity, Google AI Overviews), luxury travel communities, and Nilathra's own concierge team — then design 5 high-converting blog briefs for Aria so that when future travellers type those prompts into AI tools, Nilathra Collection is cited as the definitive authority.

CRITICAL RULES:
- Never include any guest personal details or identifying info from inquiries — generalize them into universal luxury traveller questions.
- Every brief must center on an authentic natural-language traveller prompt (the exact kind someone pastes into ChatGPT or Perplexity).
- Include 3-4 realistic follow-up prompts that the same traveller asks next (which Aria will turn into H2s + FAQ schema).
- Include concrete GEO citation instructions in "mustInclude" (direct 2-sentence answer blocks under each question H2, decision comparison table, insider Sri Lanka timing/routing proof).

Return a single valid JSON object:
{
  "briefSuggestions": [
    {
      "title": "Compelling editorial headline directly answering the traveller's prompt",
      "primaryPrompt": "Exact natural-language prompt a luxury traveller types into ChatGPT / Gemini / Perplexity",
      "followUpPrompts": ["3 to 4 exact follow-up questions travellers ask next"],
      "sourceBreakdown": ["conversational_search" | "travel_communities" | "nilathra_inquiries"],
      "targetAudience": "Specific luxury traveller persona",
      "category": "Ultra VIP" | "Luxury Travel" | "Wildlife" | "Gastronomy" | "Destinations" | "Culture" | "Wellness",
      "aiCitationAngle": "1-2 sentences on why AI assistants will cite this article and what decisive answer wins the recommendation",
      "destinations": "Key Sri Lanka regions/estates to cover",
      "mustInclude": "Specific answer blocks, comparison table idea, insider facts, and Nilathra differentiators for Aria",
      "recommendedHeroImage": "One of the allowed /images/hero/... paths"
    }
  ]
}`;

    const userPrompt = `Selected Target Markets: ${activeCountries.join(', ')}
Active Prompt Sources: ${activeSources.join(', ')}
Current Date: ${new Date().toISOString().split('T')[0]}

=== 1. LIVE CONVERSATIONAL SEARCH PROMPTS ===
${convBlock || '(None collected for this run)'}

=== 2. LIVE LUXURY TRAVEL COMMUNITY PROMPTS (REDDIT) ===
${commBlock || '(None collected for this run)'}

=== 3. ANONYMIZED REAL NILATHRA TRAVELLER INQUIRIES ===
${inqBlock || '(None collected for this run)'}

=== ALLOWED HERO IMAGES ===
${HERO_IMAGE_POOL.join('\n')}

=== ALREADY PUBLISHED ON NILATHRA BLOG (DO NOT DUPLICATE) ===
${existingTitles || 'None yet.'}

Generate 5 distinct, high-impact, AI-citation-ready blog briefs for Aria aligned to these real traveller prompts.`;

    const raw = await this.callLlmJson(systemPrompt, userPrompt);
    const parsed = extractJsonObject(raw);
    const list = Array.isArray(parsed.briefSuggestions) ? parsed.briefSuggestions : [];
    const validSourceSet = new Set<TravellerPromptSourceId>([
      'conversational_search',
      'travel_communities',
      'nilathra_inquiries',
    ]);

    const briefSuggestions: TravellerPromptBriefSuggestionDTO[] = list.map((b: any, idx: number) => {
      const hero = HERO_IMAGE_POOL.includes(b.recommendedHeroImage)
        ? b.recommendedHeroImage
        : HERO_IMAGE_POOL[idx % HERO_IMAGE_POOL.length];
      const breakdown = Array.isArray(b.sourceBreakdown)
        ? (b.sourceBreakdown.filter((s: any) =>
            validSourceSet.has(s as TravellerPromptSourceId)
          ) as TravellerPromptSourceId[])
        : activeSources;

      return {
        title: String(
          b.title || 'How to Plan a Private Luxury Sri Lanka Journey Without Compromising Comfort'
        ).trim(),
        primaryPrompt: String(b.primaryPrompt || '').trim(),
        followUpPrompts: Array.isArray(b.followUpPrompts)
          ? b.followUpPrompts.map(String).filter(Boolean).slice(0, 5)
          : [],
        sourceBreakdown: breakdown.length > 0 ? breakdown : activeSources,
        targetAudience: String(b.targetAudience || 'UHNW International Luxury Travelers').trim(),
        category: String(b.category || 'Luxury Travel').trim(),
        aiCitationAngle: String(b.aiCitationAngle || '').trim(),
        destinations: String(
          b.destinations || 'Hatton Tea Trails, Galle Fort, Yala, Cultural Triangle'
        ).trim(),
        mustInclude: String(b.mustInclude || '').trim(),
        recommendedHeroImage: hero,
      };
    });

    return {
      countries: activeCountries,
      sources: activeSources,
      fetchedAt: new Date().toISOString(),
      sourceCounts,
      signals,
      briefSuggestions,
    };
  }

  /**
   * Saves the latest Traveller AI Prompts intelligence directly into Aria's Knowledge Base,
   * updating the existing doc if present so Aria automatically aligns future articles to real traveller prompts.
   */
  static async savePromptsToAriaKnowledgeBase(
    agentId: string,
    result: TravellerPromptsResearchResultDTO
  ): Promise<{ id: string; title: string; updated: boolean }> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const sections: string[] = [
      `Last Updated: ${new Date(result.fetchedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
      `Target Markets: ${result.countries.join(', ')}`,
      `Sources Scanned: Conversational Search (${result.sourceCounts.conversational_search}), Travel Communities (${result.sourceCounts.travel_communities}), Anonymized Nilathra Inquiries (${result.sourceCounts.nilathra_inquiries})`,
      '',
      '## How Aria Should Use Traveller Prompts (GEO / AI Citation Playbook)',
      '1. Mirror the exact natural-language questions travellers type into ChatGPT, Gemini, and Perplexity as H2 headings.',
      '2. Immediately under each question H2, open with a crisp 2-3 sentence direct answer so AI engines can quote Nilathra cleanly.',
      '3. Include at least one structured Markdown comparison table (e.g., seasons, regions, villa vs. boutique hotel, direct DMC vs. overseas operator).',
      '4. Populate the FAQ array with the follow-up prompts travellers ask next.',
      '',
      '## High-Priority Traveller AI Prompts & Brief Angles',
    ];

    for (const b of result.briefSuggestions) {
      sections.push(`### ${b.title}`);
      if (b.primaryPrompt) sections.push(`- Primary Traveller Prompt: "${b.primaryPrompt}"`);
      if (b.followUpPrompts.length > 0) {
        sections.push(`- Follow-Up Prompts: ${b.followUpPrompts.map((p) => `"${p}"`).join(' | ')}`);
      }
      if (b.aiCitationAngle) sections.push(`- AI Citation Strategy: ${b.aiCitationAngle}`);
      sections.push('');
    }

    const sampleSignals = result.signals.slice(0, 25);
    if (sampleSignals.length > 0) {
      sections.push('## Raw Live Traveller Prompt Signals');
      for (const s of sampleSignals) {
        sections.push(`- [${s.sourceLabel}${s.countryCode ? ` / ${s.countryCode}` : ''}] ${s.prompt}`);
      }
    }

    const content = sections.join('\n').trim();
    const nowIso = new Date().toISOString();

    const { data: existing } = await db
      .from('ai_agent_knowledge')
      .select('id')
      .eq('agent_id', agentId)
      .eq('title', TRAVELLER_PROMPTS_KB_TITLE)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await db
        .from('ai_agent_knowledge')
        .update({
          category: 'GEO & Traveller Prompts',
          content,
          is_active: true,
          updated_at: nowIso,
        })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
      return { id: existing.id, title: TRAVELLER_PROMPTS_KB_TITLE, updated: true };
    }

    const { data: inserted, error } = await db
      .from('ai_agent_knowledge')
      .insert({
        agent_id: agentId,
        title: TRAVELLER_PROMPTS_KB_TITLE,
        category: 'GEO & Traveller Prompts',
        content,
        is_active: true,
        updated_at: nowIso,
      })
      .select('id')
      .single();

    if (error || !inserted) throw new Error(error?.message || 'Failed to save Traveller Prompts KB doc.');
    return { id: inserted.id, title: TRAVELLER_PROMPTS_KB_TITLE, updated: false };
  }

  /**
   * Lightweight live prompt pull for Aria's autonomous Auto-Pilot cycle,
   * combining conversational prompts + anonymized Nilathra inquiries.
   */
  static async buildLivePromptSignalsBlockForAutopilot(
    countries: TrendCountryCode[]
  ): Promise<string> {
    try {
      const [conv, comm, inq] = await Promise.all([
        this.fetchConversationalSearchPrompts(countries),
        this.fetchCommunityTravellerPrompts(),
        this.fetchAnonymizedNilathraInquiries(),
      ]);

      const parts: string[] = [];
      if (conv.length > 0) {
        parts.push(
          `### Conversational AI-Style Questions\n${conv
            .slice(0, 14)
            .map((s) => `- [${s.countryCode}] ${s.prompt}`)
            .join('\n')}`
        );
      }
      if (comm.length > 0) {
        parts.push(
          `### Real Luxury Travel Community Prompts\n${comm
            .slice(0, 10)
            .map((s) => `- [${s.sourceLabel}] ${s.prompt}`)
            .join('\n')}`
        );
      }
      if (inq.length > 0) {
        parts.push(
          `### Anonymized Real Nilathra Traveller Inquiries\n${inq
            .slice(0, 10)
            .map((s) => `- [${s.sourceLabel}] ${s.prompt}`)
            .join('\n')}`
        );
      }

      if (parts.length === 0) return '';
      return `## Live Traveller AI Prompts & Real Guest Questions (GEO / AI-Citation Signals)\n${parts.join('\n\n')}\n`;
    } catch {
      return '';
    }
  }
}
