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

  /**
   * Searches real YouTube videos via YouTube Data API v3 (FREE 10,000 units/day),
   * automatically excluding videos already drafted, posted, or dismissed.
   */
  static async searchVideos(params: {
    query: string;
    publishedWithinDays?: number;
    maxResults?: number;
  }): Promise<YouTubeSearchVideoDTO[]> {
    await this.assertAdminAccess();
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
      order: 'relevance',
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

    // Exclude already-handled (drafted, posted, or dismissed) videos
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
      .filter((v) => v.id && !existingSet.has(v.id))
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
      });
  }

  /**
   * Uses Maya to draft a genuine, helpful, zero-link luxury Sri Lanka insider comment
   * tailored to a specific YouTube video, and saves it into the approval queue.
   */
  static async draftCommentForVideo(
    video: YouTubeSearchVideoDTO
  ): Promise<YouTubeOutreachCommentDTO> {
    await this.assertAdminAccess();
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
   * Posts the approved comment directly to YouTube via YouTube Data API v3 (commentThreads.insert).
   */
  static async approveAndPostComment(
    id: string,
    editedComment?: string
  ): Promise<YouTubeOutreachCommentDTO> {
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
        .eq('id', id)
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
        .eq('id', id);
      throw new Error(msg);
    }
  }
}
