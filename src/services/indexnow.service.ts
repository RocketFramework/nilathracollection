const SITE_HOST = 'www.nilathra.com';
const DEFAULT_INDEXNOW_KEY = 'n1l4thr48c9e2f1a7b3d6e0f5c8a2b4d';

export interface IndexNowSubmitResult {
  submitted: boolean;
  statusCode?: number;
  urlsCount: number;
  error?: string;
}

/**
 * Submits newly published or updated Nilathra Collection URLs to IndexNow
 * (instantly notifying Bing, ChatGPT Search, Yandex, DuckDuckGo, and Naver).
 */
export class IndexNowService {
  static getKey(): string {
    return process.env.INDEXNOW_KEY?.trim() || DEFAULT_INDEXNOW_KEY;
  }

  static async submitUrls(urls: string[]): Promise<IndexNowSubmitResult> {
    const cleanUrls = Array.from(
      new Set(
        urls
          .map((u) => String(u || '').trim())
          .filter((u) => u.startsWith(`https://${SITE_HOST}/`) || u === `https://${SITE_HOST}`)
      )
    );

    if (cleanUrls.length === 0) {
      return { submitted: false, urlsCount: 0, error: 'No valid URLs to submit.' };
    }

    const key = this.getKey();
    const keyLocation = `https://${SITE_HOST}/${key}.txt`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          host: SITE_HOST,
          key,
          keyLocation,
          urlList: cleanUrls,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      // IndexNow returns 200 OK or 202 Accepted on success
      const ok = res.status === 200 || res.status === 202;
      return {
        submitted: ok,
        statusCode: res.status,
        urlsCount: cleanUrls.length,
        error: ok ? undefined : `IndexNow returned HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        submitted: false,
        urlsCount: cleanUrls.length,
        error: err?.message || 'IndexNow request failed',
      };
    }
  }
}
