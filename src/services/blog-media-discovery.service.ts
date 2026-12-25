import { google } from 'googleapis';
import { PinterestPublisherService } from '@/services/pinterest-publisher.service';

export interface DiscoveredYouTubeVideoDTO {
  videoId: string;
  title: string;
  channelTitle: string;
  url: string;
}

export interface DiscoveredBlogImageDTO {
  url: string;
  caption: string;
  source: 'pinterest_own' | 'pexels' | 'unsplash' | 'wikimedia_commons';
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'your',
  'into',
  'over',
  'best',
  'guide',
  'luxury',
  'travel',
  'sri',
  'lanka',
  'private',
  'tour',
  'tours',
  'trip',
  'days',
  'how',
  'why',
  'what',
  'when',
  'where',
  'choose',
  'agency',
]);

function extractTopicKeywords(topic: string, destinations?: string): string[] {
  const combined = `${destinations || ''} ${topic || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ');
  const tokens = combined
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
  return Array.from(new Set(tokens)).slice(0, 6);
}

function pickRandom<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export class BlogMediaDiscoveryService {
  /**
   * Searches YouTube Data API v3 for general embeddable Sri Lanka travel videos matching the blog topic
   * and randomly selects 1 of the top relevant matches.
   */
  static async findApplicableYouTubeVideo(params: {
    topic: string;
    destinations?: string;
    category?: string;
  }): Promise<DiscoveredYouTubeVideoDTO | null> {
    const apiKey = process.env.YOUTUBE_API_KEY?.trim();
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    const refreshToken = process.env.YOUTUBE_REFRESH_TOKEN?.trim();

    if (!apiKey && !(clientId && clientSecret && refreshToken)) {
      return null;
    }

    try {
      let yt: ReturnType<typeof google.youtube>;
      if (apiKey) {
        yt = google.youtube({ version: 'v3', auth: apiKey });
      } else {
        const oauth = new google.auth.OAuth2(clientId, clientSecret);
        oauth.setCredentials({ refresh_token: refreshToken });
        yt = google.youtube({ version: 'v3', auth: oauth });
      }

      const keywords = extractTopicKeywords(params.topic, params.destinations);
      const focusTerm = keywords.slice(0, 3).join(' ');
      const query = focusTerm
        ? `Sri Lanka ${focusTerm} luxury travel`
        : `Sri Lanka ${params.category || 'luxury'} travel cinematic`;

      const res = await yt.search.list({
        part: ['snippet'],
        q: query,
        type: ['video'],
        videoEmbeddable: 'true',
        videoDuration: 'medium',
        safeSearch: 'strict',
        relevanceLanguage: 'en',
        maxResults: 10,
      });

      const items = res.data.items || [];
      const blockedTerms = ['cheap', 'budget', 'backpacker', 'whatsapp', '+94', 'contact us', 'dmc'];

      const candidates: DiscoveredYouTubeVideoDTO[] = [];
      for (const item of items) {
        const videoId = item.id?.videoId;
        const title = String(item.snippet?.title || '').trim();
        const channelTitle = String(item.snippet?.channelTitle || '').trim();
        if (!videoId || !title) continue;

        const lower = `${title} ${channelTitle}`.toLowerCase();
        if (blockedTerms.some((b) => lower.includes(b))) continue;

        candidates.push({
          videoId,
          title: title
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'"),
          channelTitle,
          url: `https://www.youtube.com/watch?v=${videoId}`,
        });
      }

      if (candidates.length === 0) return null;
      const topPool = candidates.slice(0, 4);
      return pickRandom(topPool, 1)[0] || null;
    } catch (err) {
      console.warn('BlogMediaDiscoveryService YouTube search skipped:', err);
      return null;
    }
  }

  /**
   * Finds matching pins from the user's own connected Pinterest boards.
   */
  private static async findOwnPinterestImages(
    keywords: string[]
  ): Promise<DiscoveredBlogImageDTO[]> {
    const pins = await PinterestPublisherService.listOwnPins(50);
    if (pins.length === 0) return [];

    const scored = pins.map((pin) => {
      const hay = `${pin.title} ${pin.description} ${pin.altText}`.toLowerCase();
      let score = 0;
      for (const kw of keywords) {
        if (hay.includes(kw)) score += 2;
      }
      if (hay.includes('sri lanka')) score += 1;
      return { pin, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matching = scored.filter((s) => s.score > 0);
    const pool = (matching.length > 0 ? matching : scored).slice(0, 8);

    return pickRandom(pool, 3).map(({ pin }) => ({
      url: pin.imageUrl,
      caption: pin.title || pin.altText || 'Nilathra Collection Sri Lanka',
      source: 'pinterest_own' as const,
    }));
  }

  /**
   * Finds royalty-free commercial-use Sri Lanka photos from Pexels (if PEXELS_API_KEY is set).
   */
  private static async findPexelsImages(query: string): Promise<DiscoveredBlogImageDTO[]> {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=8`,
        {
          headers: { Authorization: key },
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const photos = Array.isArray(json?.photos) ? json.photos : [];
      return pickRandom(photos, 3)
        .map((p: any) => ({
          url: String(p?.src?.large2x || p?.src?.large || ''),
          caption: String(p?.alt || query).trim(),
          source: 'pexels' as const,
        }))
        .filter((p) => Boolean(p.url));
    } catch {
      return [];
    }
  }

  /**
   * Finds royalty-free commercial-use Sri Lanka photos from Unsplash (if UNSPLASH_ACCESS_KEY is set).
   */
  private static async findUnsplashImages(query: string): Promise<DiscoveredBlogImageDTO[]> {
    const key = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=8`,
        {
          headers: { Authorization: `Client-ID ${key}` },
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const results = Array.isArray(json?.results) ? json.results : [];
      return pickRandom(results, 3)
        .map((p: any) => ({
          url: String(p?.urls?.regular || ''),
          caption: String(p?.alt_description || p?.description || query).trim(),
          source: 'unsplash' as const,
        }))
        .filter((p) => Boolean(p.url));
    } catch {
      return [];
    }
  }

  /**
   * Zero-API-key fallback: open-licensed landscape Sri Lanka photography from Wikimedia Commons.
   */
  private static async findWikimediaCommonsImages(
    query: string
  ): Promise<DiscoveredBlogImageDTO[]> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1400&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'NilathraCollectionBlogBot/1.0 (https://www.nilathra.com)' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const pages = Object.values(json?.query?.pages || {}) as any[];

      const valid: DiscoveredBlogImageDTO[] = [];
      for (const page of pages) {
        const title = String(page?.title || '');
        const lowerTitle = title.toLowerCase();
        if (
          lowerTitle.includes('map') ||
          lowerTitle.includes('flag') ||
          lowerTitle.includes('logo') ||
          lowerTitle.includes('coat of arms') ||
          lowerTitle.includes('stamp') ||
          lowerTitle.includes('diagram')
        ) {
          continue;
        }
        const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
        if (!info) continue;
        const mime = String(info.mime || '');
        if (mime !== 'image/jpeg' && mime !== 'image/webp') continue;
        const w = Number(info.width || 0);
        const h = Number(info.height || 0);
        if (w < 900 || h < 500 || w < h) continue; // landscape high-res only

        const imgUrl = String(info.thumburl || info.url || '');
        if (!imgUrl) continue;
        const cleanCaption = title
          .replace(/^File:/i, '')
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim();

        valid.push({
          url: imgUrl,
          caption: cleanCaption || query,
          source: 'wikimedia_commons',
        });
      }

      return pickRandom(valid, 3);
    } catch {
      return [];
    }
  }

  /**
   * Collects applicable images from:
   * 1) User's own connected Pinterest boards (when connected)
   * 2) Royalty-free commercial-use photos (Pexels / Unsplash / Wikimedia Commons)
   */
  static async findApplicableBlogImages(params: {
    topic: string;
    destinations?: string;
    excludeUrls?: string[];
    limit?: number;
  }): Promise<DiscoveredBlogImageDTO[]> {
    const limit = params.limit ?? 3;
    const exclude = new Set((params.excludeUrls || []).filter(Boolean));
    const keywords = extractTopicKeywords(params.topic, params.destinations);
    const searchQuery =
      keywords.length > 0 ? `Sri Lanka ${keywords.slice(0, 2).join(' ')}` : 'Sri Lanka luxury landscape';

    const [ownPins, pexels, unsplash, wikimedia] = await Promise.all([
      this.findOwnPinterestImages(keywords),
      this.findPexelsImages(searchQuery),
      this.findUnsplashImages(searchQuery),
      this.findWikimediaCommonsImages(searchQuery),
    ]);

    const combined = [...ownPins, ...pexels, ...unsplash, ...wikimedia];
    const deduped: DiscoveredBlogImageDTO[] = [];
    const seen = new Set<string>(exclude);

    for (const img of combined) {
      if (!img.url || seen.has(img.url)) continue;
      seen.add(img.url);
      deduped.push(img);
      if (deduped.length >= limit) break;
    }

    return deduped;
  }
}
