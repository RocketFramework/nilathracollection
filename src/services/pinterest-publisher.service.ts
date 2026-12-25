import { createAdminClient } from '@/utils/supabase/admin';

const SETTING_KEYS = {
  ACCESS_TOKEN: 'pinterest_access_token',
  REFRESH_TOKEN: 'pinterest_refresh_token',
  TOKEN_EXPIRES_AT: 'pinterest_token_expires_at',
  BOARD_ID: 'pinterest_board_id',
  BOARD_NAME: 'pinterest_board_name',
  USERNAME: 'pinterest_username',
} as const;

export interface PinterestBoardOptionDTO {
  id: string;
  name: string;
  privacy?: string;
}

export interface PinterestConnectionStatusDTO {
  connected: boolean;
  username: string | null;
  boardId: string | null;
  boardName: string | null;
  hasAppCreds: boolean;
  useSandbox: boolean;
}

export interface PinterestPublishResult {
  published: boolean;
  pinId?: string;
  pinUrl?: string;
  boardName?: string | null;
  error?: string;
}

export class PinterestPublisherService {
  static getApiBase(): string {
    return process.env.PINTEREST_USE_SANDBOX === 'true'
      ? 'https://api-sandbox.pinterest.com/v5'
      : 'https://api.pinterest.com/v5';
  }

  private static getBasicAuthHeader(): string {
    const appId = process.env.PINTEREST_APP_ID?.trim() || '';
    const appSecret = process.env.PINTEREST_APP_SECRET?.trim() || '';
    return `Basic ${Buffer.from(`${appId}:${appSecret}`).toString('base64')}`;
  }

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

  static async getConnectionStatus(): Promise<PinterestConnectionStatusDTO> {
    const hasAppCreds = Boolean(
      process.env.PINTEREST_APP_ID?.trim() && process.env.PINTEREST_APP_SECRET?.trim()
    );
    const useSandbox = process.env.PINTEREST_USE_SANDBOX === 'true';
    const stored = await this.readStoredSettings();
    const hasToken = Boolean(stored[SETTING_KEYS.ACCESS_TOKEN] || stored[SETTING_KEYS.REFRESH_TOKEN]);

    return {
      connected: hasAppCreds && hasToken,
      username: stored[SETTING_KEYS.USERNAME] || null,
      boardId: stored[SETTING_KEYS.BOARD_ID] || process.env.PINTEREST_BOARD_ID?.trim() || null,
      boardName: stored[SETTING_KEYS.BOARD_NAME] || null,
      hasAppCreds,
      useSandbox,
    };
  }

