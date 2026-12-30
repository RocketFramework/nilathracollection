import fs from 'fs';
import path from 'path';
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

const SITE_ORIGIN = 'https://www.nilathra.com';
const IMPORTED_LEDGER_KEY = 'media_curator_imported_sources';
const UNSPLASH_UTM = 'utm_source=nilathra_collection&utm_medium=referral';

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
  downloadLocation?: string | null;
  rawDescription: string;
  isAiGenerated?: boolean;
}

interface LocalAssetEntry {
  relPath: string; // e.g. /images/activities/hot_air_ballooning_1.png
  cleanLabel: string;
  searchHaystack: string;
}

let cachedLocalAssets: LocalAssetEntry[] | null = null;

function scanLocalSiteImages(): LocalAssetEntry[] {
  if (cachedLocalAssets) return cachedLocalAssets;

  const imagesRoot = path.join(process.cwd(), 'public', 'images');
  const results: LocalAssetEntry[] = [];
  const skipDirs = new Set(['logo', 'logos', 'icons', 'avatars', 'team', 'payment', 'qr']);
  const validExt = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

  function walk(dir: string, relPrefix: string) {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        if (skipDirs.has(entry.name.toLowerCase())) continue;
        walk(path.join(dir, entry.name), `${relPrefix}/${entry.name}`);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!validExt.has(ext)) continue;
        const lower = entry.name.toLowerCase();
        if (lower.includes('logo') || lower.includes('icon') || lower.includes('favicon')) continue;
        const relPath = `${relPrefix}/${entry.name}`;
        const cleanLabel = entry.name
          .replace(/\.[^.]+$/, '')
          .replace(/_\d{10,}$/g, '')
          .replace(/[_-]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        results.push({
          relPath,
          cleanLabel: cleanLabel || 'Nilathra Sri Lanka Scene',
          searchHaystack: `${relPrefix} ${cleanLabel}`.toLowerCase(),
        });
      }
    }
  }

  walk(imagesRoot, '/images');
  cachedLocalAssets = results;
  return results;
}

