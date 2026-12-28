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
  isAiGenerated?: boolean;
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

  private static async searchPexels(query: string, perPage: number, page = 1): Promise<RawPhotoCandidate[]> {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=landscape&per_page=${perPage}&page=${page}`,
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

  private static async searchPixabay(
    query: string,
    perPage: number,
    realPhotosOnly = true,
    page = 1
  ): Promise<RawPhotoCandidate[]> {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) return [];

    const fetchPixabayPage = async (q: string, p: number, count: number): Promise<any[]> => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 7000);
        const res = await fetch(
          `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&image_type=photo&orientation=horizontal&safesearch=true&min_width=1000&per_page=${count}&page=${p}`,
          {
            signal: controller.signal,
            cache: 'no-store',
          }
        );
        clearTimeout(timeout);
        if (!res.ok) return [];
        const json = await res.json();
        return Array.isArray(json?.hits) ? json.hits : [];
      } catch {
        return [];
      }
    };

    const fetchCount = Math.min(40, realPhotosOnly ? perPage * 2 : perPage);
    let hits = await fetchPixabayPage(query, page, fetchCount);

    // If a specific 3-4 word query returns too few hits on Pixabay, broaden to first 2 keywords
    if (hits.length < 6) {
      const words = query.split(/\s+/).filter(Boolean);
      if (words.length > 2) {
        const broader = words.slice(0, 3).join(' ');
        const extraHits = await fetchPixabayPage(broader, page, fetchCount);
        const seenIds = new Set(hits.map((h: any) => h.id));
        for (const h of extraHits) {
          if (!seenIds.has(h.id)) {
            seenIds.add(h.id);
            hits.push(h);
          }
        }
      }
    }

    return hits
      .filter((h: any) => {
        if (h?.isLowQuality === true) return false;
        const tagsLower = String(h?.tags || '').toLowerCase();
        const flaggedAi =
          h?.isAiGenerated === true ||
          /\bai[- ]?generated\b|\bmidjourney\b|\bdall-?e\b/.test(tagsLower);
        if (realPhotosOnly && flaggedAi) return false;
        return true;
      })
      .slice(0, perPage)
      .map((h: any): RawPhotoCandidate => {
        const tagsLower = String(h?.tags || '').toLowerCase();
        const flaggedAi =
          h?.isAiGenerated === true ||
          /\bai[- ]?generated\b|\bmidjourney\b|\bdall-?e\b/.test(tagsLower);
        return {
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
          isAiGenerated: flaggedAi,
        };
      })
      .filter((p: RawPhotoCandidate) => Boolean(p.imageUrl));
  }

  private static async searchOpenverseFallback(
    query: string,
    limit: number,
    page = 1
  ): Promise<RawPhotoCandidate[]> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license_type=commercial&aspect_ratio=wide&page=${Math.max(1, page)}&page_size=${Math.min(limit, 20)}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'NilathraCollectionMediaCurator/1.0 (https://www.nilathra.com)' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const items = Array.isArray(json?.results) ? json.results : [];
      return items
        .filter((it: any) => {
          const w = Number(it?.width || 0);
          const h = Number(it?.height || 0);
          if (w > 0 && h > 0 && (w < 800 || w < h)) return false;
          return Boolean(it?.url);
        })
        .slice(0, limit)
        .map((it: any): RawPhotoCandidate => ({
          sourceId: `openverse:${it.id}`,
          source: 'wikimedia_commons',
          imageUrl: String(it.url),
          thumbnailUrl: String(it.thumbnail || it.url),
          width: Number(it.width || 0),
          height: Number(it.height || 0),
          photographer: String(it.creator || `${it.source || 'Openverse'} Contributor`),
          photographerUrl: it.creator_url ? String(it.creator_url) : null,
          sourcePageUrl: it.foreign_landing_url ? String(it.foreign_landing_url) : null,
          rawDescription: String(it.title || query).trim(),
        }));
    } catch {
      return [];
    }
  }

  private static async searchWikimedia(query: string, limit: number, page = 1): Promise<RawPhotoCandidate[]> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const offset = (Math.max(1, page) - 1) * limit * 2;
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${Math.min(limit * 2, 30)}&gsroffset=${offset}&prop=imageinfo&iiprop=url|size|mime|user&iiurlwidth=1400&format=json`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'NilathraCollectionMediaCurator/1.0 (https://www.nilathra.com)' },
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (!res.ok) return this.searchOpenverseFallback(query, limit, page);
      const json = await res.json();
      if (json?.error) {
        return this.searchOpenverseFallback(query, limit, page);
      }
      const pages = Object.values(json?.query?.pages || {}) as any[];

      const results: RawPhotoCandidate[] = [];
      for (const pageItem of pages) {
        const title = String(pageItem?.title || '');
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
        const info = Array.isArray(pageItem?.imageinfo) ? pageItem.imageinfo[0] : null;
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
          sourceId: `wikimedia:${pageItem.pageid}`,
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
      if (results.length === 0) {
        return this.searchOpenverseFallback(query, limit, page);
      }
      return results;
    } catch {
      return this.searchOpenverseFallback(query, limit, page);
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
          isAiGenerated: Boolean(c.isAiGenerated),
          alreadyInLibrary: importedLedger.has(c.sourceId) || importedLedger.has(c.imageUrl),
        };
      })
      .sort((a, b) => b.qualityScore - a.qualityScore);
  }

  static async searchAndCurate(params: {
    query: string;
    sources?: MediaCuratorSource[];
    limitPerSource?: number;
    realPhotosOnly?: boolean;
    page?: number;
    skipAuthCheck?: boolean;
  }): Promise<MediaCuratorSearchResultDTO> {
    if (!params.skipAuthCheck) {
      await AiWorkforceService.assertAdminAccess();
    }
    const cleanQuery = String(params.query || '').trim();
    if (!cleanQuery) throw new Error('Please enter a destination or theme to search.');

    const searchQuery = /sri lanka/i.test(cleanQuery) ? cleanQuery : `Sri Lanka ${cleanQuery}`;
    const limit = Math.max(6, Math.min(24, Number(params.limitPerSource) || 15));
    const page = Math.max(1, Number(params.page) || 1);
    const realPhotosOnly = params.realPhotosOnly !== false;
    const requested = new Set<MediaCuratorSource>(
      params.sources && params.sources.length > 0
        ? params.sources
        : ['pexels', 'pixabay', 'wikimedia_commons']
    );

    const sourcesStatus = this.getSourcesStatus();
    const [pexels, pixabay, wikimedia, importedLedger] = await Promise.all([
      requested.has('pexels') && sourcesStatus.pexels ? this.searchPexels(searchQuery, limit, page) : Promise.resolve([]),
      requested.has('pixabay') && sourcesStatus.pixabay ? this.searchPixabay(searchQuery, limit, realPhotosOnly, page) : Promise.resolve([]),
      requested.has('wikimedia_commons') ? this.searchWikimedia(searchQuery, limit, page) : Promise.resolve([]),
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
    skipAuthCheck?: boolean;
  }): Promise<BlogLibraryImageDTO> {
    if (!params.skipAuthCheck) {
      await AiWorkforceService.assertAdminAccess();
    }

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
      skipAuthCheck: params.skipAuthCheck,
    });

    await this.recordImportedKey(params.sourceId);
    await this.recordImportedKey(cleanUrl);

    return saved;
  }

  /**
   * Agent-to-agent handoff: called by Aria (Senior Travel Editor) whenever she needs
   * fresh, free, real Sri Lanka photographs for a blog post.
   * Kavi searches Pixabay (real photos only) + Wikimedia/Openverse (+ Pexels if configured),
   * scores with Gemini, downloads & uploads permanently into `blog_image_library` so they
   * are immediately ready for the Website, Blogger.com, and Pinterest (unpinned library images).
   */
  static async curateImagesForAria(params: {
    topic: string;
    destinations?: string;
    count?: number;
  }): Promise<BlogLibraryImageDTO[]> {
    const desiredCount = Math.max(1, Math.min(4, Number(params.count) || 3));
    const rawQuery = [params.destinations || '', params.topic || '']
      .join(' ')
      .replace(/[^a-zA-Z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !/^(this|that|with|from|your|best|guide|luxury|travel|sri|lanka|private|tour|tours|trip|days|how|why|what|when|where|into|over)$/i.test(w))
      .slice(0, 3)
      .join(' ');

    const query = rawQuery ? `Sri Lanka ${rawQuery}` : 'Sri Lanka luxury landscape';

    try {
      const searchRes = await this.searchAndCurate({
        query,
        limitPerSource: 10,
        realPhotosOnly: true,
        page: 1,
        skipAuthCheck: true,
      });

      const freshCandidates = searchRes.candidates.filter(
        (c) => !c.alreadyInLibrary && c.qualityScore >= 6
      );

      const imported: BlogLibraryImageDTO[] = [];
      for (const candidate of freshCandidates) {
        if (imported.length >= desiredCount) break;
        try {
          const saved = await this.importCandidateToLibrary({
            sourceId: candidate.sourceId,
            source: candidate.source,
            imageUrl: candidate.imageUrl,
            title: candidate.suggestedTitle,
            themeTags: candidate.suggestedTags,
            photographer: candidate.photographer,
            skipAuthCheck: true,
          });
          imported.push(saved);
        } catch (impErr) {
          console.warn(`Kavi skipped candidate ${candidate.sourceId}:`, impErr);
        }
      }

      return imported;
    } catch (err) {
      console.warn('MediaCuratorService.curateImagesForAria failed (non-fatal):', err);
      return [];
    }
  }
}
