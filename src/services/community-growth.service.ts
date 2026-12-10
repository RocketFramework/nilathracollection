import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createAdminClient } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';
import { UserService } from '@/services/user.service';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { AiModelProvider } from '@/types/ai-workforce.type';
import {
  CommunityJoinStatus,
  CommunityLinkRule,
  CommunityMarketRegion,
  CommunityPlatformType,
  CommunityPostStatus,
  GenerateSharePackInputDTO,
  SaveSocialCommunityTargetDTO,
  ScoutedCommunitySuggestionDTO,
  SocialCommunityPostDTO,
  SocialCommunityTargetDTO,
} from '@/dtos/community-growth.dto';

function extractJsonObject(raw: string): any {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1) {
    throw new Error('AI response did not contain a valid JSON object.');
  }
  return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
}

function slugifyTag(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function buildUtmUrl(baseUrl: string, targetName: string, sourceTitle: string): string {
  const clean = String(baseUrl || '').trim();
  if (!clean || !/^https?:\/\//i.test(clean)) return '';
  try {
    const u = new URL(clean);
    u.searchParams.set('utm_source', 'fb_community');
    u.searchParams.set('utm_medium', 'organic_group');
    u.searchParams.set('utm_campaign', slugifyTag(sourceTitle) || 'nilathra_share');
    u.searchParams.set('utm_content', slugifyTag(targetName) || 'group');
    return u.toString();
  } catch {
    return clean;
  }
}

export class CommunityGrowthService {
  private static async assertAdminAccess(): Promise<{ userId: string }> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized: Please sign in.');
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: Community Growth Manager is restricted to Admin users.');
    }
    return { userId: user.id };
  }

  private static async callLlm(params: {
    provider: AiModelProvider;
    modelName: string;
    systemPrompt: string;
    userPrompt: string;
  }): Promise<string> {
    const { provider, modelName, systemPrompt, userPrompt } = params;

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

    if (provider === 'openai') {
      return await callOpenAi(modelName || 'gpt-4o');
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      if (process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY) {
        return await callOpenAi('gpt-4o-mini');
      }
      throw new Error('Gemini API key is not configured.');
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const primary = modelName || 'gemini-2.5-flash';
    const candidates = Array.from(new Set([primary, 'gemini-2.5-flash-lite']));

    const isFallbackEligible = (err: any) => {
      const msg = String(err?.message || err || '');
      return (
        msg.includes('503') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('Service Unavailable') ||
        msg.includes('high demand') ||
        msg.includes('overloaded') ||
        msg.includes('RESOURCE_EXHAUSTED')
      );
    };

    let lastError: any = null;
    for (const candidate of candidates) {
      const maxAttempts = candidate === primary ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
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
          if (!isFallbackEligible(err)) throw err;
          if (String(err?.message || '').includes('404')) break;
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 1200));
          }
        }
      }
    }

    if (process.env.OPENAI_API_KEY || process.env.NEXT_PUBLIC_OPENAI_API_KEY) {
      return await callOpenAi('gpt-4o-mini');
    }
    throw lastError || new Error('All AI models are temporarily unavailable.');
  }

  private static async loadAgentAndKnowledge(): Promise<{
    provider: AiModelProvider;
    modelName: string;
    personaPrompt: string;
    knowledgeText: string;
  }> {
    const db = createAdminClient();
    const { data: agent } = await db
      .from('ai_agents')
      .select('id, model_provider, model_name, persona_prompt')
      .eq('slug', 'community-growth')
      .maybeSingle();

    let knowledgeText = '';
    if (agent?.id) {
      const entries = await AiWorkforceService.listKnowledge(agent.id).catch(() => []);
      knowledgeText = entries
        .filter((k) => k.is_active)
        .map((k) => `### ${k.title} (${k.category})\n${k.content}`)
        .join('\n\n');
    }

    return {
      provider: ((agent?.model_provider || 'gemini') as AiModelProvider),
      modelName: agent?.model_name || 'gemini-2.5-flash',
      personaPrompt:
        agent?.persona_prompt ||
        'You are Maya, Luxury Travel Community & Lead Growth Manager at Nilathra Collection (https://www.nilathra.com | WhatsApp: +94 77 727 8282). Write warm, insider, anti-spam luxury travel community posts.',
      knowledgeText,
    };
  }

  static async listTargets(): Promise<SocialCommunityTargetDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('social_community_targets')
      .select('*')
      .order('join_status', { ascending: true })
      .order('leads_generated', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      if (error.code === '42P01') {
        throw new Error('Community Growth tables not migrated yet. Please run data/migrations/create_community_growth_agent.sql in Supabase.');
      }
      throw new Error(error.message);
    }

    return (data || []) as SocialCommunityTargetDTO[];
  }

  static async saveTarget(dto: SaveSocialCommunityTargetDTO): Promise<SocialCommunityTargetDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const name = String(dto.name || '').trim();
    const url = String(dto.url || '').trim();
    if (!name) throw new Error('Group or Page name is required.');
    if (!url) throw new Error('Facebook URL is required.');

    const payload = {
      name,
      url,
      platform_type: dto.platform_type || 'fb_group',
      market_region: dto.market_region || 'international',
      country_or_hub: String(dto.country_or_hub || '').trim(),
      audience_persona: String(dto.audience_persona || 'Luxury Travel Enthusiasts').trim(),
      link_rule: dto.link_rule || 'links_in_comments',
      join_status: dto.join_status || 'joined',
      member_count_est: String(dto.member_count_est || '').trim(),
      discovery_reason: String(dto.discovery_reason || '').trim(),
      join_answer_suggestion: String(dto.join_answer_suggestion || '').trim(),
      notes: String(dto.notes || '').trim(),
      updated_at: new Date().toISOString(),
    };

    if (dto.id) {
      const { data, error } = await db
        .from('social_community_targets')
        .update(payload)
        .eq('id', dto.id)
        .select('*')
        .single();
      if (error) throw new Error(error.message);
      return data as SocialCommunityTargetDTO;
    }

    const { data, error } = await db
      .from('social_community_targets')
      .insert(payload)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as SocialCommunityTargetDTO;
  }

  static async updateTargetJoinStatus(id: string, joinStatus: CommunityJoinStatus): Promise<SocialCommunityTargetDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('social_community_targets')
      .update({ join_status: joinStatus, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as SocialCommunityTargetDTO;
  }

  static async deleteTarget(id: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('social_community_targets').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  static async listPosts(limit = 40): Promise<SocialCommunityPostDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('social_community_posts')
      .select('*, social_community_targets(name, url, platform_type, market_region, link_rule, audience_persona)')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (error.code === '42P01') return [];
      throw new Error(error.message);
    }

    return (data || []).map((row: any): SocialCommunityPostDTO => {
      const t = row.social_community_targets || {};
      return {
        id: row.id,
        target_id: row.target_id,
        target_name: t.name || 'Community',
        target_url: t.url || '',
        target_platform_type: t.platform_type || 'fb_group',
        target_market_region: t.market_region || 'international',
        target_link_rule: t.link_rule || 'links_in_comments',
        target_audience_persona: t.audience_persona || '',
        source_type: row.source_type,
        source_title: row.source_title,
        source_url: row.source_url || '',
        source_image_url: row.source_image_url || '',
        main_post_text: row.main_post_text,
        first_comment_text: row.first_comment_text || '',
        utm_url: row.utm_url || '',
        call_to_action_type: row.call_to_action_type || 'comment_trigger',
        status: row.status,
        shared_at: row.shared_at || null,
        leads_count: Number(row.leads_count || 0),
        notes: row.notes || '',
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  }

  /**
   * AI Community Scout: recommends high-value local & international Facebook Groups & Pages
   * tailored to Nilathra Collection's luxury traveler profile, with ready-to-click Facebook search URLs
   * and membership-question answers.
   */
  static async scoutNewCommunities(params: {
    marketFocus: string;
    region: CommunityMarketRegion | 'both';
    platformType: CommunityPlatformType | 'both';
  }): Promise<ScoutedCommunitySuggestionDTO[]> {
    await this.assertAdminAccess();
    const [{ provider, modelName, personaPrompt, knowledgeText }, existingTargets] = await Promise.all([
      this.loadAgentAndKnowledge(),
      this.listTargets().catch(() => []),
    ]);

    const existingNames = existingTargets
      .map((t) => `- ${t.name} [${t.join_status}] (${t.country_or_hub || t.market_region})`)
      .join('\n');

    const normalizeKey = (s: string) =>
      String(s || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();

    const blockedNameKeys = new Set(existingTargets.map((t) => normalizeKey(t.name)).filter(Boolean));
    const blockedUrls = new Set(existingTargets.map((t) => String(t.url || '').trim().toLowerCase()).filter(Boolean));

    const systemPrompt = `${personaPrompt}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}
You are scouting NEW high-value Facebook Groups and/or Pages for Nilathra Collection to join and engage in organically to generate UHNW & luxury Sri Lanka travel leads.

Return a single valid JSON object:
{
  "suggestions": [
    {
      "name": "Specific realistic Facebook Group or Page name/category to target (e.g. 'Luxury Travel Advisors & Enthusiasts' or 'Dubai Expats Travel & Holidays')",
      "search_query": "Exact 2-5 word Facebook search query that reliably finds this group or page",
      "platform_type": "fb_group" | "fb_page",
      "market_region": "local" | "international",
      "country_or_hub": "e.g. Dubai / UAE, UK, India (Mumbai/Delhi), Europe, Singapore, USA, or Sri Lanka (Colombo / Diaspora)",
      "audience_persona": "Concise persona label (e.g. 'Dubai Luxury Families', 'UK Winter-Sun Travelers', '5-Star Hotel Enthusiasts')",
      "recommended_link_rule": "no_links" | "links_in_comments" | "promo_allowed",
      "why_it_fits_nilathra": "1-2 sentences explaining why high-net-worth Sri Lanka leads hang out here",
      "join_answer_suggestion": "Warm, non-spammy 1-2 sentence answer to paste into Facebook's 'Why do you want to join?' membership prompt (focus on sharing authentic Sri Lanka insider tips, NEVER sounding like a spammer)",
      "content_angle_tip": "1 crisp sentence on the best topic/angle that gets high engagement in this specific community"
    }
  ]
}`;

    const userPrompt = `Scout 8 brand-new, high-potential Facebook communities for Nilathra Collection.
Target Market / Theme: ${params.marketFocus || 'Luxury Sri Lanka Travel, UHNW Families & Honeymoons'}
Region Preference: ${params.region === 'both' ? 'Mix of International (Dubai/UK/Europe/India/Singapore) and Local (Sri Lanka / Diaspora)' : params.region}
Platform Preference: ${params.platformType === 'both' ? 'Mostly Facebook Groups (6) + 2 complementary Facebook Pages' : params.platformType}

EXCLUSION LIST — Already in our directory OR previously marked Not Useful/Dismissed (NEVER repeat or suggest close variations of any of these):
${existingNames || 'None yet.'}

Return 8 fresh, diverse, high-converting community recommendations as valid JSON.`;

    const raw = await this.callLlm({ provider, modelName, systemPrompt, userPrompt });
    const parsed = extractJsonObject(raw);
    const list = Array.isArray(parsed.suggestions) ? parsed.suggestions : [];

    const seenInBatch = new Set<string>();
    const results: ScoutedCommunitySuggestionDTO[] = [];

    for (const s of list) {
      const pType: CommunityPlatformType = s.platform_type === 'fb_page' ? 'fb_page' : 'fb_group';
      const query = String(s.search_query || s.name || 'Luxury Travel Sri Lanka').trim();
      const name = String(s.name || query).trim();
      const nameKey = normalizeKey(name);
      const searchBase =
        pType === 'fb_page'
          ? 'https://www.facebook.com/search/pages/?q='
          : 'https://www.facebook.com/search/groups/?q=';
      const searchUrl = `${searchBase}${encodeURIComponent(query)}`;

      // Hard code-level dedup against existing, dismissed, and duplicate batch items
      if (!nameKey || seenInBatch.has(nameKey)) continue;
      if (blockedNameKeys.has(nameKey) || blockedUrls.has(searchUrl.toLowerCase())) continue;
      seenInBatch.add(nameKey);

      results.push({
        name,
        search_query: query,
        facebook_search_url: searchUrl,
        platform_type: pType,
        market_region: s.market_region === 'local' ? 'local' : 'international',
        country_or_hub: String(s.country_or_hub || '').trim(),
        audience_persona: String(s.audience_persona || 'Luxury Travel Enthusiasts').trim(),
        recommended_link_rule: (['no_links', 'links_in_comments', 'promo_allowed'].includes(s.recommended_link_rule)
          ? s.recommended_link_rule
          : 'no_links') as CommunityLinkRule,
        why_it_fits_nilathra: String(s.why_it_fits_nilathra || '').trim(),
        join_answer_suggestion: String(s.join_answer_suggestion || '').trim(),
        content_angle_tip: String(s.content_angle_tip || '').trim(),
      });
      if (results.length >= 6) break;
    }

    return results;
  }

  /**
   * Generates a unique, persona-tailored Group Share Pack (Main Post + First Comment)
   * for each selected target group/page, respecting its link_rule and saving drafts to DB.
   */
  static async generateSharePack(input: GenerateSharePackInputDTO): Promise<SocialCommunityPostDTO[]> {
    await this.assertAdminAccess();
    if (!input.targetIds || input.targetIds.length === 0) {
      throw new Error('Select at least one target group or page.');
    }
    if (!input.sourceTitle?.trim() || !input.sourceContent?.trim()) {
      throw new Error('Source title and content are required to generate a Share Pack.');
    }

    const db = createAdminClient();
    const [{ provider, modelName, personaPrompt, knowledgeText }, targetsRes] = await Promise.all([
      this.loadAgentAndKnowledge(),
      db.from('social_community_targets').select('*').in('id', input.targetIds),
    ]);

    if (targetsRes.error) throw new Error(targetsRes.error.message);
    const targets = (targetsRes.data || []) as SocialCommunityTargetDTO[];
    if (targets.length === 0) throw new Error('No matching target groups found.');

    const targetBriefs = targets.map((t) => {
      const utmUrl = input.sourceUrl ? buildUtmUrl(input.sourceUrl, t.name, input.sourceTitle) : '';
      return {
        target_id: t.id,
        name: t.name,
        platform_type: t.platform_type,
        market_region: t.market_region,
        country_or_hub: t.country_or_hub,
        audience_persona: t.audience_persona,
        link_rule: t.link_rule,
        notes: t.notes,
        utm_url: utmUrl,
      };
    });

    const systemPrompt = `${personaPrompt}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}
You are generating a Facebook Community Share Pack for Nilathra Collection.
CRITICAL RULES:
1. Generate ONE unique entry per target_id provided. NEVER repeat the same opening sentence or structure across two targets.
2. "main_post_text":
   - MUST contain ZERO URLs / links (never include http, www, or nilathra.com in main_post_text).
   - Write like a genuine, well-traveled luxury insider sharing a captivating story or practical Sri Lanka tip (100-180 words, crisp short paragraphs, tasteful minimal emojis at most 1-2).
   - Tailor the hook specifically to that group's audience_persona and country_or_hub (e.g. mention 4.5h direct flight for Dubai expats, winter sun for UK/Europe, boutique privacy for luxury hotel groups).
   - End with an open, genuine question that invites comments.
3. "first_comment_text":
   - If link_rule is "no_links": DO NOT include any URL. Write a warm, helpful follow-up comment offering to share a private checklist/shortlist via comment or DM if anyone is planning.
   - If link_rule is "links_in_comments": Include the exact provided utm_url (if non-empty) framed gently as an optional deeper guide, plus a subtle note that anyone planning can ask questions below.
   - If link_rule is "promo_allowed": Include a refined Nilathra Collection concierge invitation, the exact provided utm_url (if non-empty), and WhatsApp Concierge link https://wa.me/94777278282.

Return a single valid JSON object:
{
  "posts": [
    {
      "target_id": "exact UUID from input",
      "main_post_text": "Value-first native post with zero links",
      "first_comment_text": "Tailored first comment obeying link_rule",
      "call_to_action_type": "comment_trigger" | "utm_guide_comment" | "whatsapp_concierge"
    }
  ]
}`;

    const userPrompt = `=== SOURCE CONTENT TO ADAPT ===
Source Type: ${input.sourceType}
Title: ${input.sourceTitle}
Canonical URL: ${input.sourceUrl || 'None (use WhatsApp/DM funnel)'}
${input.extraAngle ? `Special Angle / Campaign Note: ${input.extraAngle}\n` : ''}
Content:
${input.sourceContent.slice(0, 4000)}

=== TARGET COMMUNITIES (${targetBriefs.length}) ===
${JSON.stringify(targetBriefs, null, 2)}

Generate the tailored, non-duplicate Share Pack JSON now.`;

    const raw = await this.callLlm({ provider, modelName, systemPrompt, userPrompt });
    const parsed = extractJsonObject(raw);
    const generated = Array.isArray(parsed.posts) ? parsed.posts : [];

    const targetMap = new Map(targets.map((t) => [t.id, t]));
    const utmMap = new Map(targetBriefs.map((tb) => [tb.target_id, tb.utm_url]));

    const rowsToInsert = generated
      .filter((g: any) => g?.target_id && targetMap.has(g.target_id) && g?.main_post_text)
      .map((g: any) => ({
        target_id: g.target_id,
        source_type: input.sourceType,
        source_title: input.sourceTitle.trim(),
        source_url: input.sourceUrl || '',
        source_image_url: input.sourceImageUrl || '',
        main_post_text: String(g.main_post_text).trim(),
        first_comment_text: String(g.first_comment_text || '').trim(),
        utm_url: utmMap.get(g.target_id) || '',
        call_to_action_type: String(g.call_to_action_type || 'comment_trigger'),
        status: 'draft',
      }));

    if (rowsToInsert.length === 0) {
      throw new Error('AI did not return valid posts for the selected targets. Please try again.');
    }

    const { data: inserted, error: insErr } = await db
      .from('social_community_posts')
      .insert(rowsToInsert)
      .select('*, social_community_targets(name, url, platform_type, market_region, link_rule, audience_persona)');

    if (insErr) throw new Error(insErr.message);

    return (inserted || []).map((row: any): SocialCommunityPostDTO => {
      const t = row.social_community_targets || {};
      return {
        id: row.id,
        target_id: row.target_id,
        target_name: t.name || 'Community',
        target_url: t.url || '',
        target_platform_type: t.platform_type || 'fb_group',
        target_market_region: t.market_region || 'international',
        target_link_rule: t.link_rule || 'links_in_comments',
        target_audience_persona: t.audience_persona || '',
        source_type: row.source_type,
        source_title: row.source_title,
        source_url: row.source_url || '',
        source_image_url: row.source_image_url || '',
        main_post_text: row.main_post_text,
        first_comment_text: row.first_comment_text || '',
        utm_url: row.utm_url || '',
        call_to_action_type: row.call_to_action_type || 'comment_trigger',
        status: row.status,
        shared_at: row.shared_at || null,
        leads_count: Number(row.leads_count || 0),
        notes: row.notes || '',
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    });
  }

  static async markPostShared(postId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const nowIso = new Date().toISOString();

    const { data: post, error: fetchErr } = await db
      .from('social_community_posts')
      .select('id, target_id, status')
      .eq('id', postId)
      .single();
    if (fetchErr || !post) throw new Error('Share pack post not found.');

    const { error: updErr } = await db
      .from('social_community_posts')
      .update({ status: 'shared', shared_at: nowIso, updated_at: nowIso })
      .eq('id', postId);
    if (updErr) throw new Error(updErr.message);

    if (post.status !== 'shared') {
      const { data: target } = await db
        .from('social_community_targets')
        .select('posts_count')
        .eq('id', post.target_id)
        .single();
      await db
        .from('social_community_targets')
        .update({
          last_posted_at: nowIso,
          posts_count: Number(target?.posts_count || 0) + 1,
          updated_at: nowIso,
        })
        .eq('id', post.target_id);
    }
  }

  static async updatePostStatus(postId: string, status: CommunityPostStatus): Promise<void> {
    if (status === 'shared') {
      await this.markPostShared(postId);
      return;
    }
    await this.assertAdminAccess();
    const db = createAdminClient();
    const nowIso = new Date().toISOString();
    const { error } = await db
      .from('social_community_posts')
      .update({
        status,
        ...(status === 'pending_admin' ? { shared_at: nowIso } : {}),
        updated_at: nowIso,
      })
      .eq('id', postId);
    if (error) throw new Error(error.message);
  }

  static async recordLeadOnPost(postId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const nowIso = new Date().toISOString();

    const { data: post, error: fetchErr } = await db
      .from('social_community_posts')
      .select('id, target_id, leads_count')
      .eq('id', postId)
      .single();
    if (fetchErr || !post) throw new Error('Post not found.');

    await db
      .from('social_community_posts')
      .update({ leads_count: Number(post.leads_count || 0) + 1, updated_at: nowIso })
      .eq('id', postId);

    const { data: target } = await db
      .from('social_community_targets')
      .select('leads_generated')
      .eq('id', post.target_id)
      .single();
    await db
      .from('social_community_targets')
      .update({
        leads_generated: Number(target?.leads_generated || 0) + 1,
        updated_at: nowIso,
      })
      .eq('id', post.target_id);
  }

  static async deletePost(postId: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('social_community_posts').delete().eq('id', postId);
    if (error) throw new Error(error.message);
  }
}
