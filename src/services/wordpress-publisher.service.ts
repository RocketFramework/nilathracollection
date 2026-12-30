import { createAdminClient } from '@/utils/supabase/admin';

const SETTING_KEYS = {
  ACCESS_TOKEN: 'wordpress_access_token',
  BLOG_ID: 'wordpress_blog_id',
  BLOG_URL: 'wordpress_blog_url',
  BLOG_NAME: 'wordpress_blog_name',
} as const;

export interface WordPressConnectionStatusDTO {
  connected: boolean;
  blogId: string | null;
  blogUrl: string | null;
  blogName: string | null;
  hasAppCreds: boolean;
}

export interface WordPressPublishResult {
  published: boolean;
  postId?: string;
  postUrl?: string;
  blogName?: string | null;
  error?: string;
}

export class WordPressPublisherService {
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

  static async getConnectionStatus(): Promise<WordPressConnectionStatusDTO> {
    const hasAppCreds = Boolean(
      process.env.WORDPRESS_CLIENT_ID?.trim() && process.env.WORDPRESS_CLIENT_SECRET?.trim()
    );
    const stored = await this.readStoredSettings();
    const hasToken = Boolean(stored[SETTING_KEYS.ACCESS_TOKEN] && stored[SETTING_KEYS.BLOG_ID]);

    return {
      connected: hasAppCreds && hasToken,
      blogId: stored[SETTING_KEYS.BLOG_ID] || null,
      blogUrl: stored[SETTING_KEYS.BLOG_URL] || null,
      blogName: stored[SETTING_KEYS.BLOG_NAME] || null,
      hasAppCreds,
    };
  }

  static async saveConnection(params: {
    accessToken: string;
    blogId: string;
    blogUrl?: string | null;
    blogName?: string | null;
  }): Promise<void> {
    const db = createAdminClient();
    const rows = [
      { setting_key: SETTING_KEYS.ACCESS_TOKEN, setting_value: params.accessToken },
      { setting_key: SETTING_KEYS.BLOG_ID, setting_value: params.blogId },
      { setting_key: SETTING_KEYS.BLOG_URL, setting_value: params.blogUrl || '' },
      { setting_key: SETTING_KEYS.BLOG_NAME, setting_value: params.blogName || '' },
    ];
    const { error } = await db.from('app_settings').upsert(rows, { onConflict: 'setting_key' });
    if (error) throw new Error(`Failed to save WordPress connection: ${error.message}`);
  }

  static async disconnect(): Promise<void> {
    const db = createAdminClient();
    const { error } = await db
      .from('app_settings')
      .delete()
      .in('setting_key', Object.values(SETTING_KEYS));
    if (error) throw new Error(`Failed to disconnect WordPress: ${error.message}`);
  }

  static async publishPost(params: {
    title: string;
    contentHtml: string;
    excerpt?: string;
    tags?: string[];
    categories?: string[];
  }): Promise<WordPressPublishResult> {
    const stored = await this.readStoredSettings();
    const accessToken = stored[SETTING_KEYS.ACCESS_TOKEN];
    const blogId = stored[SETTING_KEYS.BLOG_ID];
    const blogName = stored[SETTING_KEYS.BLOG_NAME] || stored[SETTING_KEYS.BLOG_URL] || null;

    if (!accessToken || !blogId) {
      return {
        published: false,
        error: 'WordPress.com is not connected yet. Click "Connect" in Aria Studio.',
      };
    }

    const res = await fetch(
      `https://public-api.wordpress.com/rest/v1.1/sites/${encodeURIComponent(blogId)}/posts/new`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: params.title,
          content: params.contentHtml,
          excerpt: params.excerpt || '',
          status: 'publish',
          tags: (params.tags || []).join(', '),
          categories: (params.categories || []).join(', '),
        }),
      }
    );

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.ID) {
      return {
        published: false,
        blogName,
        error: json?.message || `WordPress.com publish failed (HTTP ${res.status}).`,
      };
    }

    return {
      published: true,
      postId: String(json.ID),
      postUrl: json.URL ? String(json.URL) : undefined,
      blogName,
    };
  }
}
