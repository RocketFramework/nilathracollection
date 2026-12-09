import { createAdminClient } from '@/utils/supabase/admin';

export interface FacebookPagePostDTO {
  id: string;
  message: string;
  imageUrl: string | null;
  createdTime: string;
  permalinkUrl: string | null;
  alreadyConvertedSlug: string | null;
}

/**
 * Fetches recent posts from the Nilathra Collection Facebook Page via Meta Graph API
 * so an Admin can choose exactly which Facebook post Aria converts into a blog article.
 *
 * Required env vars:
 * - FACEBOOK_PAGE_ID
 * - FACEBOOK_PAGE_ACCESS_TOKEN (Page Access Token with pages_read_engagement / pages_read_user_content)
 */
export class FacebookPageService {
  static isConfigured(): boolean {
    return Boolean(
      process.env.FACEBOOK_PAGE_ID?.trim() &&
        process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()
    );
  }

  static async listRecentPagePosts(limit = 15): Promise<FacebookPagePostDTO[]> {
    const pageId = process.env.FACEBOOK_PAGE_ID?.trim();
    const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();

    if (!pageId || !token) {
      throw new Error(
        'Facebook Page is not configured yet. Add FACEBOOK_PAGE_ID and FACEBOOK_PAGE_ACCESS_TOKEN to your .env.local and Vercel Environment Variables.'
      );
    }

    const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts`);
    url.searchParams.set('fields', 'id,message,full_picture,created_time,permalink_url,attachments{media{image{src}}}');
    url.searchParams.set('limit', String(Math.min(Math.max(1, limit), 30)));
    url.searchParams.set('access_token', token);

    const res = await fetch(url.toString(), { cache: 'no-store' });
    const json = await res.json();

    if (!res.ok) {
      console.error('Facebook Page Graph API error:', json);
      throw new Error(json?.error?.message || `Facebook Graph API error (${res.status})`);
    }

    const rawPosts = Array.isArray(json?.data) ? json.data : [];
    if (rawPosts.length === 0) return [];

    // Check which posts were already converted to blogs by Aria
    const convertedMap = new Map<string, string>();
    try {
      const db = createAdminClient();
      const { data: runs } = await db
        .from('ai_agent_runs')
        .select('brief_json, published_entity_id, status')
        .contains('brief_json', { source: 'facebook_page' })
        .order('created_at', { ascending: false })
        .limit(100);

      (runs || []).forEach((r: any) => {
        const fbId = r?.brief_json?.facebookPostId;
        if (fbId && !convertedMap.has(fbId)) {
          convertedMap.set(fbId, r.published_entity_id || r.status || 'draft');
        }
      });
    } catch {
      // non-fatal
    }

    return rawPosts
      .filter((p: any) => p?.id && (p?.message || p?.full_picture || p?.attachments?.data?.[0]?.media?.image?.src))
      .map((p: any): FacebookPagePostDTO => {
        const fallbackImg = p?.attachments?.data?.[0]?.media?.image?.src || null;
        return {
          id: String(p.id),
          message: String(p.message || '').trim(),
          imageUrl: p.full_picture || fallbackImg || null,
          createdTime: p.created_time || new Date().toISOString(),
          permalinkUrl: p.permalink_url || null,
          alreadyConvertedSlug: convertedMap.get(String(p.id)) || null,
        };
      });
  }
}
