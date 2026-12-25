import { google } from 'googleapis';
import { createAdminClient } from '@/utils/supabase/admin';

const SETTING_KEYS = {
  REFRESH_TOKEN: 'blogger_refresh_token',
  BLOG_ID: 'blogger_blog_id',
  BLOG_NAME: 'blogger_blog_name',
  BLOG_URL: 'blogger_blog_url',
} as const;

export interface BloggerConnectionStatusDTO {
  connected: boolean;
  blogId: string | null;
  blogName: string | null;
  blogUrl: string | null;
  hasGoogleOAuthCreds: boolean;
  source: 'oauth' | 'env' | null;
}

export interface BloggerPublishResult {
  published: boolean;
  postId?: string;
  postUrl?: string;
  blogName?: string | null;
  error?: string;
}

export class BloggerPublisherService {
  private static async readStoredSettings(): Promise<Record<string, string>> {
    const db = createAdminClient();
    const { data, error } = await db
      .from('app_settings')
      .select('setting_key, setting_value')
      .in('setting_key', Object.values(SETTING_KEYS));

    if (error || !Array.isArray(data)) return {};
    const map: Record<string, string> = {};
    for (const row of data as Array<{ setting_key: string; setting_value: string | null }>) {
      if (row.setting_value) {
        map[row.setting_key] = String(row.setting_value).trim();
      }
    }
    return map;
  }

  static async getConnectionStatus(): Promise<BloggerConnectionStatusDTO> {
    const hasGoogleOAuthCreds = Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    );

    const stored = await this.readStoredSettings();
    if (stored[SETTING_KEYS.REFRESH_TOKEN] && stored[SETTING_KEYS.BLOG_ID]) {
      return {
        connected: hasGoogleOAuthCreds,
        blogId: stored[SETTING_KEYS.BLOG_ID],
        blogName: stored[SETTING_KEYS.BLOG_NAME] || 'Connected Blogger',
        blogUrl: stored[SETTING_KEYS.BLOG_URL] || null,
        hasGoogleOAuthCreds,
        source: 'oauth',
      };
    }

    const envToken = process.env.BLOGGER_REFRESH_TOKEN?.trim();
    const envBlogId = process.env.BLOGGER_BLOG_ID?.trim();
    if (envToken && envBlogId) {
      return {
        connected: hasGoogleOAuthCreds,
        blogId: envBlogId,
        blogName: process.env.BLOGGER_BLOG_NAME?.trim() || `Blog #${envBlogId}`,
        blogUrl: process.env.BLOGGER_BLOG_URL?.trim() || null,
        hasGoogleOAuthCreds,
        source: 'env',
      };
    }

    return {
      connected: false,
      blogId: null,
      blogName: null,
      blogUrl: null,
      hasGoogleOAuthCreds,
      source: null,
    };
  }

  static async saveConnection(params: {
    refreshToken: string;
    blogId: string;
    blogName?: string | null;
    blogUrl?: string | null;
  }): Promise<void> {
    const db = createAdminClient();
    const nowIso = new Date().toISOString();
    const rows = [
      { setting_key: SETTING_KEYS.REFRESH_TOKEN, setting_value: params.refreshToken, updated_at: nowIso },
      { setting_key: SETTING_KEYS.BLOG_ID, setting_value: params.blogId, updated_at: nowIso },
      { setting_key: SETTING_KEYS.BLOG_NAME, setting_value: params.blogName || '', updated_at: nowIso },
      { setting_key: SETTING_KEYS.BLOG_URL, setting_value: params.blogUrl || '', updated_at: nowIso },
    ];
    const { error } = await db
      .from('app_settings')
      .upsert(rows, { onConflict: 'setting_key' });
    if (error) throw new Error(`Failed to save Blogger connection: ${error.message}`);
  }

  static async disconnect(): Promise<void> {
    const db = createAdminClient();
    const { error } = await db
      .from('app_settings')
      .delete()
      .in('setting_key', Object.values(SETTING_KEYS));
    if (error) throw new Error(`Failed to disconnect Blogger: ${error.message}`);
  }

  static async publishPost(params: {
    title: string;
    contentHtml: string;
    labels?: string[];
  }): Promise<BloggerPublishResult> {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      return {
        published: false,
        error: 'GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured.',
      };
    }

    const stored = await this.readStoredSettings();
    const refreshToken = stored[SETTING_KEYS.REFRESH_TOKEN] || process.env.BLOGGER_REFRESH_TOKEN?.trim();
    const blogId = stored[SETTING_KEYS.BLOG_ID] || process.env.BLOGGER_BLOG_ID?.trim();
    const blogName = stored[SETTING_KEYS.BLOG_NAME] || process.env.BLOGGER_BLOG_NAME?.trim() || null;

    if (!refreshToken || !blogId) {
      return {
        published: false,
        error: 'Blogger is not connected yet. Click "Connect Blogger" in AI Workforce.',
      };
    }

    const auth = new google.auth.OAuth2(clientId, clientSecret);
    auth.setCredentials({ refresh_token: refreshToken });
    const blogger = google.blogger({ version: 'v3', auth });

    const cleanLabels = (params.labels || [])
      .map((l) => String(l || '').trim())
      .filter(Boolean)
      .slice(0, 10);

    const res = await blogger.posts.insert({
      blogId,
      isDraft: false,
      requestBody: {
        title: params.title,
        content: params.contentHtml,
        labels: cleanLabels.length > 0 ? cleanLabels : undefined,
      },
    });

    return {
      published: true,
      postId: res.data.id || undefined,
      postUrl: res.data.url || undefined,
      blogName,
    };
  }
}
