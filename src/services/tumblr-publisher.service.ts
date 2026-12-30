import { createAdminClient } from '@/utils/supabase/admin';

const SETTING_KEYS = {
  ACCESS_TOKEN: 'tumblr_access_token',
  REFRESH_TOKEN: 'tumblr_refresh_token',
  TOKEN_EXPIRES_AT: 'tumblr_token_expires_at',
  BLOG_NAME: 'tumblr_blog_name',
  BLOG_URL: 'tumblr_blog_url',
  BLOG_TITLE: 'tumblr_blog_title',
} as const;

export interface TumblrConnectionStatusDTO {
  connected: boolean;
  blogName: string | null;
  blogUrl: string | null;
  blogTitle: string | null;
  hasAppCreds: boolean;
}

export interface TumblrPublishResult {
  published: boolean;
  postId?: string;
  postUrl?: string;
  blogName?: string | null;
  error?: string;
}

export class TumblrPublisherService {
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

  static async getConnectionStatus(): Promise<TumblrConnectionStatusDTO> {
    const hasAppCreds = Boolean(
      process.env.TUMBLR_CLIENT_ID?.trim() && process.env.TUMBLR_CLIENT_SECRET?.trim()
    );
    const stored = await this.readStoredSettings();
    const hasToken = Boolean(
      (stored[SETTING_KEYS.ACCESS_TOKEN] || stored[SETTING_KEYS.REFRESH_TOKEN]) &&
        stored[SETTING_KEYS.BLOG_NAME]
    );

    return {
      connected: hasAppCreds && hasToken,
      blogName: stored[SETTING_KEYS.BLOG_NAME] || null,
      blogUrl: stored[SETTING_KEYS.BLOG_URL] || null,
      blogTitle: stored[SETTING_KEYS.BLOG_TITLE] || null,
      hasAppCreds,
    };
  }

  static async saveConnection(params: {
    accessToken: string;
    refreshToken?: string | null;
    expiresInSeconds?: number | null;
    blogName?: string | null;
    blogUrl?: string | null;
    blogTitle?: string | null;
  }): Promise<void> {
    const db = createAdminClient();
    const expiresAt = params.expiresInSeconds
      ? new Date(Date.now() + params.expiresInSeconds * 1000).toISOString()
      : new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const rows: Array<{ setting_key: string; setting_value: string }> = [
      { setting_key: SETTING_KEYS.ACCESS_TOKEN, setting_value: params.accessToken },
      { setting_key: SETTING_KEYS.TOKEN_EXPIRES_AT, setting_value: expiresAt },
    ];
    if (params.refreshToken) {
      rows.push({ setting_key: SETTING_KEYS.REFRESH_TOKEN, setting_value: params.refreshToken });
    }
    if (params.blogName !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.BLOG_NAME, setting_value: params.blogName || '' });
    }
    if (params.blogUrl !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.BLOG_URL, setting_value: params.blogUrl || '' });
    }
    if (params.blogTitle !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.BLOG_TITLE, setting_value: params.blogTitle || '' });
    }

    const { error } = await db.from('app_settings').upsert(rows, { onConflict: 'setting_key' });
    if (error) throw new Error(`Failed to save Tumblr connection: ${error.message}`);
  }

  static async disconnect(): Promise<void> {
    const db = createAdminClient();
    const { error } = await db
      .from('app_settings')
      .delete()
      .in('setting_key', Object.values(SETTING_KEYS));
    if (error) throw new Error(`Failed to disconnect Tumblr: ${error.message}`);
  }

  private static async getValidAccessToken(): Promise<{
    accessToken: string;
    blogName: string;
    blogUrl: string | null;
  }> {
    const stored = await this.readStoredSettings();
    const accessToken = stored[SETTING_KEYS.ACCESS_TOKEN];
    const refreshToken = stored[SETTING_KEYS.REFRESH_TOKEN];
    const expiresAtStr = stored[SETTING_KEYS.TOKEN_EXPIRES_AT];
    const blogName = stored[SETTING_KEYS.BLOG_NAME];
    const blogUrl = stored[SETTING_KEYS.BLOG_URL] || null;

    if (!blogName) {
      throw new Error('Tumblr is not connected yet. Click "Connect" in Aria Studio.');
    }

    const isStillFresh =
      accessToken &&
      expiresAtStr &&
      new Date(expiresAtStr).getTime() > Date.now() + 5 * 60 * 1000;

    if (isStillFresh) {
      return { accessToken, blogName, blogUrl };
    }

    if (!refreshToken) {
      if (accessToken) return { accessToken, blogName, blogUrl };
      throw new Error('Tumblr token expired. Click "Reconnect" on Tumblr in Aria Studio.');
    }

    const clientId = process.env.TUMBLR_CLIENT_ID?.trim();
    const clientSecret = process.env.TUMBLR_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      throw new Error('TUMBLR_CLIENT_ID / TUMBLR_CLIENT_SECRET are not configured.');
    }

    const res = await fetch('https://api.tumblr.com/v2/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }).toString(),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      throw new Error(json?.error_description || json?.error || `Failed to refresh Tumblr token (${res.status}).`);
    }

    await this.saveConnection({
      accessToken: String(json.access_token),
      refreshToken: json.refresh_token ? String(json.refresh_token) : refreshToken,
      expiresInSeconds: Number(json.expires_in) || undefined,
    });

    return { accessToken: String(json.access_token), blogName, blogUrl };
  }

  static async publishPost(params: {
    title: string;
    paragraphs: string[];
    imageUrl?: string | null;
    linkUrl: string;
    ctaLabel: string;
    tags?: string[];
  }): Promise<TumblrPublishResult> {
    const { accessToken, blogName, blogUrl } = await this.getValidAccessToken();

    const contentBlocks: Array<Record<string, any>> = [
      {
        type: 'text',
        subtype: 'heading1',
        text: params.title,
      },
    ];

    if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl)) {
      contentBlocks.push({
        type: 'image',
        media: [{ url: params.imageUrl }],
        alt_text: params.title,
      });
    }

    for (const p of params.paragraphs.filter(Boolean)) {
      contentBlocks.push({
        type: 'text',
        text: p,
      });
    }

    const ctaText = `${params.ctaLabel} →`;
    contentBlocks.push({
      type: 'text',
      text: ctaText,
      formatting: [
        {
          start: 0,
          end: ctaText.length,
          type: 'link',
          url: params.linkUrl,
        },
        {
          start: 0,
          end: ctaText.length,
          type: 'bold',
        },
      ],
    });

    const res = await fetch(
      `https://api.tumblr.com/v2/blog/${encodeURIComponent(blogName)}/posts`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          content: contentBlocks,
          state: 'published',
          tags: (params.tags || []).join(', '),
          source_url: params.linkUrl,
        }),
      }
    );

    const json = await res.json().catch(() => ({}));
    const postId = json?.response?.id_string || (json?.response?.id ? String(json.response.id) : null);

    if (!res.ok || !postId) {
      const errDetail =
        json?.errors?.[0]?.detail ||
        json?.meta?.msg ||
        `Tumblr publish failed (HTTP ${res.status}).`;
      return {
        published: false,
        blogName,
        error: errDetail,
      };
    }

    const cleanBase = (blogUrl || `https://${blogName}.tumblr.com`).replace(/\/+$/, '');
    return {
      published: true,
      postId,
      postUrl: `${cleanBase}/post/${postId}`,
      blogName,
    };
  }
}