export class MediaCuratorService {
  static getSourcesStatus(): MediaCuratorSourcesStatusDTO {
    return {
      unsplash: Boolean(process.env.UNSPLASH_ACCESS_KEY?.trim()),
      facebookPage: Boolean(
        process.env.FACEBOOK_PAGE_ID?.trim() && process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()
      ),
      pixabay: Boolean(process.env.PIXABAY_API_KEY?.trim()),
      siteLocalCount: scanLocalSiteImages().length,
      wikimedia: true,
      pexels: Boolean(process.env.PEXELS_API_KEY?.trim()),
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
          setting_value: JSON.stringify(Array.from(set).slice(-1500)),
        },
        { onConflict: 'setting_key' }
      );
  }

  /**
   * Unsplash API (human-curated search only — compliant with Unsplash CDN hotlinking,
   * download_location tracking, and UTM photographer attribution).
   */
  private static async searchUnsplash(
    query: string,
    perPage: number,
    page = 1
  ): Promise<RawPhotoCandidate[]> {
    const key = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!key) return [];
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&orientation=landscape&per_page=${Math.min(perPage, 25)}&page=${page}`,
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
      return results
        .map((p: any): RawPhotoCandidate => {
          const userLink = p?.user?.links?.html ? `${p.user.links.html}?${UNSPLASH_UTM}` : null;
          const photoLink = p?.links?.html ? `${p.links.html}?${UNSPLASH_UTM}` : null;
          return {
            sourceId: `unsplash:${p.id}`,
            source: 'unsplash',
            imageUrl: String(p?.urls?.regular || ''),
            thumbnailUrl: String(p?.urls?.small || p?.urls?.regular || ''),
            width: Number(p?.width || 0),
            height: Number(p?.height || 0),
            photographer: String(p?.user?.name || 'Unsplash Photographer'),
            photographerUrl: userLink,
            sourcePageUrl: photoLink,
            downloadLocation: p?.links?.download_location ? String(p.links.download_location) : null,
            rawDescription: String(p?.alt_description || p?.description || query).trim(),
          };
        })
        .filter((p: RawPhotoCandidate) => Boolean(p.imageUrl));
    } catch {
      return [];
    }
  }

  /**
   * Strictly READ-ONLY photo extraction from the Nilathra Collection Facebook Page
   * (including multi-photo album subattachments). Never posts or modifies Facebook.
   */
  private static async searchFacebookPagePhotos(
    query: string,
    limit: number,
    page = 1
  ): Promise<RawPhotoCandidate[]> {
    const pageId = process.env.FACEBOOK_PAGE_ID?.trim();
    const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
    if (!pageId || !token) return [];

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(pageId)}/posts`);
      url.searchParams.set(
        'fields',
        'id,message,full_picture,permalink_url,attachments{media{image{src,width,height}},subattachments{media{image{src,width,height}}}}'
      );
      url.searchParams.set('limit', '30');
      url.searchParams.set('access_token', token);

      const res = await fetch(url.toString(), { signal: controller.signal, cache: 'no-store' });
      clearTimeout(timeout);
      if (!res.ok) return [];
      const json = await res.json();
      const posts: any[] = Array.isArray(json?.data) ? json.data : [];

      const stopWords = new Set(['sri', 'lanka', 'the', 'and', 'for', 'with', 'luxury', 'travel', 'tour', 'best']);
      const tokens = query
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w));

      const allPhotos: Array<{ candidate: RawPhotoCandidate; score: number }> = [];
      const seenUrls = new Set<string>();

      for (const post of posts) {
        const postId = String(post?.id || '');
        const message = String(post?.message || '').trim();
        const permalink = post?.permalink_url ? String(post.permalink_url) : null;
        if (!postId) continue;

        const lowerMsg = message.toLowerCase();
        let relevance = 1;
        for (const t of tokens) {
          if (lowerMsg.includes(t)) relevance += 4;
        }

        const photoEntries: Array<{ url: string; width: number; height: number }> = [];
        const attachments = Array.isArray(post?.attachments?.data) ? post.attachments.data : [];
        for (const att of attachments) {
          const subData = Array.isArray(att?.subattachments?.data) ? att.subattachments.data : [];
          if (subData.length > 0) {
            for (const sub of subData) {
              const img = sub?.media?.image;
              if (img?.src) {
                photoEntries.push({
                  url: String(img.src),
                  width: Number(img.width || 0),
                  height: Number(img.height || 0),
                });
              }
            }
          } else if (att?.media?.image?.src) {
            photoEntries.push({
              url: String(att.media.image.src),
              width: Number(att.media.image.width || 0),
              height: Number(att.media.image.height || 0),
            });
          }
        }
        if (photoEntries.length === 0 && post?.full_picture) {
          photoEntries.push({ url: String(post.full_picture), width: 0, height: 0 });
        }

        photoEntries.forEach((entry, idx) => {
          if (!entry.url || seenUrls.has(entry.url)) return;
          seenUrls.add(entry.url);
          allPhotos.push({
            score: relevance,
            candidate: {
              sourceId: `facebook_page:${postId}:${idx}`,
              source: 'facebook_page',
              imageUrl: entry.url,
              thumbnailUrl: entry.url,
              width: entry.width,
              height: entry.height,
              photographer: 'Nilathra Collection (Facebook Page)',
              photographerUrl: permalink,
              sourcePageUrl: permalink,
              rawDescription: message.slice(0, 180) || 'Nilathra Collection Sri Lanka Facebook Page photo',
            },
          });
        });
      }

      allPhotos.sort((a, b) => b.score - a.score);
      const start = (Math.max(1, page) - 1) * limit;
      return allPhotos.slice(start, start + limit).map((x) => x.candidate);
    } catch {
      return [];
    }
  }

  /**
   * Searches Nilathra Collection's own curated local photos inside `public/images/` (639+ assets).
   */
  private static searchLocalSitePhotos(
    query: string,
    limit: number,
    page = 1
  ): RawPhotoCandidate[] {
    const assets = scanLocalSiteImages();
    if (assets.length === 0) return [];

    const stopWords = new Set(['sri', 'lanka', 'the', 'and', 'for', 'with', 'luxury', 'travel', 'tour', 'best']);
    const tokens = query
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !stopWords.has(w));

    const scored = assets
      .map((a) => {
        let score = 0;
        for (const t of tokens) {
          if (a.searchHaystack.includes(t)) score += 3;
        }
        if (tokens.length === 0) score = 1;
        return { asset: a, score };
      })
      .filter((item) => item.score > 0);

    scored.sort((a, b) => b.score - a.score);
    const start = (Math.max(1, page) - 1) * limit;
    const slice = scored.slice(start, start + limit);

    return slice.map(({ asset }) => {
      const fullUrl = `${SITE_ORIGIN}${asset.relPath}`;
      return {
        sourceId: `site_local:${asset.relPath}`,
        source: 'site_local',
        imageUrl: fullUrl,
        thumbnailUrl: asset.relPath,
        width: 1600,
        height: 1067,
        photographer: 'Nilathra Collection',
        photographerUrl: SITE_ORIGIN,
        sourcePageUrl: fullUrl,
        rawDescription: `${asset.cleanLabel} — Nilathra Collection Sri Lanka`,
      };
    });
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

  private static async scoreAndTagCandidates(
    query: string,
    rawCandidates: RawPhotoCandidate[],
    importedLedger: Set<string>
  ): Promise<CuratedPhotoCandidateDTO[]> {
    if (rawCandidates.length === 0) return [];

    const fallbackMap = new Map<string, { title: string; tags: string; score: number; reason: string }>();
    for (const c of rawCandidates) {
      const defaultScore =
        c.source === 'unsplash' || c.source === 'site_local' || c.source === 'facebook_page'
          ? 9
          : c.source === 'pexels'
            ? 8
            : 7;
      fallbackMap.set(c.sourceId, {
        title: c.rawDescription.slice(0, 80) || query,
        tags: `${query.toLowerCase()}, sri lanka, luxury travel`,
        score: defaultScore,
        reason:
          c.source === 'facebook_page'
            ? 'Original Nilathra Collection Facebook Page photograph (read-only).'
            : c.source === 'site_local'
              ? 'Curated Nilathra Collection local Sri Lanka photograph.'
              : 'High-resolution landscape travel photograph matching topic.',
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
For the search topic "${query}", evaluate each candidate photo's metadata below and return JSON:
{ "items": [{ "sourceId": string, "suggestedTitle": string (crisp luxury editorial title, 4-9 words), "suggestedTags": string (comma-separated lowercase tags including Sri Lanka region/theme), "qualityScore": number (1-10), "qualityReason": string (short 1-sentence reason) }] }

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
          downloadLocation: c.downloadLocation,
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
    const limit = Math.max(6, Math.min(24, Number(params.limitPerSource) || 12));
    const page = Math.max(1, Number(params.page) || 1);
    const realPhotosOnly = params.realPhotosOnly !== false;
    const requested = new Set<MediaCuratorSource>(
      params.sources && params.sources.length > 0
        ? params.sources
        : ['unsplash', 'facebook_page', 'site_local', 'pixabay', 'wikimedia_commons']
    );

    const sourcesStatus = this.getSourcesStatus();
    const [unsplash, fbPhotos, siteLocal, pexels, pixabay, wikimedia, importedLedger] = await Promise.all([
      requested.has('unsplash') && sourcesStatus.unsplash && !params.skipAuthCheck
        ? this.searchUnsplash(searchQuery, limit, page)
        : Promise.resolve([]),
      requested.has('facebook_page') && sourcesStatus.facebookPage
        ? this.searchFacebookPagePhotos(cleanQuery, limit, page)
        : Promise.resolve([]),
      requested.has('site_local')
        ? Promise.resolve(this.searchLocalSitePhotos(cleanQuery, limit, page))
        : Promise.resolve([]),
      requested.has('pexels') && sourcesStatus.pexels
        ? this.searchPexels(searchQuery, limit, page)
        : Promise.resolve([]),
      requested.has('pixabay') && sourcesStatus.pixabay
        ? this.searchPixabay(searchQuery, limit, realPhotosOnly, page)
        : Promise.resolve([]),
      requested.has('wikimedia_commons')
        ? this.searchWikimedia(searchQuery, limit, page)
        : Promise.resolve([]),
      this.readImportedLedger(),
    ]);

    const combined = [...unsplash, ...fbPhotos, ...siteLocal, ...pexels, ...pixabay, ...wikimedia];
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
    downloadLocation?: string | null;
    skipAuthCheck?: boolean;
  }): Promise<BlogLibraryImageDTO> {
    if (!params.skipAuthCheck) {
      await AiWorkforceService.assertAdminAccess();
    }

    const cleanUrl = String(params.imageUrl || '').trim();
    if (!cleanUrl.startsWith('http')) {
      throw new Error('Invalid source image URL.');
    }

    // 1. Unsplash: MUST hotlink Unsplash CDN URL + ping download_location + attribute photographer
    if (params.source === 'unsplash') {
      const unsplashKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
      if (params.downloadLocation && unsplashKey) {
        try {
          await fetch(params.downloadLocation, {
            headers: { Authorization: `Client-ID ${unsplashKey}` },
          });
        } catch {
          // non-fatal tracking ping
        }
      }
      const creditTag = params.photographer
        ? `Photo by ${params.photographer} on Unsplash`
        : 'Photo on Unsplash';
      const finalTags = [params.themeTags.trim(), creditTag].filter(Boolean).join(', ');
      const saved = await BlogService.addBlogLibraryExternalImage({
        imageUrl: cleanUrl,
        title: params.title.trim() || 'Luxury Sri Lanka Scene',
        themeTags: finalTags,
        skipAuthCheck: params.skipAuthCheck,
      });
      await this.recordImportedKey(params.sourceId);
      await this.recordImportedKey(cleanUrl);
      return saved;
    }

    // 2. Local Site Photos (already hosted permanently on https://www.nilathra.com/images/...)
    if (params.source === 'site_local') {
      const finalTags = [params.themeTags.trim(), 'nilathra collection'].filter(Boolean).join(', ');
      const saved = await BlogService.addBlogLibraryExternalImage({
        imageUrl: cleanUrl,
        title: params.title.trim() || 'Nilathra Collection Sri Lanka',
        themeTags: finalTags,
        skipAuthCheck: params.skipAuthCheck,
      });
      await this.recordImportedKey(params.sourceId);
      await this.recordImportedKey(cleanUrl);
      return saved;
    }

    // 3. Pixabay / Pexels / Wikimedia: download, optimize via sharp, host permanently in Supabase Storage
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
      params.source === 'facebook_page'
        ? 'nilathra facebook'
        : params.source === 'pexels'
          ? 'pexels'
          : params.source === 'pixabay'
            ? 'pixabay'
            : 'wikimedia';
    const creditTag =
      params.source === 'facebook_page'
        ? 'nilathra collection'
        : params.photographer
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
   * Agent-to-agent handoff for unattended Aria auto-publish cron.
   * Respects Unsplash's non-automated guideline by using Local Site Photos + Pixabay (real photos only) + Wikimedia/Openverse.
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
        sources: ['facebook_page', 'site_local', 'pixabay', 'wikimedia_commons'],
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
