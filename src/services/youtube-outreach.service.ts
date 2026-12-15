import { google } from 'googleapis';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';
import { createAdminClient } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';
import { UserService } from '@/services/user.service';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { AiModelProvider } from '@/types/ai-workforce.type';
import {
  YouTubeOutreachCommentDTO,
  YouTubeSearchVideoDTO,
} from '@/dtos/community-growth.dto';

export class YouTubeOutreachService {
  private static async assertAdminAccess(): Promise<void> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new Error('Unauthorized: Please sign in.');
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: YouTube Outreach is restricted to Admin users.');
    }
  }

  static getDailyLimit(): number {
    const parsed = Number(process.env.YOUTUBE_DAILY_COMMENT_LIMIT || 8);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(Math.floor(parsed), 20) : 8;
  }

  /**
   * Evenly spreads the daily comment limit across 24 hours
   * (e.g., 8 comments/day -> 1 comment every 180 minutes / 3 hours).
   */
  static getMinMinutesBetweenComments(): number {
    return Math.max(60, Math.floor((24 * 60) / this.getDailyLimit()));
  }

  static async getDailyQuotaStatus(): Promise<{
    postedLast24h: number;
    dailyLimit: number;
    remainingToday: number;
    cooldownMinutesLeft: number;
    intervalHours: number;
  }> {
    const db = createAdminClient();
    const dailyLimit = this.getDailyLimit();
    const minGapMinutes = this.getMinMinutesBetweenComments();
    const intervalHours = Math.round((minGapMinutes / 60) * 10) / 10;
    const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data, error } = await db
      .from('youtube_outreach_comments')
      .select('posted_at')
      .eq('status', 'posted')
      .gte('posted_at', since24h)
      .order('posted_at', { ascending: false });

    if (error) {
      return { postedLast24h: 0, dailyLimit, remainingToday: dailyLimit, cooldownMinutesLeft: 0, intervalHours };
    }

    const rows = data || [];
    const postedLast24h = rows.length;
    const remainingToday = Math.max(0, dailyLimit - postedLast24h);

    let cooldownMinutesLeft = 0;
    if (rows[0]?.posted_at) {
      const elapsedMs = Date.now() - new Date(rows[0].posted_at).getTime();
      const gapMs = minGapMinutes * 60 * 1000;
      if (elapsedMs < gapMs) {
        cooldownMinutesLeft = Math.ceil((gapMs - elapsedMs) / 60000);
      }
    }

    return { postedLast24h, dailyLimit, remainingToday, cooldownMinutesLeft, intervalHours };
  }

  static getConfigStatus(): { canSearch: boolean; canPost: boolean } {
    const hasOAuth = Boolean(
      process.env.GOOGLE_CLIENT_ID &&
        process.env.GOOGLE_CLIENT_SECRET &&
        process.env.YOUTUBE_REFRESH_TOKEN
    );
    const hasApiKey = Boolean(process.env.YOUTUBE_API_KEY);
    return {
      canSearch: hasOAuth || hasApiKey,
      canPost: hasOAuth,
    };
  }

  private static getOAuthYouTubeClient() {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN;
    if (!clientId || !clientSecret || !refreshToken) {
      throw new Error(
        'YouTube OAuth is not configured yet. Add YOUTUBE_REFRESH_TOKEN (with youtube.force-ssl scope) to .env.local and Vercel.'
      );
    }
    const auth = new google.auth.OAuth2(clientId, clientSecret);
    auth.setCredentials({ refresh_token: refreshToken });
    return google.youtube({ version: 'v3', auth });
  }

  private static getReadYouTubeClient() {
    if (
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.YOUTUBE_REFRESH_TOKEN
    ) {
      return { yt: this.getOAuthYouTubeClient(), apiKey: undefined as string | undefined };
    }
    if (process.env.YOUTUBE_API_KEY) {
      return { yt: google.youtube('v3'), apiKey: process.env.YOUTUBE_API_KEY };
    }
    throw new Error(
      'YouTube API is not configured yet. Set YOUTUBE_REFRESH_TOKEN (or YOUTUBE_API_KEY for search) in .env.local and Vercel.'
    );
  }

  private static async callLlmText(params: {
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
      });
      return (completion.choices[0]?.message?.content || '').trim();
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
          });
          const result = await model.generateContent(userPrompt);
          return result.response.text().trim();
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

  static readonly AUTOPILOT_QUERIES = [
    'Sri Lanka luxury travel',
    'Sri Lanka travel guide',
    'Sri Lanka itinerary',
    'Yala National Park Sri Lanka safari',
    'Ella train Sri Lanka',
    'Ceylon Tea Trails Hatton Sri Lanka',
    'Galle Fort Sri Lanka',
    'Sigiriya Sri Lanka',
    'Sri Lanka family holiday',
    'Sri Lanka honeymoon resorts',
  ];

  static async getAutoPilotStatus(): Promise<{ enabled: boolean; lastRunAt: string | null }> {
    try {
      const db = createAdminClient();
      const { data } = await db
        .from('ai_agents')
        .select('autopilot_enabled, autopilot_last_run_at')
        .eq('slug', 'community-growth')
        .maybeSingle();
      return {
        enabled: Boolean(data?.autopilot_enabled),
        lastRunAt: data?.autopilot_last_run_at || null,
      };
    } catch {
      return { enabled: false, lastRunAt: null };
    }
  }

  static async setAutoPilotEnabled(enabled: boolean): Promise<{ enabled: boolean }> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db
      .from('ai_agents')
      .update({ autopilot_enabled: enabled, updated_at: new Date().toISOString() })
      .eq('slug', 'community-growth');
    if (error) throw new Error(error.message);
    return { enabled };
  }

  /**
   * Searches real YouTube videos via YouTube Data API v3 (FREE 10,000 units/day),
   * sorted by highest view count and automatically excluding videos already drafted, posted, or dismissed.
   */
  static async searchVideos(params: {
    query: string;
    publishedWithinDays?: number;
    maxResults?: number;
    order?: 'viewCount' | 'relevance';
    skipAuthCheck?: boolean;
  }): Promise<YouTubeSearchVideoDTO[]> {
    if (!params.skipAuthCheck) {
      await this.assertAdminAccess();
    }
    const query = String(params.query || '').trim();
    if (!query) throw new Error('Enter a YouTube search query.');

    const { yt, apiKey } = this.getReadYouTubeClient();
    const maxResults = Math.min(Math.max(params.maxResults || 10, 5), 20);

    let publishedAfter: string | undefined;
    if (params.publishedWithinDays && params.publishedWithinDays > 0) {
      publishedAfter = new Date(
        Date.now() - params.publishedWithinDays * 86400000
      ).toISOString();
    }

    const searchRes = await yt.search.list({
      part: ['snippet'],
      q: query,
      type: ['video'],
      order: params.order || 'viewCount',
      maxResults,
      relevanceLanguage: 'en',
      ...(publishedAfter ? { publishedAfter } : {}),
      ...(apiKey ? { key: apiKey } : {}),
    });

    const items = searchRes.data.items || [];
    const videoIds = items
      .map((it) => it.id?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length === 0) return [];

    // Exclude already-handled (drafted, queued, posted, failed, or dismissed) videos so we NEVER comment twice
    const db = createAdminClient();
    const [{ data: existingRows }, detailsRes] = await Promise.all([
      db
        .from('youtube_outreach_comments')
        .select('video_id')
        .in('video_id', videoIds),
      yt.videos.list({
        part: ['snippet', 'statistics'],
        id: videoIds,
        ...(apiKey ? { key: apiKey } : {}),
      }),
    ]);

    const existingSet = new Set((existingRows || []).map((r: any) => r.video_id));
    const detailItems = detailsRes.data.items || [];

    return detailItems
      .filter((v) => {
        if (!v.id || existingSet.has(v.id)) return false;
        const chTitle = String(v.snippet?.channelTitle || '').toLowerCase();
        if (chTitle.includes('nilathra')) return false;
        return true;
      })
      .map((v): YouTubeSearchVideoDTO => {
        const sn = v.snippet || {};
        const thumb =
          sn.thumbnails?.medium?.url ||
          sn.thumbnails?.high?.url ||
          sn.thumbnails?.default?.url ||
          '';
        return {
          video_id: v.id!,
          video_url: `https://www.youtube.com/watch?v=${v.id}`,
          video_title: sn.title || 'Untitled Video',
          channel_title: sn.channelTitle || '',
          channel_id: sn.channelId || '',
          thumbnail_url: thumb,
          video_description: (sn.description || '').slice(0, 1200),
          published_at: sn.publishedAt || null,
          view_count: Number(v.statistics?.viewCount || 0),
          search_query: query,
        };
      })
      .sort((a, b) => b.view_count - a.view_count);
  }

  /**
   * Uses Maya to draft a genuine, helpful, zero-link luxury Sri Lanka insider comment
   * tailored to a specific YouTube video, and saves it into the approval queue.
   */
  static async draftCommentForVideo(
    video: YouTubeSearchVideoDTO,
    options?: { skipAuthCheck?: boolean }
  ): Promise<YouTubeOutreachCommentDTO> {
    if (!options?.skipAuthCheck) {
      await this.assertAdminAccess();
    }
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
        .map((k) => `### ${k.title}\n${k.content}`)
        .join('\n\n');
    }

    const systemPrompt = `${agent?.persona_prompt || 'You are Maya, Luxury Travel Community Manager at Nilathra Collection.'}

${knowledgeText ? `=== KNOWLEDGE BASE ===\n${knowledgeText}\n` : ''}
YOUTUBE COMMENT RULES (CRITICAL — PREVENT SHADOW-BANS):
1. ZERO URLs, ZERO links, ZERO phone numbers, ZERO "check out our website" or "book with us". YouTube automatically shadow-hides promotional links.
2. Write 2 to 4 crisp, warm, genuinely helpful sentences tailored to the exact YouTube video title & description below.
3. Compliment a specific detail from the video AND share 1 genuinely useful Sri Lanka luxury insider tip (e.g., seasonal microclimate timing, quieter boutique alternative, early-morning safari/train tip, or hidden estate gem).
4. Sound like a gracious, knowledgeable Sri Lankan luxury hospitality insider commenting from the official Nilathra Collection channel so curious viewers naturally click the channel profile.
5. Return ONLY the plain-text comment (no quotes around it, no markdown, no labels).`;

    const userPrompt = `Draft a thoughtful YouTube comment for this video:
Video Title: ${video.video_title}
Channel: ${video.channel_title}
Search Topic: ${video.search_query}
Description:
${video.video_description || '(No description provided)'}`;

    const commentText = await this.callLlmText({
      provider: ((agent?.model_provider || 'gemini') as AiModelProvider),
      modelName: agent?.model_name || 'gemini-2.5-flash',
      systemPrompt,
      userPrompt,
    });

    const cleaned = commentText.replace(/^["']|["']$/g, '').trim();

    const { data: saved, error } = await db
      .from('youtube_outreach_comments')
      .upsert(
        {
          video_id: video.video_id,
          video_url: video.video_url,
          video_title: video.video_title,
          channel_title: video.channel_title,
          channel_id: video.channel_id,
          thumbnail_url: video.thumbnail_url,
          video_description: video.video_description,
          published_at: video.published_at,
          view_count: video.view_count,
          search_query: video.search_query,
          draft_comment: cleaned,
          status: 'draft',
          error_message: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'video_id' }
      )
      .select('*')
      .single();

    if (error) {
      if (error.code === '42P01') {
        throw new Error('Please run data/migrations/create_youtube_outreach.sql in Supabase first.');
      }
      throw new Error(error.message);
    }

    return saved as YouTubeOutreachCommentDTO;
  }

  static async listComments(limit = 50): Promise<YouTubeOutreachCommentDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('youtube_outreach_comments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      if (error.code === '42P01') return [];
      throw new Error(error.message);
    }

    return (data || []) as YouTubeOutreachCommentDTO[];
  }

  static async dismissVideo(video: YouTubeSearchVideoDTO): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('youtube_outreach_comments').upsert(
      {
        video_id: video.video_id,
        video_url: video.video_url,
        video_title: video.video_title,
        channel_title: video.channel_title,
        channel_id: video.channel_id,
        thumbnail_url: video.thumbnail_url,
        video_description: video.video_description,
        published_at: video.published_at,
        view_count: video.view_count,
        search_query: video.search_query,
        draft_comment: '',
        status: 'dismissed',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'video_id' }
    );
    if (error) throw new Error(error.message);
  }

  static async updateDraftComment(id: string, draftComment: string): Promise<YouTubeOutreachCommentDTO> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('youtube_outreach_comments')
      .update({
        draft_comment: draftComment.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as YouTubeOutreachCommentDTO;
  }

  static async dismissComment(id: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db
      .from('youtube_outreach_comments')
      .update({ status: 'dismissed', updated_at: new Date().toISOString() })
      .eq('id', id);
    if (error) throw new Error(error.message);
  }

  /**
   * Internal helper to publish a single comment row to YouTube Data API v3.
   */
  private static async publishRowToYouTube(
    row: any,
    textToPost: string
  ): Promise<YouTubeOutreachCommentDTO> {
    const db = createAdminClient();
    const yt = this.getOAuthYouTubeClient();

    try {
      const res = await yt.commentThreads.insert({
        part: ['snippet'],
        requestBody: {
          snippet: {
            videoId: row.video_id,
            topLevelComment: {
              snippet: {
                textOriginal: textToPost,
              },
            },
          },
        },
      });

      const postedId = res.data.id || null;
      const nowIso = new Date().toISOString();

      const { data: updated, error: updErr } = await db
        .from('youtube_outreach_comments')
        .update({
          draft_comment: textToPost,
          status: 'posted',
          posted_comment_id: postedId,
          posted_at: nowIso,
          error_message: null,
          updated_at: nowIso,
        })
        .eq('id', row.id)
        .select('*')
        .single();

      if (updErr) throw new Error(updErr.message);
      return updated as YouTubeOutreachCommentDTO;
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err?.message || 'Failed to post YouTube comment.';
      await db
        .from('youtube_outreach_comments')
        .update({
          draft_comment: textToPost,
          status: 'failed',
          error_message: msg,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      throw new Error(msg);
    }
  }

  /**
   * Approves a comment: posts immediately if within safe daily quota & cooldown,
   * otherwise queues it (status = 'queued') for automatic scheduled drip-posting
   * so the user never has to wait between approvals.
   */
  static async approveAndPostComment(
    id: string,
    editedComment?: string
  ): Promise<{ comment: YouTubeOutreachCommentDTO; outcome: 'posted_now' | 'queued' }> {
    await this.assertAdminAccess();
    const db = createAdminClient();

    const { data: row, error: fetchErr } = await db
      .from('youtube_outreach_comments')
      .select('*')
      .eq('id', id)
      .single();
    if (fetchErr || !row) throw new Error('YouTube comment draft not found.');

    const textToPost = (editedComment !== undefined ? editedComment : row.draft_comment || '').trim();
    if (!textToPost) throw new Error('Comment text cannot be empty.');

    const quota = await this.getDailyQuotaStatus();
    if (quota.remainingToday > 0 && quota.cooldownMinutesLeft === 0) {
      const posted = await this.publishRowToYouTube(row, textToPost);
      return { comment: posted, outcome: 'posted_now' };
    }

    // Within 5-min cooldown or daily cap reached -> queue for automatic scheduled drip-posting!
    const { data: queued, error: qErr } = await db
      .from('youtube_outreach_comments')
      .update({
        draft_comment: textToPost,
        status: 'queued',
        error_message: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (qErr) throw new Error(qErr.message);
    return { comment: queued as YouTubeOutreachCommentDTO, outcome: 'queued' };
  }

  /**
   * Autonomous YouTube Scout -> Draft -> Publish cycle:
   * Searches high-view Sri Lanka travel videos not yet in youtube_outreach_comments,
   * picks the highest-viewed video, drafts a zero-link Maya comment, and posts it live.
   * Strictly obeys the 8/24h cap & 3-hour pacing interval and NEVER comments on the same video twice.
   */
  static async runAutoPilotSingleCycle(options?: {
    skipAuthCheck?: boolean;
    ignoreCooldown?: boolean;
  }): Promise<{
    posted: boolean;
    reason?: string;
    videoId?: string;
    videoTitle?: string;
    viewCount?: number;
    postedCommentId?: string | null;
  }> {
    if (!options?.skipAuthCheck) {
      await this.assertAdminAccess();
    }
    if (!this.getConfigStatus().canPost) {
      return { posted: false, reason: 'YouTube OAuth not configured' };
    }

    const quota = await this.getDailyQuotaStatus();
    if (quota.remainingToday <= 0) {
      return { posted: false, reason: `Daily safe limit reached (${quota.postedLast24h}/${quota.dailyLimit})` };
    }
    if (!options?.ignoreCooldown && quota.cooldownMinutesLeft > 0) {
      return { posted: false, reason: `3-hour pacing cooldown active (${quota.cooldownMinutesLeft}m left)` };
    }

    // Rotate starting query by day + hour so Maya explores diverse Sri Lanka luxury niches
    const slot = Math.floor(Date.now() / (3 * 60 * 60 * 1000)) % this.AUTOPILOT_QUERIES.length;
    const queriesToTry = [
      this.AUTOPILOT_QUERIES[slot],
      this.AUTOPILOT_QUERIES[(slot + 1) % this.AUTOPILOT_QUERIES.length],
      this.AUTOPILOT_QUERIES[(slot + 2) % this.AUTOPILOT_QUERIES.length],
    ];

    let candidates: YouTubeSearchVideoDTO[] = [];
    for (const q of queriesToTry) {
      const found = await this.searchVideos({
        query: q,
        publishedWithinDays: 180,
        maxResults: 15,
        order: 'viewCount',
        skipAuthCheck: true,
      }).catch(() => []);
      if (found.length > 0) {
        candidates = candidates.concat(found);
      }
      if (candidates.some((c) => c.view_count >= 5000)) break;
    }

    // Fallback to wider 1-year window if all 6-month videos were already covered
    if (candidates.length === 0) {
      candidates = await this.searchVideos({
        query: queriesToTry[0],
        publishedWithinDays: 365,
        maxResults: 20,
        order: 'viewCount',
        skipAuthCheck: true,
      }).catch(() => []);
    }

    if (candidates.length === 0) {
      return { posted: false, reason: 'No new unvisited high-view YouTube videos found' };
    }

    // Dedupe batch & pick highest view count (preferring >= 1,000 views)
    const uniqueById = new Map<string, YouTubeSearchVideoDTO>();
    for (const c of candidates) {
      if (!uniqueById.has(c.video_id)) uniqueById.set(c.video_id, c);
    }
    const sorted = Array.from(uniqueById.values()).sort((a, b) => b.view_count - a.view_count);
    const topVideo = sorted.find((v) => v.view_count >= 1000) || sorted[0];

    // Final hard DB guard: verify this video_id has NEVER been commented/queued/dismissed
    const db = createAdminClient();
    const { data: dup } = await db
      .from('youtube_outreach_comments')
      .select('id')
      .eq('video_id', topVideo.video_id)
      .maybeSingle();
    if (dup) {
      return { posted: false, reason: 'Selected video already exists in outreach history' };
    }

    const drafted = await this.draftCommentForVideo(topVideo, { skipAuthCheck: true });
    const posted = await this.publishRowToYouTube(drafted, drafted.draft_comment);

    await db
      .from('ai_agents')
      .update({ autopilot_last_run_at: new Date().toISOString() })
      .eq('slug', 'community-growth');

    return {
      posted: true,
      videoId: posted.video_id,
      videoTitle: posted.video_title,
      viewCount: posted.view_count,
      postedCommentId: posted.posted_comment_id,
    };
  }

  /**
   * Cron worker: safely drip-posts AT MOST ONE comment per run,
   * strictly obeying the 8/24h daily limit and 3-hour pacing gap.
   * Priority 1: manually approved 'queued' comments.
   * Priority 2: if Maya's YouTube Auto-Pilot is ON, auto-scouts a high-view unvisited video,
   *             drafts a zero-link Maya comment, and publishes it live.
   */
  static async processNextQueuedComment(): Promise<{
    posted: boolean;
    mode?: 'queued' | 'autopilot';
    reason?: string;
    videoId?: string;
    videoTitle?: string;
    viewCount?: number;
    postedCommentId?: string | null;
  }> {
    if (!this.getConfigStatus().canPost) {
      return { posted: false, reason: 'YouTube OAuth not configured' };
    }

    const quota = await this.getDailyQuotaStatus();
    if (quota.remainingToday <= 0) {
      return { posted: false, reason: `Daily safe limit reached (${quota.postedLast24h}/${quota.dailyLimit})` };
    }
    if (quota.cooldownMinutesLeft > 0) {
      return { posted: false, reason: `Cooldown active (${quota.cooldownMinutesLeft}m left)` };
    }

    const db = createAdminClient();
    const { data: nextRow, error } = await db
      .from('youtube_outreach_comments')
      .select('*')
      .eq('status', 'queued')
      .order('updated_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!error && nextRow) {
      const text = String(nextRow.draft_comment || '').trim();
      if (!text) {
        await db.from('youtube_outreach_comments').update({ status: 'failed', error_message: 'Empty comment text' }).eq('id', nextRow.id);
        return { posted: false, reason: 'Empty comment text' };
      }
      const posted = await this.publishRowToYouTube(nextRow, text);
      return {
        posted: true,
        mode: 'queued',
        videoId: posted.video_id,
        videoTitle: posted.video_title,
        viewCount: posted.view_count,
        postedCommentId: posted.posted_comment_id,
      };
    }

    // No manual queued comments -> check if YouTube Auto-Pilot is enabled on Maya
    const ap = await this.getAutoPilotStatus();
    if (!ap.enabled) {
      return { posted: false, reason: 'No queued comments and YouTube Auto-Pilot is OFF' };
    }

    const autoRes = await this.runAutoPilotSingleCycle({ skipAuthCheck: true });
    return { ...autoRes, mode: 'autopilot' };
  }
}
