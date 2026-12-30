import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { UserService } from '@/services/user.service';
import { BlogService } from '@/services/blog.service';
import { LinkedInPublisherService } from '@/services/linkedin-publisher.service';
import { BlogSyndicationService, BlogSyndicationResult } from '@/services/blog-syndication.service';
import { GoogleTrendsService, DEFAULT_TREND_COUNTRIES } from '@/services/google-trends.service';
import { TravellerPromptsService } from '@/services/traveller-prompts.service';
import { BlogMediaDiscoveryService } from '@/services/blog-media-discovery.service';
import { MediaCuratorService } from '@/services/media-curator.service';
import { FacebookPageService } from '@/services/facebook-page.service';
import {
  AI_MODEL_OPTIONS,
  AiAgentAuthorityLevel,
  AiModelProvider,
} from '@/types/ai-workforce.type';
import {
  AiAgentDTO,
  AiAgentKnowledgeDTO,
  AiAgentRunDTO,
  AiAgentRunMessageDTO,
  AriaMarketFocus,
  AriaSourceMode,
  BlogDraftOutputDTO,
  BlogWriterBriefDTO,
  LinkedInBriefDTO,
  LinkedInPostDraftDTO,
  SaveAiAgentDTO,
  SaveAiAgentKnowledgeDTO,
} from '@/dtos/ai-workforce.dto';

const HUMAN_EDITORIAL_STYLE_RULES = `## Human-Written Editorial Craft (MANDATORY — ZERO AI CLICHÉS)
Write like a seasoned luxury travel journalist (Financial Times How To Spend It / Condé Nast Traveler / Monocle) who has driven these exact Sri Lankan roads at 5:30 AM and knows the hoteliers, naturalists, and monsoon shifts firsthand.
1. STRICTLY BANNED AI CLICHÉS: NEVER use "nestled", "tapestry", "delve", "unveil", "embark on a journey", "hidden gem", "testament to", "symphony of", "beckons", "in conclusion", "it is worth noting", "whether you are a...", "unforgettable memories", "a true paradise", or "offers something for everyone".
2. START WITH A SCENE OR SHARP INSIGHT: Open with a concrete sensory moment, a specific timing tip, or a candid insider truth (e.g., "At 5:40 AM on the back road into Yala Block 5, the mist still clings to the palu trees...") — never with "Sri Lanka is an island of...".
3. CONCRETE USEFULNESS: Include exact practical value travelers actually bookmark — realistic drive times, monsoon micro-climates (West/South Dec–Apr vs East May–Sep), realistic indicative cost ranges, best time of day, honest caveats ("skip this in October because..."), and specific local recommendations.
4. NATURAL HUMAN RHYTHM: Vary sentence length. Mix crisp 6-word observations with flowing descriptive lines. Use occasional editorial asides and rhetorical questions. Avoid rigid robotic paragraph templates.
5. MULTI-MEDIA RICHNESS: Embed 2-3 distinct inline photos from the Available Inline Article Images list using \`![Specific editorial caption](EXACT_URL)\` spaced naturally between sections, AND embed the provided YouTube video on its own line when available.
6. PINTEREST QUOTES: Generate 4 DISTINCT, short, evocative, quotable lines in \`pinterestQuotes\` (one for the hero image + one for each inline photo). Every quote MUST be meaningfully different — e.g. one poetic scene, one insider travel tip, one seasonal/timing insight, one luxury lifestyle quote — so each Pinterest Pin feels fresh and save-worthy.`;

const MARKET_GUIDANCE: Record<'EN' | 'DE' | 'FR', { label: string; countries: Array<'DE' | 'FR' | 'GB' | 'US'>; note: string }> = {
  EN: {
    label: 'English-Speaking Luxury Travelers (UK, US, Australia, International)',
    countries: ['GB', 'US', 'DE', 'FR'],
    note: 'Tailor practical details (flight connections from London/Dubai/Singapore, winter sun & Easter/summer holiday timing, multi-generational family & honeymoon expectations) for English-speaking international luxury travelers.',
  },
  DE: {
    label: 'German-Speaking Luxury Travelers (Germany, Switzerland, Austria — DACH)',
    countries: ['DE', 'FR', 'GB', 'US'],
    note: 'Write in crisp, refined English tailored specifically to what German, Swiss, and Austrian (DACH) luxury travelers search for: direct Frankfurt/Zurich connections, Ayurveda & wellness authenticity, quiet nature sanctuaries, transparent logistics, and avoiding mass-tourism crowds.',
  },
  FR: {
    label: 'French-Speaking Luxury Travelers (France, Belgium, Switzerland)',
    countries: ['FR', 'DE', 'GB', 'US'],
    note: 'Write in evocative, refined English tailored specifically to what French and Belgian luxury travelers value: architectural heritage (Geoffrey Bawa, Galle Fort), refined gastronomy, intimate boutique estates, romantic slow travel, and Paris/Geneva flight routing.',
  },
};

function parsePinterestQuotes(raw: any): Array<{ title?: string; quote: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item: any) => {
      if (typeof item === 'string') return { quote: item.trim() };
      return {
        title: item?.title ? String(item.title).trim() : undefined,
        quote: String(item?.quote || '').trim(),
      };
    })
    .filter((q) => q.quote.length > 0)
    .slice(0, 5);
}

function buildSyndicationMeta(
  synRes: BlogSyndicationResult,
  extra?: Record<string, any>
): Record<string, any> {
  const pinUrls = Array.isArray(synRes.pinterestPinUrls)
    ? synRes.pinterestPinUrls.filter(Boolean)
    : synRes.pinterestPinUrl
      ? [synRes.pinterestPinUrl]
      : [];

  return {
    syndicated_at: synRes.sent ? new Date().toISOString() : null,
    syndication_error: null,
    blogger_published: Boolean(synRes.bloggerPublished),
    blogger_post_url: synRes.bloggerPostUrl || null,
    blogger_blog_name: synRes.bloggerBlogName || null,
    blogger_error: synRes.bloggerError || null,
    wordpress_published: Boolean(synRes.wordpressPublished),
    wordpress_post_url: synRes.wordpressPostUrl || null,
    wordpress_blog_name: synRes.wordpressBlogName || null,
    wordpress_error: synRes.wordpressError || null,
    tumblr_published: Boolean(synRes.tumblrPublished),
    tumblr_post_url: synRes.tumblrPostUrl || null,
    tumblr_blog_name: synRes.tumblrBlogName || null,
    tumblr_error: synRes.tumblrError || null,
    pinterest_published: Boolean(synRes.pinterestPublished),
    pinterest_pin_url: synRes.pinterestPinUrl || pinUrls[0] || null,
    pinterest_pin_urls: pinUrls,
    pinterest_pins_count: synRes.pinterestPinsCount || pinUrls.length,
    pinterest_board_name: synRes.pinterestBoardName || null,
    pinterest_skipped_reason: synRes.pinterestSkippedReason || null,
    pinterest_error: synRes.pinterestError || null,
    indexnow_submitted: Boolean(synRes.indexNowSubmitted),
    ...(extra || {}),
  };
}

function estimateCostUsd(modelName: string, promptTokens: number, completionTokens: number): number {
  const spec = AI_MODEL_OPTIONS.find((m) => m.model === modelName) || AI_MODEL_OPTIONS[0];
  const inputCost = (promptTokens / 1_000_000) * spec.inputPer1M;
  const outputCost = (completionTokens / 1_000_000) * spec.outputPer1M;
  return Number((inputCost + outputCost).toFixed(6));
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

function sanitizeUnicode(input: string): string {
  const str = String(input || '').replace(/\u0000/g, '');
  if (typeof (str as any).toWellFormed === 'function') {
    return (str as any).toWellFormed();
  }
  // Fallback: replace lone high/low UTF-16 surrogates so PostgreSQL JSONB never rejects them
  return str.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g,
    (m) => (m.length === 2 ? m[0] : '')
  );
}

function safeSlice(input: string, maxChars: number): string {
  return Array.from(sanitizeUnicode(input)).slice(0, maxChars).join('');
}

function sanitizeJsonValue<T>(value: T): T {
  if (typeof value === 'string') return sanitizeUnicode(value) as unknown as T;
  if (Array.isArray(value)) return value.map((item) => sanitizeJsonValue(item)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v !== undefined) out[k] = sanitizeJsonValue(v);
    }
    return out as T;
  }
  return value;
}

function extractJsonObject(raw: string): any {
  const trimmed = raw.trim();
  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Agent response did not contain valid JSON. Please try again.');
  }
}