  static async saveConnection(params: {
    accessToken: string;
    refreshToken?: string | null;
    expiresInSeconds?: number | null;
    boardId?: string | null;
    boardName?: string | null;
    username?: string | null;
  }): Promise<void> {
    const db = createAdminClient();
    const expiresAt = params.expiresInSeconds
      ? new Date(Date.now() + params.expiresInSeconds * 1000).toISOString()
      : new Date(Date.now() + 25 * 24 * 60 * 60 * 1000).toISOString();

    const rows: Array<{ setting_key: string; setting_value: string }> = [
      { setting_key: SETTING_KEYS.ACCESS_TOKEN, setting_value: params.accessToken },
      { setting_key: SETTING_KEYS.TOKEN_EXPIRES_AT, setting_value: expiresAt },
    ];
    if (params.refreshToken) {
      rows.push({ setting_key: SETTING_KEYS.REFRESH_TOKEN, setting_value: params.refreshToken });
    }
    if (params.boardId !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.BOARD_ID, setting_value: params.boardId || '' });
    }
    if (params.boardName !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.BOARD_NAME, setting_value: params.boardName || '' });
    }
    if (params.username !== undefined) {
      rows.push({ setting_key: SETTING_KEYS.USERNAME, setting_value: params.username || '' });
    }

    const { error } = await db
      .from('app_settings')
      .upsert(rows, { onConflict: 'setting_key' });
    if (error) throw new Error(`Failed to save Pinterest connection: ${error.message}`);
  }

  static async setSelectedBoard(boardId: string, boardName: string): Promise<void> {
    const db = createAdminClient();
    const { error } = await db
      .from('app_settings')
      .upsert(
        [
          { setting_key: SETTING_KEYS.BOARD_ID, setting_value: boardId },
          { setting_key: SETTING_KEYS.BOARD_NAME, setting_value: boardName },
        ],
        { onConflict: 'setting_key' }
      );
    if (error) throw new Error(`Failed to save Pinterest board: ${error.message}`);
  }

  static async disconnect(): Promise<void> {
    const db = createAdminClient();
    const { error } = await db
      .from('app_settings')
      .delete()
      .in('setting_key', Object.values(SETTING_KEYS));
    if (error) throw new Error(`Failed to disconnect Pinterest: ${error.message}`);
  }

  private static async getValidAccessToken(): Promise<string> {
    const stored = await this.readStoredSettings();
    const accessToken = stored[SETTING_KEYS.ACCESS_TOKEN];
    const refreshToken = stored[SETTING_KEYS.REFRESH_TOKEN];
    const expiresAtStr = stored[SETTING_KEYS.TOKEN_EXPIRES_AT];

    const isStillFresh =
      accessToken &&
      expiresAtStr &&
      new Date(expiresAtStr).getTime() > Date.now() + 5 * 60 * 1000;

    if (isStillFresh) {
      return accessToken;
    }

    if (!refreshToken) {
      if (accessToken) return accessToken;
      throw new Error('Pinterest is not connected yet. Click "Connect Pinterest" in AI Workforce.');
    }

    const appId = process.env.PINTEREST_APP_ID?.trim();
    const appSecret = process.env.PINTEREST_APP_SECRET?.trim();
    if (!appId || !appSecret) {
      throw new Error('PINTEREST_APP_ID / PINTEREST_APP_SECRET are not configured.');
    }

    const res = await fetch(`${this.getApiBase()}/oauth/token`, {
      method: 'POST',
      headers: {
        Authorization: this.getBasicAuthHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }).toString(),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.access_token) {
      throw new Error(json?.message || `Failed to refresh Pinterest access token (${res.status}).`);
    }

    await this.saveConnection({
      accessToken: json.access_token,
      refreshToken: json.refresh_token || refreshToken,
      expiresInSeconds: Number(json.expires_in) || undefined,
    });

    return json.access_token;
  }

  static async listBoards(): Promise<PinterestBoardOptionDTO[]> {
    const token = await this.getValidAccessToken();
    const res = await fetch(`${this.getApiBase()}/boards?page_size=50`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.message || `Failed to fetch Pinterest boards (${res.status}).`);
    }
    return (json.items || []).map((b: any) => ({
      id: String(b.id),
      name: String(b.name || 'Untitled Board'),
      privacy: b.privacy || undefined,
    }));
  }

  /**
   * Lists recent pins from the user's own connected Pinterest account (requires pins:read).
   */
  static async listOwnPins(limit = 50): Promise<
    Array<{
      id: string;
      title: string;
      description: string;
      imageUrl: string;
      altText: string;
    }>
  > {
    const status = await this.getConnectionStatus();
    if (!status.connected) return [];

    try {
      const token = await this.getValidAccessToken();
      const res = await fetch(
        `${this.getApiBase()}/pins?page_size=${Math.min(Math.max(limit, 1), 100)}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      if (!res.ok) return [];
      const json = await res.json().catch(() => ({}));
      const items = Array.isArray(json?.items) ? json.items : [];
      const pins: Array<{
        id: string;
        title: string;
        description: string;
        imageUrl: string;
        altText: string;
      }> = [];

      for (const p of items) {
        const images = p?.media?.images || {};
        const url =
          images?.['1200x']?.url ||
          images?.originals?.url ||
          images?.['600x']?.url ||
          '';
        if (!url || !/^https?:\/\//i.test(url)) continue;
        pins.push({
          id: String(p.id || ''),
          title: String(p.title || '').trim(),
          description: String(p.description || '').trim(),
          imageUrl: String(url),
          altText: String(p.alt_text || p.title || 'Nilathra Collection Sri Lanka').trim(),
        });
      }
      return pins;
    } catch {
      return [];
    }
  }

  static async createPin(params: {
    title: string;
    description: string;
    link: string;
    imageUrl: string;
    altText?: string;
  }): Promise<PinterestPublishResult> {
    const status = await this.getConnectionStatus();
    if (!status.connected) {
      return {
        published: false,
        error: 'Pinterest is not connected yet. Click "Connect Pinterest" in AI Workforce.',
      };
    }

    let boardId = status.boardId;
    let boardName = status.boardName;

    if (!boardId) {
      const boards = await this.listBoards();
      if (boards.length === 0) {
        return {
          published: false,
          error: 'No Pinterest boards found on your account. Create a board in Pinterest first.',
        };
      }
      boardId = boards[0].id;
      boardName = boards[0].name;
      await this.setSelectedBoard(boardId, boardName);
    }

    const token = await this.getValidAccessToken();
    const res = await fetch(`${this.getApiBase()}/pins`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        board_id: boardId,
        title: (params.title || '').trim().slice(0, 100),
        description: (params.description || '').trim().slice(0, 500),
        link: params.link,
        alt_text: (params.altText || params.title || '').trim().slice(0, 500),
        media_source: {
          source_type: 'image_url',
          url: params.imageUrl,
        },
      }),
    });

    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        published: false,
        error: json?.message || `Pinterest API error (${res.status})`,
      };
    }

    const pinId = json.id ? String(json.id) : undefined;
    return {
      published: true,
      pinId,
      pinUrl: pinId ? `https://www.pinterest.com/pin/${pinId}/` : undefined,
      boardName,
    };
  }
}
