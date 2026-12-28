import { GoogleGenerativeAI } from '@google/generative-ai';
import { createAdminClient } from '@/utils/supabase/admin';
import { BlogService } from '@/services/blog.service';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { BlogLibraryImageDTO } from '@/dtos/blog.dto';
import {
  CuratedPhotoCandidateDTO,
  MediaCuratorSearchResultDTO,
  MediaCuratorSource,
  MediaCuratorSourcesStatusDTO,
} from '@/dtos/media-curator.dto';

const IMPORTED_LEDGER_KEY = 'media_curator_imported_sources';

interface RawPhotoCandidate {
  sourceId: string;
  source: MediaCuratorSource;
  imageUrl: string;
  thumbnailUrl: string;
  width: number;
  height: number;
  photographer: string;
  photographerUrl?: string | null;
  sourcePageUrl?: string | null;
  rawDescription: string;
}

export class MediaCuratorService {
  static getSourcesStatus(): MediaCuratorSourcesStatusDTO {
    return {
      pexels: Boolean(process.env.PEXELS_API_KEY?.trim()),
      pixabay: Boolean(process.env.PIXABAY_API_KEY?.trim()),
      wikimedia: true,
    };
  }

  private static async readImportedLedger(): Promise<Set<string>> {
    const db = createAdminClient();
    const { data } = await db
      .from('app_settings')
      .select('setting_value')
      .eq('setting_key', IMPORTED_LEDGER_KEY)
      .maybeSingle();

    const set = new Set<string>();
    if (data?.setting_value) {
      try {
        const parsed = JSON.parse(String(data.setting_value));
        if (Array.isArray(parsed)) {
          for (const item of parsed) set.add(String(item));
        }
      } catch {
        // ignore
      }
    }
    return set;
  }

  private static async recordImportedKey(sourceKey: string): Promise<void> {
    const db = createAdminClient();
    const set = await this.readImportedLedger();
    set.add(sourceKey);
    await db
      .from('app_settings')
      .upsert(
        {
          setting_key: IMPORTED_LEDGER_KEY,
          setting_value: JSON.stringify(Array.from(set).slice(-1000)),
        },
        { onConflict: 'setting_key' }
      );
  }

