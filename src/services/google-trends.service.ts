import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { UserService } from '@/services/user.service';
import { BlogService } from '@/services/blog.service';
import {
  GoogleTrendsResearchResultDTO,
  LiveGoogleTrendSignalDTO,
  TrendBlogBriefSuggestionDTO,
  TrendCountryCode,
  TrendCountryOptionDTO,
} from '@/dtos/google-trends.dto';

interface CountrySeedConfig extends TrendCountryOptionDTO {
  hl: string;
  buyerProfile: string;
  seeds: string[];
}

export const LUXURY_TREND_COUNTRIES: CountrySeedConfig[] = [
  {
    code: 'DE',
    name: 'Germany',
    regionGroup: 'Europe',
    flag: '🇩🇪',
    hl: 'de',
    buyerProfile:
      'German luxury travelers value precision, vetted local DMC vs big tour operators, private chauffeur-guide qualifications, Relais & Châteaux / Ayurveda retreats, transparent bespoke pricing, and monsoon timing.',
    seeds: [
      'Sri Lanka Luxusreise',
      'Sri Lanka Privatreise',
      'Sri Lanka Reiseanbieter',
      'Sri Lanka Rundreise privat',
      'Sri Lanka Luxushotel',
      'Sri Lanka luxury travel agency',
    ],
  },
  {
    code: 'FR',
    name: 'France',
    regionGroup: 'Europe',
    flag: '🇫🇷',
    hl: 'fr',
    buyerProfile:
      'French luxury travelers value "voyage sur mesure" authenticity, direct "agence locale" expertise without middleman markups, boutique architectural estates, gastronomy, slow-travel pacing, and honeymoon privacy.',
    seeds: [
      'Sri Lanka voyage sur mesure',
      'Sri Lanka agence locale',
      'Sri Lanka voyage de luxe',
      'Sri Lanka circuit privé',
      'Sri Lanka voyage de noces',
      'Sri Lanka luxury tour',
    ],
  },
  {
    code: 'AE',
    name: 'UAE / Dubai',
    regionGroup: 'Middle East',
    flag: '🇦🇪',
    hl: 'en',
    buyerProfile:
      'UAE & Dubai UHNW families value 4.5-hour direct flights, complete family privacy (private villa buyouts), halal-friendly private chef dining, VIP airport fast-track, helicopter hops, and 24/7 WhatsApp concierge.',
    seeds: [
      'Sri Lanka luxury tour',
      'Sri Lanka luxury travel agency',
      'Sri Lanka private tour from Dubai',
      'Sri Lanka family trip from Dubai',
      'Sri Lanka honeymoon from UAE',
      'Sri Lanka private villa luxury',
    ],
  },
  {
    code: 'SA',
    name: 'Saudi Arabia',
    regionGroup: 'Middle East',
    flag: '🇸🇦',
    hl: 'en',
    buyerProfile:
      'Saudi luxury travelers seek ultra-private multi-generational estates, halal gourmet dining, cool misty highlands (Nuwara Eliya/Hatton), female-friendly privacy, and seamless VIP chauffeur & aviation logistics.',
    seeds: [
      'Sri Lanka luxury tour from Riyadh',
      'Sri Lanka private family villa',
      'Sri Lanka luxury travel agency',
      'Sri Lanka halal luxury resort',
      'best Sri Lanka private tour',
    ],
  },
  {
    code: 'QA',
    name: 'Qatar',
    regionGroup: 'Middle East',
    flag: '🇶🇦',
    hl: 'en',
    buyerProfile:
      'Qatari luxury families and couples value quick direct Qatar Airways flights from Doha, 5-star private sanctuaries, tea estate bungalows, wildlife safaris, and discreet white-glove concierge planning.',
    seeds: [
      'Sri Lanka luxury holiday from Doha',
      'Sri Lanka private luxury tour',
      'Sri Lanka luxury travel agency',
      'best luxury resorts Sri Lanka',
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    regionGroup: 'Europe',
    flag: '🇬🇧',
    hl: 'en',
    buyerProfile:
      'UK luxury travelers look for winter sun (Nov–Apr), colonial tea bungalows, wildlife safaris (Yala/Wilpattu), Sri Lanka + Maldives twin-centre honeymoons, and trusted ATOL-level local private specialists.',
    seeds: [
      'Sri Lanka luxury holiday',
      'Sri Lanka tailor made luxury tours',
      'best Sri Lanka luxury travel specialist',
      'Sri Lanka and Maldives luxury honeymoon',
    ],
  },
  {
    code: 'CH',
    name: 'Switzerland',
    regionGroup: 'Europe',
    flag: '🇨🇭',
    hl: 'de',
    buyerProfile:
      'Swiss UHNW travelers prioritize discreet high-touch service, architectural boutique hotels, wellness/Ayurveda excellence, private helicopter transfers, and uncrowded cultural immersion.',
    seeds: [
      'Sri Lanka Luxusreise Schweiz',
      'Sri Lanka Privatreise individuell',
      'Sri Lanka Boutique Hotels Luxus',
      'Sri Lanka luxury travel agency',
    ],
  },
  {
    code: 'US',
    name: 'United States',
    regionGroup: 'Americas',
    flag: '🇺🇸',
    hl: 'en',
    buyerProfile:
      'US luxury travelers seek once-in-a-lifetime 10–14 day private journeys combining ancient heritage, leopard safaris, tea country, and Maldives extensions with top-tier vetted local DMCs.',
    seeds: [
      'Sri Lanka luxury travel agency',
      'best private tour operator Sri Lanka',
      'Sri Lanka luxury itinerary 10 days',
      'Sri Lanka and Maldives luxury trip',
    ],
  },
  {
    code: 'IN',
    name: 'India',
    regionGroup: 'Asia-Pacific',
    flag: '🇮🇳',
    hl: 'en',
    buyerProfile:
      'Indian UHNW families & couples value short direct flights from Mumbai/Delhi/Bangalore, milestone celebrations, private villa buyouts, bespoke vegetarian/Indian-friendly gourmet dining, and luxury shopping/beach combos.',
    seeds: [
      'Sri Lanka luxury tour packages from India',
      'Sri Lanka luxury villa family holiday',
      'best luxury travel agency Sri Lanka',
      'Sri Lanka private luxury trip cost',
    ],
  },
  {
    code: 'SG',
    name: 'Singapore',
    regionGroup: 'Asia-Pacific',
    flag: '🇸🇬',
    hl: 'en',
    buyerProfile:
      'Singaporean & expat luxury travelers look for 4-hour direct escapes, long-weekend tea estate & Galle villa stays, culinary storytelling, and effortless private chauffeur-guided itineraries.',
    seeds: [
      'Sri Lanka luxury travel from Singapore',
      'Sri Lanka private tour agency',
      'best boutique luxury hotels Sri Lanka',
    ],
  },
  {
    code: 'AU',
    name: 'Australia',
    regionGroup: 'Asia-Pacific',
    flag: '🇦🇺',
    hl: 'en',
    buyerProfile:
      'Australian luxury travelers love multi-week immersive private tours blending coastal villas, cricket/heritage culture, wildlife safaris, and high-end local culinary experiences.',
    seeds: [
      'Sri Lanka luxury tours from Australia',
      'Sri Lanka private chauffeur luxury tour',
      'best Sri Lanka luxury travel agency',
    ],
  },
  {
    code: 'NL',
    name: 'Netherlands',
    regionGroup: 'Europe',
    flag: '🇳🇱',
    hl: 'nl',
    buyerProfile:
      'Dutch luxury travelers appreciate Dutch-era heritage in Galle Fort, sustainable boutique estates, private family roundtrips, and authentic local specialists.',
    seeds: [
      'Sri Lanka luxe rondreis op maat',
      'Sri Lanka privé rondreis luxe',
      'Sri Lanka luxury travel agency',
    ],
  },
  {
    code: 'IT',
    name: 'Italy',
    regionGroup: 'Europe',
    flag: '🇮🇹',
    hl: 'it',
    buyerProfile:
      'Italian luxury honeymooners and travelers seek design-forward boutique hotels, Sri Lanka + Maldives combinations, refined gastronomy, and tailored local concierge care.',
    seeds: [
      'Sri Lanka viaggio di lusso su misura',
      'Sri Lanka tour privato agenzia locale',
      'Sri Lanka e Maldive viaggio di nozze',
    ],
  },
];

export const DEFAULT_TREND_COUNTRIES: TrendCountryCode[] = ['DE', 'FR', 'AE', 'SA', 'QA'];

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

export class GoogleTrendsService {
  private static async assertAdminAccess(): Promise<void> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized: Please sign in.');
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: Google Trends research is restricted to Admin users.');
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
   * Pulls live Google search demand queries for any user-selected list of source countries.
   */
  static async fetchLiveSearchSignals(
    countries: TrendCountryCode[] = DEFAULT_TREND_COUNTRIES
  ): Promise<LiveGoogleTrendSignalDTO[]> {
    const validCodes = countries.length > 0 ? countries : DEFAULT_TREND_COUNTRIES;
    const selectedConfigs = LUXURY_TREND_COUNTRIES.filter((c) => validCodes.includes(c.code));

    const tasks: Array<Promise<LiveGoogleTrendSignalDTO[]>> = [];

    for (const cfg of selectedConfigs) {
      for (const seed of cfg.seeds) {
        tasks.push(
          this.fetchGoogleSuggest(seed, cfg.code, cfg.hl).then((queries) =>
            queries.map((q) => ({
              countryCode: cfg.code,
              countryName: cfg.name,
              geo: cfg.code,
              query: q,
            }))
          )
        );
      }
    }

    const nested = await Promise.all(tasks);
    const seen = new Set<string>();
    const deduped: LiveGoogleTrendSignalDTO[] = [];

    for (const list of nested) {
      for (const item of list) {
        const key = `${item.countryCode}::${item.query.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        deduped.push(item);
      }
    }

    return deduped;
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
   * Researches live Google Trends / Search Demand for the user's chosen source countries
   * and converts them into 5 high-intent blog briefs for Aria.
   */
  static async researchLuxuryAgencyTrends(
    countries: TrendCountryCode[] = DEFAULT_TREND_COUNTRIES,
    options?: { skipAuthCheck?: boolean }
  ): Promise<GoogleTrendsResearchResultDTO> {
    if (!options?.skipAuthCheck) {
      await this.assertAdminAccess();
    }

    const activeCodes = countries.length > 0 ? countries : DEFAULT_TREND_COUNTRIES;
    const selectedConfigs = LUXURY_TREND_COUNTRIES.filter((c) => activeCodes.includes(c.code));

    const [signals, existingPosts] = await Promise.all([
      this.fetchLiveSearchSignals(activeCodes),
      BlogService.getAllPublishedPosts().catch(() => []),
    ]);

    const existingTitles = existingPosts
      .slice(0, 40)
      .map((p) => `- ${p.title} (/blog/${p.slug})`)
      .join('\n');

    const countryProfilesBlock = selectedConfigs
      .map((c) => `- ${c.name} (${c.code}): ${c.buyerProfile}`)
      .join('\n');

    const groupedSignals = selectedConfigs
      .map((c) => {
        const list = signals.filter((s) => s.countryCode === c.code).map((s) => s.query);
        if (list.length === 0) return '';
        return `### ${c.name} (${c.code})\n${list.slice(0, 25).map((q) => `- ${q}`).join('\n')}`;
      })
      .filter(Boolean)
      .join('\n\n');

    const allowedCodesStr = selectedConfigs.map((c) => `"${c.code}"`).join(' | ');

    const systemPrompt = `You are the Luxury SEO & Editorial Strategist for Nilathra Collection (https://www.nilathra.com) — Sri Lanka's premier bespoke private DMC & concierge house.
Your job is to analyze LIVE Google search queries from the user's selected source countries and identify high-intent blog article topics that capture luxury travelers RIGHT WHEN they are evaluating and selecting a luxury travel agency / private DMC in Sri Lanka.

SELECTED SOURCE COUNTRY BUYER PROFILES:
${countryProfilesBlock}

Return a single valid JSON object:
{
  "briefSuggestions": [
    {
      "title": "Compelling, search-optimized English editorial title weaving in the buyer's exact decision question",
      "countryCode": ${allowedCodesStr},
      "countryName": "Exact country name",
      "targetAudience": "Specific target reader description for Aria",
      "category": "Ultra VIP" | "Luxury Travel" | "Wildlife" | "Gastronomy" | "Destinations" | "Culture" | "Wellness",
      "searchQueries": ["3-5 exact live Google search queries from the data above that this article targets"],
      "buyerIntent": "1-2 sentences explaining what these tourists are trying to verify before choosing a Sri Lanka luxury travel agency",
      "destinations": "Key Sri Lanka regions/estates to feature (e.g. Hatton, Galle, Yala, Sigiriya)",
      "mustInclude": "Specific proof points, comparison angles, and Nilathra differentiators Aria should include (plus natural native-language search terms where helpful)",
      "recommendedHeroImage": "One of the allowed /images/hero/... paths"
    }
  ]
}`;

    const userPrompt = `Selected Source Countries: ${selectedConfigs.map((c) => `${c.name} (${c.code})`).join(', ')}
Current Date: ${new Date().toISOString().split('T')[0]}

=== LIVE GOOGLE SEARCH DEMAND SIGNALS ===
${groupedSignals || 'Use high-intent luxury Sri Lanka travel agency selection queries for the selected countries.'}

=== ALLOWED HERO IMAGES ===
${HERO_IMAGE_POOL.join('\n')}

=== ALREADY PUBLISHED ON NILATHRA BLOG (DO NOT DUPLICATE THESE TOPICS) ===
${existingTitles || 'None yet.'}

Generate 5 distinct, high-converting blog briefs for Aria distributed across the selected source countries.`;

    const raw = await this.callLlmJson(systemPrompt, userPrompt);
    const parsed = extractJsonObject(raw);
    const list = Array.isArray(parsed.briefSuggestions) ? parsed.briefSuggestions : [];
    const cfgByCode = new Map(selectedConfigs.map((c) => [c.code, c]));

    const briefSuggestions: TrendBlogBriefSuggestionDTO[] = list.map((b: any, idx: number) => {
      const fallbackCfg = selectedConfigs[idx % selectedConfigs.length] || LUXURY_TREND_COUNTRIES[0];
      const matchedCfg = cfgByCode.get(b.countryCode as TrendCountryCode) || fallbackCfg;
      const hero = HERO_IMAGE_POOL.includes(b.recommendedHeroImage)
        ? b.recommendedHeroImage
        : HERO_IMAGE_POOL[idx % HERO_IMAGE_POOL.length];

      return {
        title: String(b.title || `Choosing a Bespoke Luxury Travel Agency in Sri Lanka (${matchedCfg.name})`).trim(),
        countryCode: matchedCfg.code,
        countryName: matchedCfg.name,
        targetAudience: String(b.targetAudience || `Luxury travelers from ${matchedCfg.name}`).trim(),
        category: String(b.category || 'Luxury Travel').trim(),
        searchQueries: Array.isArray(b.searchQueries)
          ? b.searchQueries.map(String).filter(Boolean).slice(0, 6)
          : [],
        buyerIntent: String(b.buyerIntent || '').trim(),
        destinations: String(b.destinations || 'Hatton Tea Trails, Galle, Yala, Cultural Triangle').trim(),
        mustInclude: String(b.mustInclude || '').trim(),
        recommendedHeroImage: hero,
      };
    });

    return {
      countries: activeCodes,
      fetchedAt: new Date().toISOString(),
      signals,
      briefSuggestions,
    };
  }

  /**
   * Reads the user's selected source countries from Aria's saved Google Trends Knowledge Base doc,
   * falling back to DEFAULT_TREND_COUNTRIES (DE, FR, AE, SA, QA) if none saved yet.
   */
  static async getSavedTargetCountriesForAgent(agentId: string): Promise<TrendCountryCode[]> {
    try {
      const db = createAdminClient();
      const { data } = await db
        .from('ai_agent_knowledge')
        .select('content')
        .eq('agent_id', agentId)
        .eq('title', 'Live Google Trends & Luxury Agency Search Demand (Target Source Markets)')
        .eq('is_active', true)
        .maybeSingle();

      const content = String(data?.content || '');
      const lineMatch = content.match(/Active Target Source Countries:\s*(.+)/i);
      if (!lineMatch) return DEFAULT_TREND_COUNTRIES;

      const validSet = new Set(LUXURY_TREND_COUNTRIES.map((c) => c.code));
      const found = Array.from(lineMatch[1].matchAll(/\(([A-Z]{2})\)/g))
        .map((m) => m[1] as TrendCountryCode)
        .filter((code) => validSet.has(code));

      return found.length > 0 ? Array.from(new Set(found)) : DEFAULT_TREND_COUNTRIES;
    } catch {
      return DEFAULT_TREND_COUNTRIES;
    }
  }

  /**
   * Saves the latest Google Trends research (selected source countries, live search queries,
   * and luxury agency buyer insights) directly into Aria's Knowledge Base (ai_agent_knowledge),
   * updating the existing live trends doc if present so Aria automatically uses it on all future drafts.
   */
  static async saveTrendsToAriaKnowledgeBase(
    agentId: string,
    result: GoogleTrendsResearchResultDTO
  ): Promise<{ id: string; title: string; updated: boolean }> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const selectedConfigs = LUXURY_TREND_COUNTRIES.filter((c) => result.countries.includes(c.code));
    const countryLabels = selectedConfigs.map((c) => `${c.name} (${c.code})`).join(', ');
    const docTitle = 'Live Google Trends & Luxury Agency Search Demand (Target Source Markets)';

    const sections: string[] = [
      `Last Updated: ${new Date(result.fetchedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`,
      `Active Target Source Countries: ${countryLabels}`,
      '',
      '## How Aria Should Use This Intelligence',
      'When drafting any blog article, naturally weave in the high-intent search queries and agency-selection criteria below so travelers from these source countries discover Nilathra Collection when comparing Sri Lanka luxury DMCs.',
      '',
      '## Live Google Search Queries by Source Country',
    ];

    for (const cfg of selectedConfigs) {
      const qs = result.signals.filter((s) => s.countryCode === cfg.code).map((s) => s.query);
      sections.push(`### ${cfg.name} (${cfg.code})`);
      sections.push(`Buyer Profile: ${cfg.buyerProfile}`);
      if (qs.length > 0) {
        sections.push(`Top Live Searches: ${qs.slice(0, 18).join(' | ')}`);
      }
      sections.push('');
    }

    if (result.briefSuggestions.length > 0) {
      sections.push('## High-Intent Agency Selection Angles');
      for (const b of result.briefSuggestions) {
        sections.push(`- [${b.countryName}] ${b.title} — Intent: ${b.buyerIntent}`);
      }
    }

    const content = sections.join('\n').trim();
    const nowIso = new Date().toISOString();

    const { data: existing } = await db
      .from('ai_agent_knowledge')
      .select('id')
      .eq('agent_id', agentId)
      .eq('title', docTitle)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await db
        .from('ai_agent_knowledge')
        .update({
          category: 'SEO & Market Trends',
          content,
          is_active: true,
          updated_at: nowIso,
        })
        .eq('id', existing.id);
      if (error) throw new Error(error.message);
      return { id: existing.id, title: docTitle, updated: true };
    }

    const { data: inserted, error } = await db
      .from('ai_agent_knowledge')
      .insert({
        agent_id: agentId,
        title: docTitle,
        category: 'SEO & Market Trends',
        content,
        is_active: true,
      })
      .select('id')
      .single();

    if (error) throw new Error(error.message);
    return { id: inserted.id, title: docTitle, updated: false };
  }
}