export class AiWorkforceService {
  static async assertAdminAccess(): Promise<{ userId: string; displayName: string }> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized: Please sign in.');
    }
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: AI Workforce is restricted to Admin users.');
    }
    const profile = await UserService.getCurrentUserProfile().catch(() => null);
    const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
    return { userId: user.id, displayName: fullName || user.email || 'Admin' };
  }

  private static async callLlm(params: {
    provider: AiModelProvider;
    modelName: string;
    systemPrompt: string;
    userPrompt: string;
    expectJson?: boolean;
  }): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
    const { provider, modelName, systemPrompt, userPrompt, expectJson } = params;

    if (provider === 'openai') {
      const apiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error('OpenAI API key is not configured (set OPENAI_API_KEY in environment).');
      }
      const openai = new OpenAI({ apiKey });
      const completion = await openai.chat.completions.create({
        model: modelName || 'gpt-4o',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
      });
      const text = completion.choices[0]?.message?.content || '';
      return {
        text,
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
      };
    }

    // Default: Gemini (with automatic retry + fallback on transient 503/429 high-demand spikes)
    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('Gemini API key is not configured (set GEMINI_API_KEY in environment).');
    }
    const genAI = new GoogleGenerativeAI(apiKey);
    const primaryModel = modelName || 'gemini-2.5-flash';
    const candidateModels = Array.from(
      new Set([primaryModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite'])
    );

    const isRetryableOrUnavailable = (err: any) => {
      const msg = String(err?.message || err || '').toLowerCase();
      return (
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('service unavailable') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('resource_exhausted') ||
        msg.includes('no longer available') ||
        msg.includes('not found')
      );
    };

    let lastError: any = null;
    for (const candidate of candidateModels) {
      const maxAttempts = candidate === primaryModel ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const model = genAI.getGenerativeModel({
            model: candidate,
            systemInstruction: systemPrompt,
            ...(expectJson
              ? { generationConfig: { responseMimeType: 'application/json' } }
              : {}),
          });

          const result = await model.generateContent(userPrompt);
          const response = result.response;
          const text = response.text();
          const usage = response.usageMetadata;
          return {
            text,
            promptTokens: usage?.promptTokenCount || 0,
            completionTokens: usage?.candidatesTokenCount || 0,
          };
        } catch (err: any) {
          lastError = err;
          if (!isRetryableOrUnavailable(err)) {
            throw err;
          }
          console.warn(
            `Gemini model "${candidate}" attempt ${attempt}/${maxAttempts} failed (${err?.message || err})`
          );
          const is404 = String(err?.message || '').includes('404');
          if (is404) break; // Immediately try next fallback model
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      }
    }

    // Final fallback: if OpenAI is configured and Gemini is unavailable/overloaded, use gpt-4o-mini
    const openAiKey = process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY;
    if (openAiKey && isRetryableOrUnavailable(lastError)) {
      console.warn('All Gemini candidate models failed (503/429/404) — falling back to OpenAI gpt-4o-mini.');
      const openai = new OpenAI({ apiKey: openAiKey });
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
      });
      return {
        text: completion.choices[0]?.message?.content || '',
        promptTokens: completion.usage?.prompt_tokens || 0,
        completionTokens: completion.usage?.completion_tokens || 0,
      };
    }

    throw lastError || new Error('LLM generation failed.');
  }

  // ==================== AGENT REGISTRY ====================

  static async listAgents(options?: { spocAgentOnly?: boolean }): Promise<AiAgentDTO[]> {
    if (!options?.spocAgentOnly) {
      await this.assertAdminAccess();
    }
    const db = createAdminClient();

    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const [agentsRes, kbRes, runsRes, spocDraftsRes] = await Promise.all([
      db.from('ai_agents').select('*').order('created_at', { ascending: true }),
      db.from('ai_agent_knowledge').select('id, agent_id, is_active'),
      db
        .from('ai_agent_runs')
        .select('id, agent_id, estimated_cost_usd, created_at')
        .gte('created_at', startOfMonth.toISOString()),
      db
        .from('ai_spoc_email_drafts')
        .select('id, agent_id, estimated_cost_usd, created_at')
        .gte('created_at', startOfMonth.toISOString()),
    ]);

    if (agentsRes.error) {
      if (agentsRes.error.code === '42P01') {
        throw new Error(
          'AI Workforce tables do not exist yet. Please run data/migrations/create_ai_workforce_and_blog_posts.sql in Supabase SQL Editor.'
        );
      }
      throw new Error(agentsRes.error.message);
    }

    const kbRows = kbRes.data || [];
    const runRows = runsRes.data || [];
    const spocDraftRows = spocDraftsRes.error ? [] : (spocDraftsRes.data || []);
    const globalKbCount = kbRows.filter((k: any) => k.agent_id === null && k.is_active).length;

    return (agentsRes.data || []).map((a: any): AiAgentDTO => {
      const agentKbCount = kbRows.filter((k: any) => k.agent_id === a.id && k.is_active).length;
      const agentRuns = runRows.filter((r: any) => r.agent_id === a.id);
      const agentSpocDrafts = spocDraftRows.filter((d: any) => d.agent_id === a.id);
      const monthlySpend =
        agentRuns.reduce((sum: number, r: any) => sum + Number(r.estimated_cost_usd || 0), 0) +
        agentSpocDrafts.reduce((sum: number, d: any) => sum + Number(d.estimated_cost_usd || 0), 0);

      return {
        id: a.id,
        slug: a.slug,
        name: a.name,
        job_title: a.job_title,
        department: a.department,
        description: a.description ?? null,
        persona_prompt: a.persona_prompt,
        responsibilities: Array.isArray(a.responsibilities) ? a.responsibilities : [],
        authority_level: a.authority_level as AiAgentAuthorityLevel,
        allowed_tools: Array.isArray(a.allowed_tools) ? a.allowed_tools : [],
        model_provider: a.model_provider as AiModelProvider,
        model_name: a.model_name,
        monthly_budget_usd: Number(a.monthly_budget_usd || 0),
        is_active: a.is_active !== false,
        autopilot_enabled: Boolean(a.autopilot_enabled),
        autopilot_frequency: (a.autopilot_frequency || 'weekly') as 'daily' | 'every_2_days' | 'weekly' | 'biweekly' | 'monthly',
        autopilot_day_of_week: a.autopilot_day_of_week !== undefined && a.autopilot_day_of_week !== null ? Number(a.autopilot_day_of_week) : 1,
        autopilot_notify_email: a.autopilot_notify_email ?? null,
        autopilot_focus_notes: a.autopilot_focus_notes ?? null,
        autopilot_last_run_at: a.autopilot_last_run_at ?? null,
        created_at: a.created_at,
        updated_at: a.updated_at,
        knowledge_count: agentKbCount + globalKbCount,
        monthly_runs_count: agentRuns.length,
        monthly_spend_usd: Number(monthlySpend.toFixed(4)),
      };
    });
  }

  static async saveAgent(dto: SaveAiAgentDTO): Promise<AiAgentDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const slug = slugify(dto.slug || dto.name);
    if (!slug) throw new Error('Agent slug/name is required.');
    if (!dto.name.trim()) throw new Error('Agent name is required.');
    if (!dto.persona_prompt.trim()) throw new Error('System persona prompt is required.');

    const payload = {
      slug,
      name: dto.name.trim(),
      job_title: dto.job_title.trim(),
      department: dto.department.trim() || 'Operations',
      description: dto.description?.trim() || null,
      persona_prompt: dto.persona_prompt.trim(),
      responsibilities: (dto.responsibilities || []).map((r) => r.trim()).filter(Boolean),
      authority_level: dto.authority_level,
      allowed_tools: dto.allowed_tools || [],
      model_provider: dto.model_provider,
      model_name: dto.model_name,
      monthly_budget_usd: Math.max(0, Number(dto.monthly_budget_usd || 0)),
      is_active: dto.is_active,
      ...(dto.autopilot_enabled !== undefined ? { autopilot_enabled: dto.autopilot_enabled } : {}),
      ...(dto.autopilot_frequency ? { autopilot_frequency: dto.autopilot_frequency } : {}),
      ...(dto.autopilot_day_of_week !== undefined ? { autopilot_day_of_week: Number(dto.autopilot_day_of_week) } : {}),
      ...(dto.autopilot_notify_email !== undefined ? { autopilot_notify_email: dto.autopilot_notify_email?.trim() || null } : {}),
      ...(dto.autopilot_focus_notes !== undefined ? { autopilot_focus_notes: dto.autopilot_focus_notes?.trim() || null } : {}),
      updated_at: new Date().toISOString(),
    };

    if (dto.id) {
      const { data, error } = await db
        .from('ai_agents')
        .update(payload)
        .eq('id', dto.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return { ...data, monthly_budget_usd: Number(data.monthly_budget_usd || 0) };
    }

    const { data, error } = await db
      .from('ai_agents')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { ...data, monthly_budget_usd: Number(data.monthly_budget_usd || 0) };
  }

  static async deleteAgent(agentId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('ai_agents').delete().eq('id', agentId);
    if (error) throw new Error(error.message);
  }

  // ==================== KNOWLEDGE BASE ====================

  static async listKnowledge(agentId: string): Promise<AiAgentKnowledgeDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data, error } = await db
      .from('ai_agent_knowledge')
      .select('*')
      .or(`agent_id.eq.${agentId},agent_id.is.null`)
      .order('agent_id', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) throw new Error(error.message);
    return (data || []) as AiAgentKnowledgeDTO[];
  }

  static async saveKnowledge(dto: SaveAiAgentKnowledgeDTO): Promise<AiAgentKnowledgeDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    if (!dto.title.trim()) throw new Error('Knowledge entry title is required.');
    if (!dto.content.trim()) throw new Error('Knowledge entry content is required.');

    const payload = {
      agent_id: dto.agent_id || null,
      title: dto.title.trim(),
      category: dto.category.trim() || 'Brand & SOP',
      content: dto.content.trim(),
      is_active: dto.is_active,
      updated_at: new Date().toISOString(),
    };

    if (dto.id) {
      const { data, error } = await db
        .from('ai_agent_knowledge')
        .update(payload)
        .eq('id', dto.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as AiAgentKnowledgeDTO;
    }

    const { data, error } = await db
      .from('ai_agent_knowledge')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as AiAgentKnowledgeDTO;
  }

  static async deleteKnowledge(id: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('ai_agent_knowledge').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  // ==================== RUNS & BUDGET GUARD ====================

  static async listRuns(agentId: string): Promise<AiAgentRunDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data, error } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .limit(40);

    if (error) throw new Error(error.message);
    return (data || []).map((r: any) => ({
      ...r,
      estimated_cost_usd: Number(r.estimated_cost_usd || 0),
    })) as AiAgentRunDTO[];
  }

  private static async loadAgentAndVerifyBudget(agentId: string): Promise<{
    agent: AiAgentDTO;
    knowledgeContext: string;
  }> {
    const db = createAdminClient();
    const { data: agentRow, error: agentErr } = await db
      .from('ai_agents')
      .select('*')
      .eq('id', agentId)
      .single();

    if (agentErr || !agentRow) throw new Error('Virtual employee not found.');
    if (!agentRow.is_active) throw new Error(`${agentRow.name} is currently paused. Activate this agent to run tasks.`);

    // Check monthly budget cap
    const startOfMonth = new Date();
    startOfMonth.setUTCDate(1);
    startOfMonth.setUTCHours(0, 0, 0, 0);

    const { data: monthRuns } = await db
      .from('ai_agent_runs')
      .select('estimated_cost_usd')
      .eq('agent_id', agentId)
      .gte('created_at', startOfMonth.toISOString());

    const spent = (monthRuns || []).reduce((s: number, r: any) => s + Number(r.estimated_cost_usd || 0), 0);
    const budget = Number(agentRow.monthly_budget_usd || 0);
    if (budget > 0 && spent >= budget) {
      throw new Error(
        `Monthly budget cap ($${budget.toFixed(2)}) reached for ${agentRow.name} (spent $${spent.toFixed(2)}). Increase budget in Authority & Settings to continue.`
      );
    }

    // Load active Knowledge Base docs (agent-specific + global)
    const { data: kbRows } = await db
      .from('ai_agent_knowledge')
      .select('title, category, content, agent_id')
      .or(`agent_id.eq.${agentId},agent_id.is.null`)
      .eq('is_active', true);

    const knowledgeContext = (kbRows || [])
      .map((k: any) => `### [${k.category}] ${k.title}\n${k.content}`)
      .join('\n\n');

    return {
      agent: {
        ...agentRow,
        monthly_budget_usd: budget,
      } as AiAgentDTO,
      knowledgeContext,
    };
  }

  // ==================== BLOG WRITER AGENT EXECUTION ====================

  static async runBlogWriterDraft(agentId: string, brief: BlogWriterBriefDTO): Promise<AiAgentRunDTO> {
    const caller = await this.assertAdminAccess();
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    if (!brief.topic.trim()) {
      throw new Error('Please provide a blog topic or working title.');
    }

    const [existingPosts, uploadedLibrary] = await Promise.all([
      BlogService.getAllPublishedPosts(),
      BlogService.listBlogLibraryImages({ activeOnly: true, skipAuthCheck: true }).catch(() => []),
    ]);
    const existingCatalog = existingPosts
      .slice(0, 25)
      .map((p) => `- "${p.title}" (/blog/${p.slug}) [${p.category}]`)
      .join('\n');

    const inlineImagePool = [
      ...uploadedLibrary
        .filter((img) => img.image_url !== brief.heroImage)
        .slice(0, 25)
        .map(
          (img) =>
            `- ${img.image_url} (${img.title}${img.theme_tags ? ` | Tags: ${img.theme_tags}` : ''}${img.used_count === 0 ? ' | UNUSED' : ''})`
        ),
      ...this.CURATED_HERO_IMAGES.filter((h) => h.url !== brief.heroImage).map(
        (h) => `- ${h.url} (${h.theme})`
      ),
    ].join('\n');

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Your Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Organization & Agent Knowledge Base',
      knowledgeContext || '(No knowledge base documents attached yet.)',
      '',
      '## Existing Published Articles on Nilathra Journal (do not duplicate; link naturally where relevant)',
      existingCatalog,
      '',
      '## Available Inline Article Images (embed 2-3 matching photos between ## H2 sections using Markdown `![Descriptive editorial caption](EXACT_URL)` — ONLY use exact URLs from this list, never invent URLs)',
      inlineImagePool || '(None)',
      '',
      '## YouTube Video Support',
      'If the brief or Knowledge Base provides a relevant YouTube video URL (youtube.com/watch?v=... or youtu.be/...), embed it on its own line as `[Descriptive Video Title](YOUTUBE_URL)` so it renders as a responsive video player. Never invent a YouTube URL.',
      '',
      HUMAN_EDITORIAL_STYLE_RULES,
      '',
      '## Output Contract',
      'Return ONLY a valid JSON object matching this exact schema:',
      '{',
      '  "title": "Compelling editorial headline",',
      '  "slug": "url-friendly-kebab-case-slug",',
      '  "excerpt": "160-240 character SEO meta description summarizing the article",',
      '  "category": "Category name (e.g. Ultra VIP, Luxury Travel, Wildlife, Gastronomy, Culture, Destinations)",',
      '  "readingTime": "e.g. 9 min read",',
      '  "keywords": ["12 to 16 high-intent SEO keywords"],',
      '  "faq": [{ "question": "...", "answer": "..." }],',
      '  "content": "Full Markdown article starting with # Title, clear ## H2 sections (phrased to answer real traveller questions with crisp 2-3 sentence direct answer openings so ChatGPT/Gemini/Perplexity can cite Nilathra), at least one clean Markdown comparison table where helpful, bullet highlights, and 3-6 internal links to Nilathra routes like /custom-plan, /plans/ultra-vip, /destinations/yala, /activities/..., etc.",',
      '  "pinterestQuotes": [{ "title": "Short Pin Title (<=80 chars)", "quote": "Unique, evocative 1-2 sentence quote for Pinterest Pin #1" }, { "title": "...", "quote": "Different quote for Pin #2" }, { "title": "...", "quote": "Different quote for Pin #3" }, { "title": "...", "quote": "Different quote for Pin #4" }],',
      '  "editorNotes": "Brief summary of SEO choices, internal links included, and positioning",',
      '  "suggestedImages": [{ "placement": "Hero or Section name", "prompt": "Art-direction prompt for photo selection or generation" }]',
      '}',
    ].join('\n');

    const userPrompt = [
      `Draft a complete, publication-ready luxury travel article for Nilathra Collection.`,
      `- Topic / Working Title: ${brief.topic}`,
      `- Target Audience: ${brief.targetAudience || 'High-Net-Worth international luxury travelers'}`,
      `- Category: ${brief.category || 'Luxury Travel'}`,
      `- Tone: ${brief.tone || 'Evocative, refined, authoritative Condé Nast Traveler editorial'}`,
      `- Target Length: ~${brief.wordCount || 1400} words`,
      brief.destinations ? `- Key Destinations / Routes: ${brief.destinations}` : '',
      brief.mustInclude ? `- Must-Include Details / Angles: ${brief.mustInclude}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: BlogDraftOutputDTO = {
      title: String(parsed.title || brief.topic).trim(),
      slug: slugify(String(parsed.slug || parsed.title || brief.topic)),
      excerpt: String(parsed.excerpt || '').trim(),
      category: String(parsed.category || brief.category || 'Luxury Travel').trim(),
      readingTime: String(parsed.readingTime || '8 min read').trim(),
      image: brief.heroImage || '/images/ceylon_tea_trails_mansion_suv.webp',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : [],
      faq: Array.isArray(parsed.faq)
        ? parsed.faq
            .filter((f: any) => f?.question && f?.answer)
            .map((f: any) => ({ question: String(f.question), answer: String(f.answer) }))
        : [],
      content: String(parsed.content || '').trim(),
      pinterestQuotes: parsePinterestQuotes(parsed.pinterestQuotes),
      sourceChannel: 'manual',
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : undefined,
      suggestedImages: Array.isArray(parsed.suggestedImages) ? parsed.suggestedImages : [],
    };

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const messages: AiAgentRunMessageDTO[] = [
      { role: 'user', content: `Brief: ${brief.topic} (Audience: ${brief.targetAudience || 'Luxury Travelers'})`, timestamp: nowIso },
      { role: 'assistant', content: draft.editorNotes || `Drafted "${draft.title}" (${draft.keywords.length} keywords, ${draft.faq.length} FAQs). Ready for your review.`, timestamp: nowIso },
    ];

    const db = createAdminClient();
    const { data: runRow, error } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: caller.userId,
        initiated_by_name: caller.displayName,
        title: draft.title,
        brief_json: brief,
        messages_json: messages,
        output_json: draft,
        status: 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async reviseBlogWriterRun(runId: string, feedback: string): Promise<AiAgentRunDTO> {
    await this.assertAdminAccess();
    if (!feedback.trim()) throw new Error('Please enter revision instructions.');

    const db = createAdminClient();
    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();

    if (runErr || !existingRun) throw new Error('Agent run not found.');

    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(existingRun.agent_id);
    const currentDraft = (existingRun.output_json || {}) as BlogDraftOutputDTO;

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
      '',
      'You are revising an existing blog draft based on the director\'s feedback.',
      'Return ONLY the complete updated JSON object using the exact same schema (title, slug, excerpt, category, readingTime, keywords, faq, content, editorNotes, suggestedImages). Preserve all high-quality parts that were not asked to change.',
    ].join('\n');

    const userPrompt = [
      '## Current Draft JSON',
      JSON.stringify(currentDraft, null, 2),
      '',
      '## Director Revision Feedback',
      feedback.trim(),
    ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const updatedDraft: BlogDraftOutputDTO = {
      title: String(parsed.title || currentDraft.title).trim(),
      slug: slugify(String(parsed.slug || currentDraft.slug || currentDraft.title)),
      excerpt: String(parsed.excerpt || currentDraft.excerpt || '').trim(),
      category: String(parsed.category || currentDraft.category || 'Luxury Travel').trim(),
      readingTime: String(parsed.readingTime || currentDraft.readingTime || '8 min read').trim(),
      image: currentDraft.image || '/images/ceylon_tea_trails_mansion_suv.webp',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : (currentDraft.keywords || []),
      faq: Array.isArray(parsed.faq)
        ? parsed.faq
            .filter((f: any) => f?.question && f?.answer)
            .map((f: any) => ({ question: String(f.question), answer: String(f.answer) }))
        : (currentDraft.faq || []),
      content: String(parsed.content || currentDraft.content || '').trim(),
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : 'Updated draft per your feedback.',
      suggestedImages: Array.isArray(parsed.suggestedImages) ? parsed.suggestedImages : (currentDraft.suggestedImages || []),
    };

    const addedCost = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const prevMsgs: AiAgentRunMessageDTO[] = Array.isArray(existingRun.messages_json) ? existingRun.messages_json : [];
    const nextMsgs: AiAgentRunMessageDTO[] = [
      ...prevMsgs,
      { role: 'user', content: feedback.trim(), timestamp: nowIso },
      { role: 'assistant', content: updatedDraft.editorNotes || 'Revision applied.', timestamp: nowIso },
    ];

    const { data: updatedRow, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: updatedDraft.title,
        output_json: updatedDraft,
        messages_json: nextMsgs,
        status: existingRun.status === 'published' ? 'published' : 'awaiting_approval',
        prompt_tokens: Number(existingRun.prompt_tokens || 0) + llmRes.promptTokens,
        completion_tokens: Number(existingRun.completion_tokens || 0) + llmRes.completionTokens,
        estimated_cost_usd: Number(existingRun.estimated_cost_usd || 0) + addedCost,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return { ...updatedRow, estimated_cost_usd: Number(updatedRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async updateRunDraftManually(runId: string, draft: BlogDraftOutputDTO): Promise<AiAgentRunDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('ai_agent_runs')
      .update({
        title: draft.title,
        output_json: draft,
        updated_at: new Date().toISOString(),
      })
      .eq('id', runId)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return { ...data, estimated_cost_usd: Number(data.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async approveAndPublishBlogRun(runId: string, editedDraft?: BlogDraftOutputDTO): Promise<{ run: AiAgentRunDTO; slug: string }> {
    const caller = await this.assertAdminAccess();
    const db = createAdminClient();

    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();
    if (runErr || !existingRun) throw new Error('Agent run not found.');

    const { data: agentRow } = await db
      .from('ai_agents')
      .select('id, name, authority_level, allowed_tools')
      .eq('id', existingRun.agent_id)
      .single();

    if (agentRow?.authority_level === 'draft_only') {
      throw new Error(
        `${agentRow.name} is set to "Draft Only". Change authority to "Approve to Execute" in Authority & Settings to allow publishing.`
      );
    }

    const draft = (editedDraft || existingRun.output_json) as BlogDraftOutputDTO;
    if (!draft?.title || !draft?.content) {
      throw new Error('Draft title and content are required before publishing.');
    }

    const published = await BlogService.publishPostFromDraft(draft, {
      authorName: 'Nilathra Editorial',
      sourceRunId: runId,
      authorAgentId: existingRun.agent_id,
    });

    // Fire direct Blogger + Pinterest multi-pin + IndexNow syndication
    let syndicationMeta: Record<string, any> = {};
    try {
      const synRes = await BlogSyndicationService.syndicateBlogPost(draft, published.slug);
      syndicationMeta = buildSyndicationMeta(synRes);
    } catch (synErr: any) {
      console.error('Blog syndication failed (article still published):', synErr);
      syndicationMeta = { syndication_error: synErr?.message || 'Syndication failed' };
    }

    const nowIso = new Date().toISOString();
    const { data: updatedRun, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: draft.title,
        output_json: { ...draft, slug: published.slug, ...syndicationMeta },
        status: 'published',
        published_entity_id: published.slug,
        approved_by: caller.userId,
        approved_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return {
      run: { ...updatedRun, estimated_cost_usd: Number(updatedRun.estimated_cost_usd || 0) } as AiAgentRunDTO,
      slug: published.slug,
    };
  }

  static async syndicatePublishedBlogRun(runId: string): Promise<{ run: AiAgentRunDTO; canonicalUrl: string }> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data: existingRun, error } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();

    if (error || !existingRun) throw new Error('Run not found.');
    const draft = existingRun.output_json as BlogDraftOutputDTO;
    const slug = existingRun.published_entity_id || draft?.slug;
    if (!draft?.title || !slug) {
      throw new Error('Publish the article to Nilathra Journal first before syndicating.');
    }

    const res = await BlogSyndicationService.syndicateBlogPost(draft, slug);
    const syndicationMeta = buildSyndicationMeta(res);
    if (res.skipped && !res.pinterestSkippedReason) {
      throw new Error('No publishing channel connected. Connect Blogger or Pinterest in Aria Studio first.');
    }

    const { data: updatedRun, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        output_json: { ...draft, slug, ...syndicationMeta },
        updated_at: new Date().toISOString(),
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return {
      run: { ...updatedRun, estimated_cost_usd: Number(updatedRun.estimated_cost_usd || 0) } as AiAgentRunDTO,
      canonicalUrl: res.canonicalUrl,
    };
  }

  static async rejectRun(runId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db
      .from('ai_agent_runs')
      .update({ status: 'rejected', updated_at: new Date().toISOString() })
      .eq('id', runId);
    if (error) throw new Error(error.message);
  }

  // Generic task runner for any custom virtual employee added to the workforce
  static async runGeneralAgentTask(agentId: string, title: string, prompt: string): Promise<AiAgentRunDTO> {
    const caller = await this.assertAdminAccess();
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
    ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt: prompt,
      expectJson: false,
    });

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const db = createAdminClient();

    const { data: runRow, error } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: caller.userId,
        initiated_by_name: caller.displayName,
        title: title.trim() || prompt.slice(0, 80),
        brief_json: { prompt },
        messages_json: [
          { role: 'user', content: prompt, timestamp: nowIso },
          { role: 'assistant', content: llmRes.text, timestamp: nowIso },
        ],
        output_json: { markdown: llmRes.text },
        status: 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  // ==================== AUTONOMOUS TREND-SENSING AUTO-PILOT ====================

  private static readonly CURATED_HERO_IMAGES = [
    { url: '/images/hero/hatton-tea-estate.webp', theme: 'Hatton tea-estate bungalows, MICHELIN Three-Key, Relais & Châteaux, highlands, private buyouts' },
    { url: '/images/hero/central-highlands.webp', theme: 'Ella, Nine Arches Bridge, cloud forests, scenic rail, highland retreats' },
    { url: '/images/hero/southern-coast.webp', theme: 'Galle, Tangalle, Weligama, beachfront villas, south coast luxury, ocean sunsets' },
    { url: '/images/hero/wild-ceylon.webp', theme: 'Yala, Wilpattu, leopard safari, big-cat wildlife, luxury tented camps' },
    { url: '/images/hero/north-central.webp', theme: 'Sigiriya, Minneriya, Cultural Triangle, wild elephant gathering, archaeological heritage' },
    { url: '/images/maldives_luxury_villa.webp', theme: 'Twin-island Sri Lanka + Maldives overwater villas, Indian Ocean escapes' },
    { url: '/images/private_chef_luxury_dining_1773073921412.avif', theme: 'Sri Lankan gastronomy, Halal private chefs, culinary luxury, spice masterclasses' },
    { url: '/images/vip_family_arrival_bia.webp', theme: 'Private jet tarmac arrival, VIP family travel, Dubai/GCC families, helicopter transfers' },
    { url: '/images/shangri-la-colombo.webp', theme: 'Colombo luxury hotels, shopping, sapphire curation, capital finale' },
  ];

  /**
   * Uses Gemini with live Google Search Grounding (falling back cleanly if unavailable)
   * to sense current seasonal & luxury travel trends and select a fresh non-duplicate topic.
   */
  private static async discoverTrendingBlogBrief(
    agent: AiAgentDTO,
    knowledgeContext: string,
    existingCatalog: string,
    options?: {
      chosenSource?: 'google_trends' | 'traveller_prompts';
      targetMarket?: 'EN' | 'DE' | 'FR';
    }
  ): Promise<{
    brief: BlogWriterBriefDTO;
    trendRationale: string;
    promptTokens: number;
    completionTokens: number;
  }> {
    const chosenSource = options?.chosenSource || 'google_trends';
    const targetMarket = options?.targetMarket || 'EN';
    const marketInfo = MARKET_GUIDANCE[targetMarket];
    const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    const uploadedLibrary = await BlogService.listBlogLibraryImages({
      activeOnly: true,
      skipAuthCheck: true,
    }).catch(() => []);

    const libraryCatalog = uploadedLibrary
      .slice(0, 40)
      .map(
        (img) =>
          `- ${img.image_url} (${img.title}${img.theme_tags ? ` | Tags: ${img.theme_tags}` : ''} | ${img.used_count === 0 ? 'UNUSED — STRONGLY PREFER' : `Used ${img.used_count}x`})`
      )
      .join('\n');

    const fallbackCatalog = this.CURATED_HERO_IMAGES.map((h) => `- ${h.url} (${h.theme})`).join('\n');
    const heroCatalog = libraryCatalog
      ? `### Uploaded Blog Media Library (ALWAYS PREFER an UNUSED uploaded image that fits the topic!)\n${libraryCatalog}\n\n### Fallback Site Hero Images (only use if no uploaded photo fits)\n${fallbackCatalog}`
      : fallbackCatalog;

    // Pull live signals specifically for EN / DE / FR markets based on the chosen inspiration source
    let liveTrendBlock = '';
    let liveTravellerPromptsBlock = '';
    try {
      const savedCountries = await GoogleTrendsService.getSavedTargetCountriesForAgent(agent.id).catch(() => []);
      const targetCountries = Array.from(
        new Set([...marketInfo.countries, ...savedCountries])
      ).slice(0, 6) as any;

      if (chosenSource === 'google_trends') {
        const liveSignals = await GoogleTrendsService.fetchLiveSearchSignals(targetCountries);
        if (liveSignals.length > 0) {
          const grouped = new Map<string, string[]>();
          for (const s of liveSignals) {
            const key = `${s.countryName} (${s.countryCode})`;
            if (!grouped.has(key)) grouped.set(key, []);
            const arr = grouped.get(key)!;
            if (arr.length < 12) arr.push(s.query);
          }
          const byMarket = Array.from(grouped.entries())
            .map(([label, items]) => `### ${label}\n${items.map((q) => `- ${q}`).join('\n')}`)
            .join('\n\n');
          liveTrendBlock = `## PRIMARY SOURCE: Live Google Search Trends (EN / DE / FR Markets)\n${byMarket}\n`;
        }
      } else {
        liveTravellerPromptsBlock = await TravellerPromptsService.buildLivePromptSignalsBlockForAutopilot(targetCountries);
      }
    } catch {
      // non-fatal
    }

    const sourceInstruction =
      chosenSource === 'google_trends'
        ? `PRIMARY INSPIRATION SOURCE: **Google Trends** for ${marketInfo.label}. Pick a timely, high-intent topic directly inspired by rising Google search trends and seasonal demand for English, German, and French travelers.`
        : `PRIMARY INSPIRATION SOURCE: **Traveller AI Prompts** for ${marketInfo.label}. Pick a specific, high-intent topic that directly answers a real natural-language question travelers ask ChatGPT, Gemini, Perplexity, or luxury travel concierges.`;

    const systemPrompt = [
      'You are the Head of Editorial Strategy & Luxury Travel Trend Intelligence for Nilathra Collection (Sri Lanka & Maldives ultra-luxury DMC).',
      `Today's date is ${todayStr}.`,
      sourceInstruction,
      `Target Market Focus: ${marketInfo.label}. ${marketInfo.note}`,
      '',
      '## Brand Knowledge Base',
      knowledgeContext || '(None)',
      '',
      liveTrendBlock,
      liveTravellerPromptsBlock,
      agent.autopilot_focus_notes ? `## Director Focus Guidance\n${agent.autopilot_focus_notes}\n` : '',
      '## Existing Published Articles (DO NOT DUPLICATE ANY OF THESE)',
      existingCatalog || '(None)',
      '',
      '## Available Curated Hero Images (pick the single best matching URL)',
      heroCatalog,
    ].join('\n');

    const userPrompt = [
      `Identify the single best trending luxury Sri Lanka / Indian Ocean travel blog topic to publish today (${todayStr}) that will attract high-net-worth travelers from Google Search and AI assistants.`,
      'Return ONLY a valid JSON object matching this exact schema:',
      '{',
      '  "topic": "Compelling, specific article title",',
      '  "targetAudience": "Specific high-intent luxury audience",',
      '  "category": "One of: Ultra VIP, Luxury Travel, Wildlife, Gastronomy, Destinations, Culture, Wellness",',
      '  "tone": "Refined Condé Nast Traveler editorial",',
      '  "wordCount": 1500,',
      '  "destinations": "Key Sri Lanka / Maldives regions covered",',
      '  "mustInclude": "Specific timely angles, properties, seasonal highlights, and Nilathra differentiators to weave in",',
      '  "heroImage": "Exact URL chosen from Available Curated Hero Images",',
      '  "trendRationale": "2-3 sentences explaining WHY this topic is trending right now and what search/seasonal demand it captures"',
      '}',
    ].join('\n');

    let text = '';
    let promptTokens = 0;
    let completionTokens = 0;

    // Try Gemini with live Google Search Grounding first
    const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(geminiKey);
        const groundedModel = genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
          systemInstruction: systemPrompt,
          tools: [{ googleSearch: {} } as any],
        });
        const res = await groundedModel.generateContent(userPrompt);
        text = res.response.text();
        promptTokens = res.response.usageMetadata?.promptTokenCount || 0;
        completionTokens = res.response.usageMetadata?.candidatesTokenCount || 0;
      } catch (groundingErr) {
        console.warn('Gemini Search Grounding unavailable, falling back to standard LLM:', groundingErr);
      }
    }

    if (!text) {
      const fallback = await this.callLlm({
        provider: agent.model_provider,
        modelName: agent.model_name,
        systemPrompt,
        userPrompt,
        expectJson: true,
      });
      text = fallback.text;
      promptTokens = fallback.promptTokens;
      completionTokens = fallback.completionTokens;
    }

    const parsed = extractJsonObject(text);
    const validHeroUrls = new Set([
      ...uploadedLibrary.map((i) => i.image_url),
      ...this.CURATED_HERO_IMAGES.map((h) => h.url),
    ]);
    const defaultHero = uploadedLibrary[0]?.image_url || '/images/hero/hatton-tea-estate-v3.webp';
    const chosenHero = validHeroUrls.has(parsed.heroImage)
      ? String(parsed.heroImage)
      : defaultHero;

    return {
      brief: {
        topic: String(parsed.topic || 'Seasonal Ultra-Luxury Escape in Sri Lanka').trim(),
        targetAudience: String(parsed.targetAudience || 'UHNW International Travelers').trim(),
        category: String(parsed.category || 'Luxury Travel').trim(),
        tone: String(parsed.tone || 'Evocative, refined Condé Nast Traveler editorial').trim(),
        wordCount: Number(parsed.wordCount) || 1500,
        destinations: parsed.destinations ? String(parsed.destinations) : '',
        mustInclude: parsed.mustInclude ? String(parsed.mustInclude) : '',
        heroImage: chosenHero,
      },
      trendRationale: String(parsed.trendRationale || 'Selected based on seasonal Sri Lanka luxury travel demand.').trim(),
      promptTokens,
      completionTokens,
    };
  }

  /**
   * Executes a full autonomous cycle:
   * 1) Randomly (or explicitly) picks 1 of the 3 sources: Google Trends, Traveller AI Prompts, or Facebook Page Post
   * 2) Picks target market focus across English (EN), German (DE), and French (FR) travelers
   * 3) Drafts a truly human-written article with multiple images (Media Library + Web), YouTube video, and unique Pinterest quotes
   * 4) Auto-publishes live (Website + Blogger + Multi-Pin Pinterest) if authority_level === 'autonomous'
   */
  static async runAutonomousBlogCycle(
    agentId: string,
    triggeredBy?: { userId: string | null; name: string },
    options?: {
      sourceMode?: AriaSourceMode;
      targetMarket?: AriaMarketFocus;
    }
  ): Promise<{
    run: AiAgentRunDTO;
    publishedSlug: string | null;
    trendRationale: string;
    sourceUsed?: 'google_trends' | 'traveller_prompts' | 'facebook_page';
    marketUsed?: 'EN' | 'DE' | 'FR';
  }> {
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    // Pick target market across EN / DE / FR
    const markets: Array<'EN' | 'DE' | 'FR'> = ['EN', 'DE', 'FR'];
    const targetMarket: 'EN' | 'DE' | 'FR' =
      options?.targetMarket && options.targetMarket !== 'random'
        ? options.targetMarket
        : markets[Math.floor(Math.random() * markets.length)];

    // Randomly select from the 3 sources (with soft anti-repeat so back-to-back runs vary)
    const dbCheck = createAdminClient();
    const { data: lastRun } = await dbCheck
      .from('ai_agent_runs')
      .select('brief_json')
      .eq('agent_id', agent.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const lastSource = (lastRun?.brief_json as any)?.source as string | undefined;

    let chosenSource: 'google_trends' | 'traveller_prompts' | 'facebook_page';
    if (options?.sourceMode && options.sourceMode !== 'random') {
      chosenSource = options.sourceMode;
    } else {
      const allSources: Array<'google_trends' | 'traveller_prompts' | 'facebook_page'> = [
        'google_trends',
        'traveller_prompts',
        'facebook_page',
      ];
      const preferredPool = allSources.filter((s) => s !== lastSource);
      const pool = preferredPool.length > 0 ? preferredPool : allSources;
      chosenSource = pool[Math.floor(Math.random() * pool.length)];
    }

    // If Facebook Page was chosen, try converting a fresh unconverted FB post; if none exist, fall back randomly to Trends or Prompts
    if (chosenSource === 'facebook_page') {
      try {
        if (FacebookPageService.isConfigured()) {
          const fbPosts = await FacebookPageService.listRecentPagePosts(15).catch(() => []);
          const unconverted = fbPosts.filter(
            (p) => !p.alreadyConvertedSlug && (p.message || '').trim().length >= 25
          );
          const nextFbPost =
            unconverted.length > 0
              ? unconverted[Math.floor(Math.random() * Math.min(unconverted.length, 5))]
              : null;

          if (nextFbPost) {
            const fbRes = await this.createBlogFromFacebookPost({
              postId: nextFbPost.id,
              message: nextFbPost.message,
              imageUrl: nextFbPost.imageUrl,
              permalink: nextFbPost.permalinkUrl,
              autoPublish: agent.authority_level === 'autonomous',
              targetMarket,
            });
            if (fbRes.run) {
              await dbCheck
                .from('ai_agents')
                .update({ autopilot_last_run_at: new Date().toISOString() })
                .eq('id', agent.id);
              return {
                run: fbRes.run,
                publishedSlug: fbRes.publishedSlug || null,
                trendRationale: `Randomly selected Facebook Page post (${nextFbPost.id}) for ${targetMarket} travelers with Media Library/Web photos, YouTube video & multi-pin Pinterest quotes.`,
                sourceUsed: 'facebook_page',
                marketUsed: targetMarket,
              };
            }
          }
        }
      } catch (fbErr) {
        console.warn('Facebook source unavailable, falling back to Google Trends / Traveller Prompts:', fbErr);
      }

      if (options?.sourceMode === 'facebook_page') {
        throw new Error('No fresh unconverted Facebook Page posts are available right now. Choose another source or Random mode.');
      }
      chosenSource = Math.random() < 0.5 ? 'google_trends' : 'traveller_prompts';
    }

    const existingPosts = await BlogService.getAllPublishedPosts();
    const existingCatalog = existingPosts
      .slice(0, 30)
      .map((p) => `- "${p.title}" (/blog/${p.slug}) [${p.category}]`)
      .join('\n');

    // Step 1: Discover topic from chosen source (Google Trends OR Traveller AI Prompts) for EN / DE / FR
    const discovery = await this.discoverTrendingBlogBrief(agent, knowledgeContext, existingCatalog, {
      chosenSource,
      targetMarket,
    });

    // Agent-to-Agent Handoff: Aria asks Kavi (Visual Media Curator) to scout & upload fresh, free,
    // real Sri Lanka photos directly into the Media Library so they can publish to Website, Blogger & Pinterest.
    const [uploadedLibrary, kaviCuratedImages, discoveredVideo] = await Promise.all([
      BlogService.listBlogLibraryImages({ activeOnly: true, skipAuthCheck: true }).catch(() => []),
      MediaCuratorService.curateImagesForAria({
        topic: discovery.brief.topic,
        destinations: discovery.brief.destinations,
        count: 3,
      }).catch(() => []),
      BlogMediaDiscoveryService.findApplicableYouTubeVideo({
        topic: discovery.brief.topic,
        destinations: discovery.brief.destinations,
        category: discovery.brief.category,
      }).catch(() => null),
    ]);

    // If Aria's hero image isn't an unused Media Library photo and Kavi curated fresh ones, promote Kavi's top photo as hero
    const isHeroFromLibrary = uploadedLibrary.some(
      (img) => img.image_url === discovery.brief.heroImage && img.used_count === 0
    );
    if (!isHeroFromLibrary && kaviCuratedImages.length > 0) {
      discovery.brief.heroImage = kaviCuratedImages[0].image_url;
    }

    const kaviInlineImages = kaviCuratedImages.filter(
      (img) => img.image_url !== discovery.brief.heroImage
    );

    const inlineImagePool = [
      ...kaviInlineImages.map(
        (img) => `- ${img.image_url} (${img.title}${img.theme_tags ? ` | Tags: ${img.theme_tags}` : ''} | KAVI CURATED FRESH — STRONGLY PREFER)`
      ),
      ...uploadedLibrary
        .filter((img) => img.image_url !== discovery.brief.heroImage)
        .slice(0, 20)
        .map(
          (img) =>
            `- ${img.image_url} (${img.title}${img.theme_tags ? ` | Tags: ${img.theme_tags}` : ''}${img.used_count === 0 ? ' | UNUSED' : ''})`
        ),
      ...this.CURATED_HERO_IMAGES.filter((h) => h.url !== discovery.brief.heroImage).map(
        (h) => `- ${h.url} (${h.theme})`
      ),
    ].join('\n');

    const youtubeGuidance = discoveredVideo
      ? [
          '## Auto-Selected Applicable YouTube Video (EMBED THIS VIDEO)',
          `Embed this verified Sri Lanka YouTube video cleanly on its own line in a relevant middle section as:`,
          `[${discoveredVideo.title}](${discoveredVideo.url})`,
          '',
        ].join('\n')
      : '';

    // Step 2: Article Generation
    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Your Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Organization & Agent Knowledge Base',
      knowledgeContext || '(No knowledge base documents attached yet.)',
      '',
      '## Existing Published Articles on Nilathra Journal (do not duplicate; link naturally where relevant)',
      existingCatalog,
      '',
      '## Available Inline Article Images (embed 2-3 matching photos between ## H2 sections using Markdown `![Descriptive editorial caption](EXACT_URL)` — ONLY use exact URLs from this list, never invent URLs)',
      inlineImagePool || '(None)',
      '',
      youtubeGuidance,
      HUMAN_EDITORIAL_STYLE_RULES,
      '',
      `## Target Reader Market: ${MARKET_GUIDANCE[targetMarket].label}`,
      MARKET_GUIDANCE[targetMarket].note,
      '',
      '## Output Contract',
      'Return ONLY a valid JSON object matching this exact schema:',
      '{',
      '  "title": "Compelling editorial headline",',
      '  "slug": "url-friendly-kebab-case-slug",',
      '  "excerpt": "160-240 character SEO meta description summarizing the article",',
      '  "category": "Category name",',
      '  "readingTime": "e.g. 9 min read",',
      '  "keywords": ["12 to 16 high-intent SEO keywords"],',
      '  "faq": [{ "question": "...", "answer": "..." }],',
      '  "content": "Full Markdown article starting with # Title, clear ## H2 sections (phrased to answer real traveller questions with crisp 2-3 sentence direct answer openings so ChatGPT/Gemini/Perplexity can cite Nilathra), at least one clean Markdown comparison table where helpful, bullet highlights, 2-3 embedded inline images from the provided pool, the embedded YouTube video if provided, and 3-6 internal links to Nilathra routes like /custom-plan, /plans/ultra-vip, /destinations/yala, /activities/..., etc.",',
      '  "pinterestQuotes": [{ "title": "Short Pin Title (<=80 chars)", "quote": "Unique evocative quote for Pin #1 (hero image)" }, { "title": "...", "quote": "Different quote for Pin #2" }, { "title": "...", "quote": "Different quote for Pin #3" }, { "title": "...", "quote": "Different quote for Pin #4" }],',
      '  "editorNotes": "Brief summary of trend angle, SEO choices, and internal links included"',
      '}',
    ].join('\n');

    const userPrompt = [
      `Draft a complete, publication-ready luxury travel article for Nilathra Collection.`,
      `- Topic: ${discovery.brief.topic}`,
      `- Trend Rationale: ${discovery.trendRationale}`,
      `- Target Audience: ${discovery.brief.targetAudience}`,
      `- Category: ${discovery.brief.category}`,
      `- Tone: ${discovery.brief.tone}`,
      `- Target Length: ~${discovery.brief.wordCount || 1500} words`,
      discovery.brief.destinations ? `- Key Destinations: ${discovery.brief.destinations}` : '',
      discovery.brief.mustInclude ? `- Must-Include Angles: ${discovery.brief.mustInclude}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: BlogDraftOutputDTO = {
      title: String(parsed.title || discovery.brief.topic).trim(),
      slug: slugify(String(parsed.slug || parsed.title || discovery.brief.topic)),
      excerpt: String(parsed.excerpt || '').trim(),
      category: String(parsed.category || discovery.brief.category || 'Luxury Travel').trim(),
      readingTime: String(parsed.readingTime || '9 min read').trim(),
      image: discovery.brief.heroImage || '/images/hero/hatton-tea-estate.webp',
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : [],
      faq: Array.isArray(parsed.faq)
        ? parsed.faq
            .filter((f: any) => f?.question && f?.answer)
            .map((f: any) => ({ question: String(f.question), answer: String(f.answer) }))
        : [],
      content: String(parsed.content || '').trim(),
      pinterestQuotes: parsePinterestQuotes(parsed.pinterestQuotes),
      sourceChannel: chosenSource,
      targetMarket,
      editorNotes: `Source: ${chosenSource} (${targetMarket})${kaviCuratedImages.length > 0 ? ` | Kavi curated ${kaviCuratedImages.length} real photos` : ''} | ${discovery.trendRationale}${parsed.editorNotes ? ` | ${parsed.editorNotes}` : ''}`,
    };

    const totalPromptTokens = discovery.promptTokens + llmRes.promptTokens;
    const totalCompletionTokens = discovery.completionTokens + llmRes.completionTokens;
    const totalCostUsd = estimateCostUsd(agent.model_name, totalPromptTokens, totalCompletionTokens);
    const nowIso = new Date().toISOString();

    const shouldAutoPublish = agent.authority_level === 'autonomous';
    let publishedSlug: string | null = null;

    const db = createAdminClient();
    const { data: runRow, error: insertErr } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: triggeredBy?.userId ?? null,
        initiated_by_name: triggeredBy?.name || 'Autonomous Weekly Scheduler',
        title: draft.title,
        brief_json: {
          ...discovery.brief,
          source: chosenSource,
          targetMarket,
          trendRationale: discovery.trendRationale,
          autonomous: true,
        },
        messages_json: [
          {
            role: 'user',
            content: `[Auto-Pilot Trend Sensing] ${discovery.trendRationale}`,
            timestamp: nowIso,
          },
          ...(kaviCuratedImages.length > 0
            ? [
                {
                  role: 'assistant' as const,
                  content: `[Aria → Kavi] Curated ${kaviCuratedImages.length} fresh real Sri Lanka photo${kaviCuratedImages.length > 1 ? 's' : ''} into Media Library: ${kaviCuratedImages.map((i) => i.title).join(', ')}.`,
                  timestamp: nowIso,
                },
              ]
            : []),
          {
            role: 'assistant',
            content: shouldAutoPublish
              ? `Auto-drafted and published "${draft.title}" live.`
              : `Auto-drafted "${draft.title}" and queued for your approval.`,
            timestamp: nowIso,
          },
        ],
        output_json: draft,
        status: shouldAutoPublish ? 'published' : 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: totalPromptTokens,
        completion_tokens: totalCompletionTokens,
        estimated_cost_usd: totalCostUsd,
        approved_at: shouldAutoPublish ? nowIso : null,
      })
      .select('*')
      .single();

    if (insertErr) throw new Error(insertErr.message);

    if (shouldAutoPublish) {
      const pub = await BlogService.publishPostFromDraft(draft, {
        authorName: 'Nilathra Editorial',
        sourceRunId: runRow.id,
        authorAgentId: agent.id,
      });
      publishedSlug = pub.slug;

      let syndicationMeta: Record<string, any> = {};
      try {
        const synRes = await BlogSyndicationService.syndicateBlogPost(draft, pub.slug);
        syndicationMeta = buildSyndicationMeta(synRes);
      } catch (synErr: any) {
        console.error('Blog syndication webhook failed in autonomous blog run:', synErr);
        syndicationMeta = { syndication_error: synErr?.message || 'Syndication webhook failed' };
      }

      await db
        .from('ai_agent_runs')
        .update({
          published_entity_id: pub.slug,
          output_json: { ...draft, slug: pub.slug, ...syndicationMeta },
          updated_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    }

    // Record last auto-pilot run timestamp
    await db
      .from('ai_agents')
      .update({ autopilot_last_run_at: nowIso, updated_at: nowIso })
      .eq('id', agent.id);

    return {
      run: {
        ...runRow,
        published_entity_id: publishedSlug,
        estimated_cost_usd: Number(runRow.estimated_cost_usd || 0),
      } as AiAgentRunDTO,
      publishedSlug,
      trendRationale: discovery.trendRationale,
      sourceUsed: chosenSource,
      marketUsed: targetMarket,
    };
  }

  /**
   * Turns an inbound Nilathra Collection Facebook Page post (caption + image)
   * into a full luxury Nilathra Journal article via Aria (blog-writer),
   * re-hosting the Facebook image permanently in Supabase Storage, publishing
   * (when Aria's authority is autonomous or autoPublish=true), and automatically
   * triggering BlogSyndicationService (Pinterest, Blogger, WordPress.com).
   */
  static async createBlogFromFacebookPost(params: {
    postId: string;
    message: string;
    imageUrl?: string | null;
    permalink?: string | null;
    autoPublish?: boolean;
    targetMarket?: 'EN' | 'DE' | 'FR';
  }): Promise<{
    skippedDuplicate?: boolean;
    run?: AiAgentRunDTO;
    publishedSlug?: string | null;
    syndicated?: boolean;
    heroImageUrl?: string;
  }> {
    const db = createAdminClient();
    const cleanPostId = sanitizeUnicode(String(params.postId || '')).trim();
    const cleanMessage = sanitizeUnicode(String(params.message || '')).trim();

    if (!cleanMessage && !params.imageUrl) {
      throw new Error('Facebook post must include a caption message or image.');
    }

    // 1. Load Aria (blog-writer)
    const { data: agent, error: agentErr } = await db
      .from('ai_agents')
      .select('*')
      .eq('slug', 'blog-writer')
      .maybeSingle();

    if (agentErr || !agent) {
      throw new Error('Aria (blog-writer) agent not found in ai_agents.');
    }

    // 2. Deduplicate on facebookPostId so the same FB post is never turned into 2 blogs
    if (cleanPostId) {
      const { data: existing } = await db
        .from('ai_agent_runs')
        .select('id, published_entity_id')
        .eq('agent_id', agent.id)
        .contains('brief_json', { facebookPostId: cleanPostId })
        .limit(1)
        .maybeSingle();

      if (existing) {
        return {
          skippedDuplicate: true,
          publishedSlug: existing.published_entity_id || null,
        };
      }
    }

    // 3. Permanently re-host the Facebook photo in Supabase Storage & register in Media Library
    // (FB CDN URLs expire; registering in blog_image_library also makes it eligible for Pinterest!)
    let permanentHeroImage = '/images/ceylon_tea_trails_mansion_suv.webp';
    if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl)) {
      try {
        const uploaded = await BlogService.uploadBlogImageFromUrl(params.imageUrl);
        permanentHeroImage = uploaded.url;
        await BlogService.addBlogLibraryExternalImage({
          imageUrl: uploaded.url,
          title: safeSlice(cleanMessage, 70) || 'Nilathra Collection Facebook Feature',
          themeTags: 'nilathra collection, facebook page, sri lanka',
          skipAuthCheck: true,
        }).catch(() => {});
      } catch (imgErr) {
        console.error('Failed to re-host Facebook image (falling back to default hero):', imgErr);
      }
    }

    // 4. Load Aria's Knowledge Base (cron-safe, no session required) + existing catalog + Kavi curated images + YouTube
    const [kbRes, existingPosts, kaviCuratedImages, discoveredVideo] = await Promise.all([
      db
        .from('ai_agent_knowledge')
        .select('title, category, content, is_active')
        .or(`agent_id.eq.${agent.id},agent_id.is.null`)
        .eq('is_active', true),
      BlogService.getAllPublishedPosts().catch(() => []),
      MediaCuratorService.curateImagesForAria({
        topic: safeSlice(cleanMessage, 140) || 'Sri Lanka luxury travel',
        count: 3,
      }).catch(() => []),
      BlogMediaDiscoveryService.findApplicableYouTubeVideo({
        topic: safeSlice(cleanMessage, 140),
      }).catch(() => null),
    ]);

    const discoveredImages = kaviCuratedImages
      .filter((img) => img.image_url !== permanentHeroImage)
      .map((img) => ({
        url: img.image_url,
        caption: img.title,
        source: 'kavi_media_library' as const,
      }));

    const knowledgeText = ((kbRes.data || []) as any[])
      .map((k) => `### ${k.title} (${k.category})\n${k.content}`)
      .join('\n\n');

    const existingSlugs = existingPosts
      .slice(0, 30)
      .map((p) => `- ${p.title} (/blog/${p.slug})`)
      .join('\n');

    const fbInlineImagesBlock =
      discoveredImages.length > 0
        ? `\n=== AVAILABLE INLINE IMAGES (embed 1-2 matching photos between H2 sections as ![Editorial caption](EXACT_URL) — ONLY use URLs from this list) ===\n${discoveredImages.map((img) => `- ${img.url} (${img.caption})`).join('\n')}\n`
        : '';

    const fbYoutubeBlock = discoveredVideo
      ? `\n=== APPLICABLE YOUTUBE VIDEO (embed on its own line as [${discoveredVideo.title}](${discoveredVideo.url}) in a relevant section) ===\n`
      : '';

    const systemPrompt = `${agent.persona_prompt}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}${fbInlineImagesBlock}${fbYoutubeBlock}
You are turning a real Nilathra Collection Facebook Page post into a full, authoritative, SEO & GEO-optimized luxury Nilathra Journal blog article.
Respond with a SINGLE valid JSON object with this exact schema:
{
  "title": "Refined luxury editorial headline (55-85 chars, compelling for search & Pinterest)",
  "slug": "url-friendly-kebab-case-slug",
  "category": "Ultra VIP" | "Luxury Travel" | "Wellness" | "Wildlife & Safari" | "Culture & Heritage" | "Culinary" | "Family Luxury",
  "excerpt": "Compelling 140-165 character meta description / excerpt",
  "readingTime": "6 min read",
  "keywords": ["8-12 high-intent luxury travel SEO keywords"],
  "content": "Full 1000-1400 word human-written Markdown article with H2/H3 headings, concrete Sri Lanka insider details inspired by the Facebook post, 2-3 embedded inline images from the provided pool, the embedded YouTube video if provided, and 2-4 natural internal links like [private Sri Lanka itinerary](/custom-plan) or [curated journeys](/plans). Zero AI clichés.",
  "pinterestQuotes": [
    { "title": "Short Pin Title", "quote": "Unique evocative quote #1 for hero image" },
    { "title": "Short Pin Title", "quote": "Different insider quote #2" },
    { "title": "Short Pin Title", "quote": "Different seasonal quote #3" },
    { "title": "Short Pin Title", "quote": "Different luxury quote #4" }
  ],
  "faq": [
    { "question": "Relevant luxury traveler question?", "answer": "Clear authoritative answer." }
  ]
}

${HUMAN_EDITORIAL_STYLE_RULES}`;

    const userPrompt = `=== SOURCE FACEBOOK POST (NILATHRA COLLECTION PAGE) ===
Facebook Post ID: ${cleanPostId || 'N/A'}
Permalink: ${params.permalink || 'N/A'}
Caption / Content:
${cleanMessage || '(Photo post — craft a poetic Sri Lanka luxury feature inspired by Nilathra Collection)'}

=== EXISTING BLOG CATALOG (DO NOT DUPLICATE SLUGS) ===
${existingSlugs || 'None'}

Expand this Facebook post into a rich, magazine-caliber Nilathra Journal article that stays 100% faithful to the destination, property, or experience mentioned in the Facebook post.`;

    const llmRes = await this.callLlm({
      provider: (agent.model_provider || 'gemini') as AiModelProvider,
      modelName: agent.model_name || 'gemini-2.5-flash',
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: BlogDraftOutputDTO = sanitizeJsonValue({
      title: String(parsed.title || safeSlice(cleanMessage, 80) || 'Nilathra Collection Journal').trim(),
      slug: slugify(parsed.slug || parsed.title || `nilathra-${Date.now()}`),
      category: String(parsed.category || 'Luxury Travel'),
      excerpt: String(parsed.excerpt || safeSlice(cleanMessage, 160)).trim(),
      content: String(parsed.content || '').trim(),
      image: permanentHeroImage,
      readingTime: String(parsed.readingTime || '6 min read'),
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.map(String) : ['Sri Lanka Luxury Travel', 'Nilathra Collection'],
      faq: Array.isArray(parsed.faq) ? parsed.faq : [],
      pinterestQuotes: parsePinterestQuotes(parsed.pinterestQuotes),
      sourceChannel: 'facebook_page',
      targetMarket: params.targetMarket || 'EN',
    });

    if (!draft.content) {
      throw new Error('Aria returned empty blog content for the Facebook post.');
    }

    const shouldAutoPublish =
      params.autoPublish !== undefined
        ? params.autoPublish
        : agent.authority_level === 'autonomous';

    const nowIso = new Date().toISOString();
    const costUsd = estimateCostUsd(agent.model_name || 'gemini-2.5-flash', llmRes.promptTokens, llmRes.completionTokens);

    const messages: AiAgentRunMessageDTO[] = sanitizeJsonValue([
      {
        role: 'user',
        content: `Imported from Nilathra Collection Facebook Page (${cleanPostId || 'post'}): ${safeSlice(cleanMessage, 300)}`,
        timestamp: nowIso,
      },
      {
        role: 'assistant',
        content: `Drafted "${draft.title}" from your Facebook post with permanently hosted hero image.`,
        timestamp: nowIso,
      },
    ]);

    const { data: runRow, error: insertErr } = await db
      .from('ai_agent_runs')
      .insert(
        sanitizeJsonValue({
          agent_id: agent.id,
          title: draft.title,
          brief_json: {
            source: 'facebook_page',
            facebookPostId: cleanPostId || null,
            permalink: params.permalink || null,
            originalMessage: cleanMessage,
            originalImageUrl: params.imageUrl || null,
          },
          messages_json: messages,
          output_json: draft,
          status: shouldAutoPublish ? 'published' : 'awaiting_approval',
          model_used: `${agent.model_provider}:${agent.model_name}`,
          prompt_tokens: llmRes.promptTokens,
          completion_tokens: llmRes.completionTokens,
          estimated_cost_usd: costUsd,
        })
      )
      .select('*')
      .single();

    if (insertErr) throw new Error(insertErr.message);

    let publishedSlug: string | null = null;
    let syndicated = false;

    if (shouldAutoPublish) {
      const pub = await BlogService.publishPostFromDraft(draft, {
        authorName: 'Nilathra Editorial',
        sourceRunId: runRow.id,
        authorAgentId: agent.id,
      });
      publishedSlug = pub.slug;

      let syndicationMeta: Record<string, any> = {};
      try {
        const synRes = await BlogSyndicationService.syndicateBlogPost(draft, pub.slug);
        if (synRes.sent) syndicated = true;
        syndicationMeta = buildSyndicationMeta(synRes, { source_channel: 'facebook' });
      } catch (synErr: any) {
        console.error('Facebook-to-Blog syndication webhook failed (blog still published):', synErr);
        syndicationMeta = { syndication_error: synErr?.message || 'Syndication webhook failed' };
      }

      await db
        .from('ai_agent_runs')
        .update({
          published_entity_id: pub.slug,
          output_json: { ...draft, slug: pub.slug, ...syndicationMeta },
          updated_at: new Date().toISOString(),
        })
        .eq('id', runRow.id);
    }

    return {
      run: {
        ...runRow,
        published_entity_id: publishedSlug,
        estimated_cost_usd: Number(runRow.estimated_cost_usd || 0),
      } as AiAgentRunDTO,
      publishedSlug,
      syndicated,
      heroImageUrl: permanentHeroImage,
    };
  }

  /**
   * Called by /api/cron/ai-workforce daily. Runs every active agent whose
   * weekly/biweekly/monthly schedule is due today.
   */
  static async runScheduledAutopilotSweep(): Promise<{
    executed: number;
    skipped: number;
    publishedSlugs: string[];
    results: Array<{ agentSlug: string; status: string; slug?: string | null; error?: string }>;
  }> {
    const db = createAdminClient();
    const { data: agents, error } = await db
      .from('ai_agents')
      .select('*')
      .eq('is_active', true)
      .eq('autopilot_enabled', true);

    if (error) throw new Error(error.message);

    const now = new Date();
    // Evaluate day-of-week in Asia/Colombo (UTC+5:30)
    const lktNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    const todayDow = lktNow.getUTCDay();

    let executed = 0;
    let skipped = 0;
    const publishedSlugs: string[] = [];
    const results: Array<{ agentSlug: string; status: string; slug?: string | null; error?: string }> = [];

    for (const a of agents || []) {
      const freq = a.autopilot_frequency || 'weekly';
      const targetDow = a.autopilot_day_of_week !== null && a.autopilot_day_of_week !== undefined ? Number(a.autopilot_day_of_week) : 1;
      const isIntervalSchedule = freq === 'daily' || freq === 'every_2_days';
      const minDaysBetween =
        freq === 'daily'
          ? 0.8
          : freq === 'every_2_days'
            ? 1.8
            : freq === 'monthly'
              ? 27
              : freq === 'biweekly'
                ? 13
                : 6;
      const lastRunMs = a.autopilot_last_run_at ? new Date(a.autopilot_last_run_at).getTime() : 0;
      const daysSinceLast = lastRunMs ? (now.getTime() - lastRunMs) / (1000 * 60 * 60 * 24) : 999;

      if ((!isIntervalSchedule && todayDow !== targetDow) || daysSinceLast < minDaysBetween) {
        skipped += 1;
        results.push({ agentSlug: a.slug, status: 'skipped_not_due' });
        continue;
      }

      try {
        const isLinkedInAgent =
          a.slug === 'linkedin-publisher' ||
          (Array.isArray(a.allowed_tools) && a.allowed_tools.includes('draft_linkedin_post'));

        if (isLinkedInAgent) {
          const res = await this.runAutonomousLinkedInCycle(a.id, {
            userId: null,
            name: 'Autonomous Weekly Cron',
          });
          executed += 1;
          results.push({
            agentSlug: a.slug,
            status: res.publishedUrn ? 'published' : 'drafted_for_approval',
            slug: res.publishedUrn,
          });
        } else {
          const res = await this.runAutonomousBlogCycle(a.id, {
            userId: null,
            name: 'Autonomous Weekly Cron',
          });
          executed += 1;
          if (res.publishedSlug) publishedSlugs.push(res.publishedSlug);
          results.push({
            agentSlug: a.slug,
            status: res.publishedSlug ? 'published' : 'drafted_for_approval',
            slug: res.publishedSlug,
          });
        }
      } catch (err: any) {
        results.push({
          agentSlug: a.slug,
          status: 'failed',
          error: err?.message || 'Unknown error',
        });
      }
    }

    return { executed, skipped, publishedSlugs, results };
  }

  // ==================== LINKEDIN COMPANY PAGE AGENT ====================

  static async runLinkedInDraft(agentId: string, brief: LinkedInBriefDTO): Promise<AiAgentRunDTO> {
    const caller = await this.assertAdminAccess();
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);

    if (!brief.topic.trim()) {
      throw new Error('Please enter a LinkedIn post topic or angle.');
    }

    const recentPosts = await BlogService.getAllPublishedPosts();
    const blogCatalog = recentPosts
      .slice(0, 12)
      .map((p) => `- "${p.title}" (https://www.nilathra.com/blog/${p.slug})`)
      .join('\n');

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Your Responsibilities',
      ...(agent.responsibilities || []).map((r) => `- ${r}`),
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
      '',
      '## Recent Nilathra Journal Articles (reference & link when relevant)',
      blogCatalog,
      '',
      '## Output Contract',
      'Return ONLY a valid JSON object matching this exact schema:',
      '{',
      '  "title": "Short internal title for this LinkedIn post",',
      '  "hook": "1-2 crisp opening lines that stop the scroll on LinkedIn (no generic clichés)",',
      '  "body": "Main LinkedIn post body (120-220 words) formatted with short executive paragraphs, blank lines between paragraphs, and a subtle CTA at the end",',
      '  "hashtags": ["4 to 6 refined hashtags without # or with #"],',
      '  "linkUrl": "Full https://www.nilathra.com/... URL to attach as the LinkedIn article card",',
      '  "linkTitle": "Concise title for the LinkedIn link preview card",',
      '  "imageUrl": "Best matching /images/... path from Nilathra assets",',
      '  "editorNotes": "1-2 sentences explaining the positioning & hook choice"',
      '}',
    ].join('\n');

    const userPrompt = [
      'Write a polished LinkedIn Company Page post for Nilathra Collection.',
      `- Topic / Angle: ${brief.topic}`,
      brief.targetAudience ? `- Target Audience: ${brief.targetAudience}` : '',
      brief.tone ? `- Tone: ${brief.tone}` : '',
      brief.linkUrl ? `- Link URL to Feature: ${brief.linkUrl}` : '',
      brief.mustInclude ? `- Must Include: ${brief.mustInclude}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: LinkedInPostDraftDTO = {
      title: String(parsed.title || brief.topic).trim(),
      hook: String(parsed.hook || '').trim(),
      body: String(parsed.body || '').trim(),
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h: any) => String(h).replace(/^#/, '').trim()).filter(Boolean)
        : ['SriLankaLuxury', 'UltraLuxuryTravel', 'NilathraCollection'],
      linkUrl: String(parsed.linkUrl || brief.linkUrl || 'https://www.nilathra.com/blog').trim(),
      linkTitle: String(parsed.linkTitle || parsed.title || 'Nilathra Collection').trim(),
      imageUrl: String(parsed.imageUrl || '/images/hero/hatton-tea-estate.webp').trim(),
      sourceBlogSlug: null,
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : undefined,
      postUrn: null,
    };

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const db = createAdminClient();

    const { data: runRow, error } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: caller.userId,
        initiated_by_name: caller.displayName,
        title: draft.title,
        brief_json: brief,
        messages_json: [
          { role: 'user', content: `LinkedIn Brief: ${brief.topic}`, timestamp: nowIso },
          { role: 'assistant', content: draft.editorNotes || `Drafted LinkedIn Company Page post "${draft.title}".`, timestamp: nowIso },
        ],
        output_json: draft,
        status: 'awaiting_approval',
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async reviseLinkedInRun(runId: string, feedback: string): Promise<AiAgentRunDTO> {
    await this.assertAdminAccess();
    if (!feedback.trim()) throw new Error('Please enter revision instructions.');

    const db = createAdminClient();
    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();

    if (runErr || !existingRun) throw new Error('LinkedIn run not found.');

    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(existingRun.agent_id);
    const currentDraft = (existingRun.output_json || {}) as LinkedInPostDraftDTO;

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
      '',
      'Revise the existing LinkedIn Company Page post based on director feedback. Return ONLY the complete updated JSON object (title, hook, body, hashtags, linkUrl, linkTitle, imageUrl, editorNotes).',
    ].join('\n');

    const userPrompt = [
      '## Current LinkedIn Draft JSON',
      JSON.stringify(currentDraft, null, 2),
      '',
      '## Revision Feedback',
      feedback.trim(),
    ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const updatedDraft: LinkedInPostDraftDTO = {
      title: String(parsed.title || currentDraft.title).trim(),
      hook: String(parsed.hook || currentDraft.hook || '').trim(),
      body: String(parsed.body || currentDraft.body || '').trim(),
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h: any) => String(h).replace(/^#/, '').trim()).filter(Boolean)
        : (currentDraft.hashtags || []),
      linkUrl: String(parsed.linkUrl || currentDraft.linkUrl || '').trim(),
      linkTitle: String(parsed.linkTitle || currentDraft.linkTitle || '').trim(),
      imageUrl: String(parsed.imageUrl || currentDraft.imageUrl || '/images/hero/hatton-tea-estate.webp').trim(),
      sourceBlogSlug: currentDraft.sourceBlogSlug ?? null,
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : 'Updated per your feedback.',
      postUrn: currentDraft.postUrn ?? null,
    };

    const addedCost = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const prevMsgs: AiAgentRunMessageDTO[] = Array.isArray(existingRun.messages_json) ? existingRun.messages_json : [];

    const { data: updatedRow, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: updatedDraft.title,
        output_json: updatedDraft,
        messages_json: [
          ...prevMsgs,
          { role: 'user', content: feedback.trim(), timestamp: nowIso },
          { role: 'assistant', content: updatedDraft.editorNotes || 'Revision applied.', timestamp: nowIso },
        ],
        prompt_tokens: Number(existingRun.prompt_tokens || 0) + llmRes.promptTokens,
        completion_tokens: Number(existingRun.completion_tokens || 0) + llmRes.completionTokens,
        estimated_cost_usd: Number(existingRun.estimated_cost_usd || 0) + addedCost,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return { ...updatedRow, estimated_cost_usd: Number(updatedRow.estimated_cost_usd || 0) } as AiAgentRunDTO;
  }

  static async approveAndPublishLinkedInRun(
    runId: string,
    editedDraft?: LinkedInPostDraftDTO
  ): Promise<{ run: AiAgentRunDTO; postUrn: string; channel: string }> {
    const caller = await this.assertAdminAccess();
    const db = createAdminClient();

    const { data: existingRun, error: runErr } = await db
      .from('ai_agent_runs')
      .select('*')
      .eq('id', runId)
      .single();
    if (runErr || !existingRun) throw new Error('LinkedIn run not found.');

    const { data: agentRow } = await db
      .from('ai_agents')
      .select('id, name, authority_level')
      .eq('id', existingRun.agent_id)
      .single();

    if (agentRow?.authority_level === 'draft_only') {
      throw new Error(
        `${agentRow.name} is set to "Draft Only". Change authority to "Approve to Execute" or "Autonomous" to publish to LinkedIn.`
      );
    }

    const draft = (editedDraft || existingRun.output_json) as LinkedInPostDraftDTO;
    const pub = await LinkedInPublisherService.publishToCompanyPage(draft);
    const nowIso = new Date().toISOString();

    const { data: updatedRun, error: updErr } = await db
      .from('ai_agent_runs')
      .update({
        title: draft.title,
        output_json: { ...draft, postUrn: pub.postUrn },
        status: 'published',
        published_entity_id: pub.postUrn,
        approved_by: caller.userId,
        approved_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', runId)
      .select('*')
      .single();

    if (updErr) throw new Error(updErr.message);
    return {
      run: { ...updatedRun, estimated_cost_usd: Number(updatedRun.estimated_cost_usd || 0) } as AiAgentRunDTO,
      postUrn: pub.postUrn,
      channel: pub.channel,
    };
  }

  /**
   * Autonomous periodic LinkedIn Company Page cycle:
   * Picks the newest un-promoted Nilathra blog article (or a timely luxury trend),
   * writes an executive LinkedIn post, and publishes to the Nilathra Company Page
   * automatically if authority_level === 'autonomous' and LinkedIn is connected.
   */
  static async runAutonomousLinkedInCycle(
    agentId: string,
    triggeredBy?: { userId: string | null; name: string }
  ): Promise<{ run: AiAgentRunDTO; publishedUrn: string | null; publishWarning?: string }> {
    const { agent, knowledgeContext } = await this.loadAgentAndVerifyBudget(agentId);
    const db = createAdminClient();

    const [allPosts, pastRunsRes] = await Promise.all([
      BlogService.getAllPublishedPosts(),
      db
        .from('ai_agent_runs')
        .select('title, output_json')
        .eq('agent_id', agentId)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const promotedSlugs = new Set<string>();
    const recentTitles: string[] = [];
    (pastRunsRes.data || []).forEach((r: any) => {
      if (r.title) recentTitles.push(r.title);
      if (r.output_json?.sourceBlogSlug) promotedSlugs.add(r.output_json.sourceBlogSlug);
    });

    // Prefer the newest published blog post not yet promoted on LinkedIn
    const unpromotedBlog = allPosts.find((p) => !promotedSlugs.has(p.slug)) || null;
    const todayStr = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

    const systemPrompt = [
      agent.persona_prompt,
      '',
      '## Knowledge Base',
      knowledgeContext || '(None)',
      '',
      agent.autopilot_focus_notes ? `## Director Focus\n${agent.autopilot_focus_notes}\n` : '',
      recentTitles.length > 0 ? `## Recently Posted LinkedIn Topics (DO NOT REPEAT)\n${recentTitles.map((t) => `- ${t}`).join('\n')}\n` : '',
      '## Output Contract',
      'Return ONLY a valid JSON object matching: { "title", "hook", "body", "hashtags": [...], "linkUrl", "linkTitle", "imageUrl", "editorNotes" }.',
    ].join('\n');

    const userPrompt = unpromotedBlog
      ? [
          `Today is ${todayStr}. Turn this newly published Nilathra Collection blog article into a high-trust executive LinkedIn Company Page post:`,
          `- Article Title: ${unpromotedBlog.title}`,
          `- URL: https://www.nilathra.com/blog/${unpromotedBlog.slug}`,
          `- Category: ${unpromotedBlog.category}`,
          `- Excerpt: ${unpromotedBlog.excerpt}`,
          `- Hero Image: ${unpromotedBlog.image}`,
          `- Key Content Snippet:\n${unpromotedBlog.content.slice(0, 2200)}`,
        ].join('\n')
      : [
          `Today is ${todayStr}. Write a timely, trend-aware executive LinkedIn Company Page post for Nilathra Collection highlighting Sri Lanka & Maldives ultra-luxury travel for family offices, private travel advisors, and GCC/European travelers.`,
          `Link to https://www.nilathra.com/custom-plan or https://www.nilathra.com/plans/ultra-vip.`,
        ].join('\n');

    const llmRes = await this.callLlm({
      provider: agent.model_provider,
      modelName: agent.model_name,
      systemPrompt,
      userPrompt,
      expectJson: true,
    });

    const parsed = extractJsonObject(llmRes.text);
    const draft: LinkedInPostDraftDTO = {
      title: String(parsed.title || unpromotedBlog?.title || 'Nilathra Executive Insight').trim(),
      hook: String(parsed.hook || '').trim(),
      body: String(parsed.body || '').trim(),
      hashtags: Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h: any) => String(h).replace(/^#/, '').trim()).filter(Boolean)
        : ['SriLankaLuxury', 'UltraLuxuryTravel', 'NilathraCollection'],
      linkUrl: String(
        parsed.linkUrl ||
          (unpromotedBlog ? `https://www.nilathra.com/blog/${unpromotedBlog.slug}` : 'https://www.nilathra.com/custom-plan')
      ).trim(),
      linkTitle: String(parsed.linkTitle || unpromotedBlog?.title || 'Nilathra Collection').trim(),
      imageUrl: String(parsed.imageUrl || unpromotedBlog?.image || '/images/hero/hatton-tea-estate.webp').trim(),
      sourceBlogSlug: unpromotedBlog?.slug || null,
      editorNotes: parsed.editorNotes ? String(parsed.editorNotes) : (unpromotedBlog ? `Promotes /blog/${unpromotedBlog.slug}` : 'Seasonal thought-leadership post.'),
      postUrn: null,
    };

    const costUsd = estimateCostUsd(agent.model_name, llmRes.promptTokens, llmRes.completionTokens);
    const nowIso = new Date().toISOString();
    const connStatus = LinkedInPublisherService.getConnectionStatus();
    const canAutoPost = agent.authority_level === 'autonomous' && connStatus.mode !== 'draft_only';

    let publishedUrn: string | null = null;
    let publishWarning: string | undefined;

    if (canAutoPost) {
      try {
        const pub = await LinkedInPublisherService.publishToCompanyPage(draft);
        publishedUrn = pub.postUrn;
        draft.postUrn = pub.postUrn;
      } catch (pubErr: any) {
        publishWarning = pubErr?.message || 'LinkedIn publish failed; saved as draft.';
      }
    } else if (agent.authority_level === 'autonomous' && connStatus.mode === 'draft_only') {
      publishWarning = 'LinkedIn Company Page credentials not configured yet — post drafted and ready to copy or publish once connected.';
    }

    const { data: runRow, error: insErr } = await db
      .from('ai_agent_runs')
      .insert({
        agent_id: agent.id,
        initiated_by: triggeredBy?.userId ?? null,
        initiated_by_name: triggeredBy?.name || 'Autonomous Weekly Scheduler',
        title: draft.title,
        brief_json: { autonomous: true, sourceBlogSlug: unpromotedBlog?.slug || null },
        messages_json: [
          {
            role: 'user',
            content: unpromotedBlog
              ? `[Auto-Pilot] Promote latest blog "${unpromotedBlog.title}" on Nilathra LinkedIn Company Page.`
              : '[Auto-Pilot] Create seasonal thought-leadership post for Nilathra LinkedIn Company Page.',
            timestamp: nowIso,
          },
          {
            role: 'assistant',
            content: publishedUrn
              ? `Published to Nilathra LinkedIn Company Page (${publishedUrn}).`
              : publishWarning || `Drafted LinkedIn post "${draft.title}" for review.`,
            timestamp: nowIso,
          },
        ],
        output_json: draft,
        status: publishedUrn ? 'published' : 'awaiting_approval',
        error_message: publishWarning || null,
        model_used: `${agent.model_provider}:${agent.model_name}`,
        prompt_tokens: llmRes.promptTokens,
        completion_tokens: llmRes.completionTokens,
        estimated_cost_usd: costUsd,
        published_entity_id: publishedUrn,
        approved_at: publishedUrn ? nowIso : null,
      })
      .select('*')
      .single();

    if (insErr) throw new Error(insErr.message);

    await db
      .from('ai_agents')
      .update({ autopilot_last_run_at: nowIso, updated_at: nowIso })
      .eq('id', agent.id);

    return {
      run: { ...runRow, estimated_cost_usd: Number(runRow.estimated_cost_usd || 0) } as AiAgentRunDTO,
      publishedUrn,
      publishWarning,
    };
  }
}