  private static async searchPexels(query: string, perPage: number): Promise<RawPhotoCandidate[]> {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=${perPage}`,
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
      return photos
        .map((p: any): RawPhotoCandidate => ({
          sourceId: `pexels:${p.id}`,
          source: 'pexels',
          imageUrl: String(p?.src?.large2x || p?.src?.original || p?.src?.large || ''),
          thumbnailUrl: String(p?.src?.medium || p?.src?.large || ''),
          width: Number(p?.width || 0),
          height: Number(p?.height || 0),
          photographer: String(p?.photographer || 'Pexels Photographer'),
          photographerUrl: p?.photographer_url ? String(p.photographer_url) : null,
          sourcePageUrl: p?.url ? String(p.url) : null,
          rawDescription: String(p?.alt || query).trim(),
        }))
        .filter((p: RawPhotoCandidate) => Boolean(p.imageUrl));
    } catch {
      return [];
    }
  }

  private static async searchPixabay(query: string, perPage: number): Promise<RawPhotoCandidate[]> {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&image_type=photo&orientation=horizontal&safesearch=true&min_width=1000&per_page=${perPage}`,
        {
          signal: controller.signal,
          cache: 'no-store',
        }
      );
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const hits = Array.isArray(json?.hits) ? json.hits : [];
      return hits
        .map((h: any): RawPhotoCandidate => ({
          sourceId: `pixabay:${h.id}`,
          source: 'pixabay',
          imageUrl: String(h?.largeImageURL || ''),
          thumbnailUrl: String(h?.webformatURL || h?.largeImageURL || ''),
          width: Number(h?.imageWidth || 0),
          height: Number(h?.imageHeight || 0),
          photographer: String(h?.user || 'Pixabay Contributor'),
          photographerUrl: h?.user ? `https://pixabay.com/users/${encodeURIComponent(h.user)}-${h.user_id || ''}/` : null,
          sourcePageUrl: h?.pageURL ? String(h.pageURL) : null,
          rawDescription: String(h?.tags || query).trim(),
        }))
        .filter((p: RawPhotoCandidate) => Boolean(p.imageUrl));
    } catch {
      return [];
    }
  }

  private static async searchWikimedia(query: string, limit: number): Promise<RawPhotoCandidate[]> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}&gsrlimit=${Math.min(limit * 2, 24)}&prop=imageinfo&iiprop=url|size|mime|user&iiurlwidth=1400&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'NilathraCollectionMediaCurator/1.0 (https://www.nilathra.com)' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const pages = Object.values(json?.query?.pages || {}) as any[];

      const results: RawPhotoCandidate[] = [];
      for (const page of pages) {
        const title = String(page?.title || '');
        const lower = title.toLowerCase();
        if (
          lower.includes('map') ||
          lower.includes('flag') ||
          lower.includes('logo') ||
          lower.includes('coat of arms') ||
          lower.includes('stamp') ||
          lower.includes('diagram') ||
          lower.includes('plan') ||
          lower.includes('chart')
        ) {
          continue;
        }
        const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
        if (!info) continue;
        const mime = String(info.mime || '');
        if (mime !== 'image/jpeg' && mime !== 'image/webp') continue;
        const w = Number(info.width || 0);
        const h = Number(info.height || 0);
        if (w < 900 || h < 500 || w < h) continue;

        const imgUrl = String(info.thumburl || info.url || '');
        if (!imgUrl) continue;

        const cleanName = title
          .replace(/^File:/i, '')
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim();

        results.push({
          sourceId: `wikimedia:${page.pageid}`,
          source: 'wikimedia_commons',
          imageUrl: imgUrl,
          thumbnailUrl: imgUrl,
          width: w,
          height: h,
          photographer: String(info.user || 'Wikimedia Commons'),
          photographerUrl: null,
          sourcePageUrl: info.descriptionurl ? String(info.descriptionurl) : null,
          rawDescription: cleanName || query,
        });
        if (results.length >= limit) break;
      }
      return results;
    } catch {
      return [];
    }
  }

  /**
   * Uses Gemini 2.5 Flash to score relevance & craft clean editorial titles and tags
   * for each candidate photo.
   */
  private static async scoreAndTagCandidates(
    query: string,
    rawCandidates: RawPhotoCandidate[],
    importedLedger: Set<string>
  ): Promise<CuratedPhotoCandidateDTO[]> {
    if (rawCandidates.length === 0) return [];

    const fallbackMap = new Map<string, { title: string; tags: string; score: number; reason: string }>();
    for (const c of rawCandidates) {
      fallbackMap.set(c.sourceId, {
        title: c.rawDescription.slice(0, 80) || query,
        tags: `${query.toLowerCase()}, sri lanka, luxury travel`,
        score: c.source === 'pexels' ? 8 : c.source === 'pixabay' ? 7 : 7,
        reason: 'Landscape high-resolution travel photograph matching topic.',
      });
    }

    const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const genAI = new GoogleGenerativeAI(geminiKey);
        const model = genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.3,
          },
        });
        const prompt = `You are Kavi, Visual Media Curator for Nilathra Collection (ultra-luxury Sri Lanka travel brand).
For the search topic "${query}", evaluate each candidate photo below and return a JSON object:
{ "items": [{ "sourceId": string, "suggestedTitle": string (crisp luxury editorial title, 4-9 words), "suggestedTags": string (comma-separated lowercase tags including Sri Lanka region/theme), "qualityScore": number (1-10 for luxury travel editorial relevance), "qualityReason": string (short 1-sentence reason) }] }

Candidates:
${JSON.stringify(
  rawCandidates.map((c) => ({
    sourceId: c.sourceId,
    source: c.source,
    width: c.width,
    height: c.height,
    photographer: c.photographer,
    description: c.rawDescription,
  }))
)}`;
        const res = await model.generateContent(prompt);
        const parsed = JSON.parse(res.response.text());
        const items = Array.isArray(parsed?.items) ? parsed.items : [];
        for (const item of items) {
          if (!item?.sourceId || !fallbackMap.has(item.sourceId)) continue;
          fallbackMap.set(item.sourceId, {
            title: String(item.suggestedTitle || '').trim() || fallbackMap.get(item.sourceId)!.title,
            tags: String(item.suggestedTags || '').trim() || fallbackMap.get(item.sourceId)!.tags,
            score: Math.max(1, Math.min(10, Math.round(Number(item.qualityScore) || 7))),
            reason: String(item.qualityReason || '').trim() || fallbackMap.get(item.sourceId)!.reason,
          });
        }
      } catch (err) {
        console.warn('MediaCuratorService Gemini scoring skipped:', err);
      }
    }

    return rawCandidates
      .map((c): CuratedPhotoCandidateDTO => {
        const scored = fallbackMap.get(c.sourceId)!;
        return {
          sourceId: c.sourceId,
          source: c.source,
          imageUrl: c.imageUrl,
          thumbnailUrl: c.thumbnailUrl,
          width: c.width,
          height: c.height,
          photographer: c.photographer,
          photographerUrl: c.photographerUrl,
          sourcePageUrl: c.sourcePageUrl,
          suggestedTitle: scored.title,
          suggestedTags: scored.tags,
          qualityScore: scored.score,
          qualityReason: scored.reason,
          alreadyInLibrary: importedLedger.has(c.sourceId) || importedLedger.has(c.imageUrl),
        };
      })
      .sort((a, b) => b.qualityScore - a.qualityScore);
  }

  static async searchAndCurate(params: {
    query: string;
    sources?: MediaCuratorSource[];
    limitPerSource?: number;
  }): Promise<MediaCuratorSearchResultDTO> {
    await AiWorkforceService.assertAdminAccess();
    const cleanQuery = String(params.query || '').trim();
    if (!cleanQuery) throw new Error('Please enter a destination or theme to search.');

    const searchQuery = /sri lanka/i.test(cleanQuery) ? cleanQuery : `Sri Lanka ${cleanQuery}`;
    const limit = Math.max(3, Math.min(12, Number(params.limitPerSource) || 6));
    const requested = new Set<MediaCuratorSource>(
      params.sources && params.sources.length > 0
        ? params.sources
        : ['pexels', 'pixabay', 'wikimedia_commons']
    );

    const sourcesStatus = this.getSourcesStatus();
    const [pexels, pixabay, wikimedia, importedLedger] = await Promise.all([
      requested.has('pexels') && sourcesStatus.pexels ? this.searchPexels(searchQuery, limit) : Promise.resolve([]),
      requested.has('pixabay') && sourcesStatus.pixabay ? this.searchPixabay(searchQuery, limit) : Promise.resolve([]),
      requested.has('wikimedia_commons') ? this.searchWikimedia(searchQuery, limit) : Promise.resolve([]),
      this.readImportedLedger(),
    ]);

    const combined = [...pexels, ...pixabay, ...wikimedia];
    const candidates = await this.scoreAndTagCandidates(cleanQuery, combined, importedLedger);

    return {
      query: cleanQuery,
      sourcesStatus,
      candidates,
    };
  }

  static async importCandidateToLibrary(params: {
    sourceId: string;
    source: MediaCuratorSource;
    imageUrl: string;
    title: string;
    themeTags: string;
    photographer?: string;
  }): Promise<BlogLibraryImageDTO> {
    await AiWorkforceService.assertAdminAccess();

    const cleanUrl = String(params.imageUrl || '').trim();
    if (!cleanUrl.startsWith('http')) {
      throw new Error('Invalid source image URL.');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(cleanUrl, {
      headers: { 'User-Agent': 'NilathraCollectionMediaCurator/1.0 (https://www.nilathra.com)' },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`Failed to download photo from ${params.source} (HTTP ${res.status}).`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
    const safeSlug = String(params.title || 'sri-lanka-photo')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);

    const file = new File([arrayBuffer], `${safeSlug || 'curated-photo'}.${ext}`, {
      type: contentType.split(';')[0].trim() || 'image/jpeg',
    });

    const sourceLabel =
      params.source === 'pexels'
        ? 'pexels'
        : params.source === 'pixabay'
          ? 'pixabay'
          : 'wikimedia';
    const creditTag = params.photographer
      ? `photo by ${params.photographer} on ${sourceLabel}`
      : sourceLabel;
    const finalTags = [params.themeTags.trim(), creditTag].filter(Boolean).join(', ');

    const saved = await BlogService.addBlogLibraryImage({
      file,
      title: params.title.trim() || 'Luxury Sri Lanka Scene',
      themeTags: finalTags,
    });

    await this.recordImportedKey(params.sourceId);
    await this.recordImportedKey(cleanUrl);

    return saved;
  }
}
