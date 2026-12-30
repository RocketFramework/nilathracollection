import sharp from 'sharp';
import { createAdminClient } from '@/utils/supabase/admin';
import { createClient } from '@/utils/supabase/server';
import { UserService } from '@/services/user.service';
import { blogPosts as staticBlogPosts, BlogPost } from '@/data/blog-posts';
import { BlogDraftOutputDTO } from '@/dtos/ai-workforce.dto';
import { AdminBlogPostDTO, BlogLibraryImageDTO } from '@/dtos/blog.dto';
import { IndexNowService } from '@/services/indexnow.service';

function formatBlogDate(isoOrDate?: string | null): string {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function normalizeSlug(slug: string): string {
  return slug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export class BlogService {
  /**
   * Returns all published blog posts, merging DB `blog_posts` rows with static `src/data/blog-posts.ts`.
   * DB posts take precedence on matching slug and are sorted newest-first.
   */
  static async getAllPublishedPosts(): Promise<BlogPost[]> {
    let dbPosts: BlogPost[] = [];
    try {
      const db = createAdminClient();
      const { data, error } = await db
        .from('blog_posts')
        .select('*')
        .eq('status', 'published')
        .order('published_at', { ascending: false });

      if (!error && data) {
        dbPosts = data.map((row: any): BlogPost => ({
          title: row.title,
          slug: row.slug,
          date: formatBlogDate(row.published_at || row.created_at),
          author: row.author || 'Nilathra Editorial',
          excerpt: row.excerpt || '',
          content: row.content || '',
          image: row.image || '/images/ceylon_tea_trails_mansion_suv.webp',
          category: row.category || 'Luxury Travel',
          readingTime: row.reading_time || '8 min read',
          keywords: Array.isArray(row.keywords) ? row.keywords : [],
          faq: Array.isArray(row.faq) ? row.faq : [],
        }));
      }
    } catch {
      // Gracefully fall back to static posts if table is not migrated yet or env is unavailable during build
    }

    const bySlug = new Map<string, BlogPost>();
    for (const post of dbPosts) {
      bySlug.set(post.slug, post);
    }
    for (const post of staticBlogPosts) {
      if (!bySlug.has(post.slug)) {
        bySlug.set(post.slug, post);
      }
    }

    return Array.from(bySlug.values()).sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
    });
  }

  static async getPostBySlug(slug: string): Promise<BlogPost | null> {
    const all = await this.getAllPublishedPosts();
    return all.find((p) => p.slug === slug) || null;
  }

  static async publishPostFromDraft(
    draft: BlogDraftOutputDTO,
    meta: { authorName?: string; sourceRunId?: string; authorAgentId?: string }
  ): Promise<{ id: string; slug: string }> {
    const db = createAdminClient();
    const slug = normalizeSlug(draft.slug || draft.title);
    if (!slug) throw new Error('A valid URL slug is required to publish.');

    const nowIso = new Date().toISOString();
    const payload = {
      slug,
      title: draft.title.trim(),
      excerpt: (draft.excerpt || '').trim(),
      content: draft.content.trim(),
      image: draft.image || '/images/ceylon_tea_trails_mansion_suv.webp',
      category: draft.category || 'Luxury Travel',
      author: meta.authorName || 'Nilathra Editorial',
      reading_time: draft.readingTime || '8 min read',
      keywords: Array.isArray(draft.keywords) ? draft.keywords : [],
      faq: Array.isArray(draft.faq) ? draft.faq : [],
      status: 'published',
      source_run_id: meta.sourceRunId || null,
      author_agent_id: meta.authorAgentId || null,
      published_at: nowIso,
      updated_at: nowIso,
    };

    const { data, error } = await db
      .from('blog_posts')
      .upsert(payload, { onConflict: 'slug' })
      .select('id, slug')
      .single();

    if (error) {
      if (error.code === '42P01') {
        throw new Error('The blog_posts table does not exist yet. Please run data/migrations/create_ai_workforce_and_blog_posts.sql in Supabase.');
      }
      throw new Error(error.message);
    }

    // Track usage for the hero image + any inline images from the uploaded Blog Media Library
    const inlineImgUrls = Array.from(
      new Set(
        [...payload.content.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)]
          .map((m) => m[1])
          .filter(Boolean)
      )
    );
    const urlsToMark = Array.from(new Set([payload.image, ...inlineImgUrls]));
    await Promise.all(urlsToMark.map((u) => this.markLibraryImageUsedByUrl(u).catch(() => {})));

    // Fire-and-forget IndexNow ping so Bing / ChatGPT Search discover the new article within minutes
    IndexNowService.submitUrls([
      `https://www.nilathra.com/blog/${slug}`,
      'https://www.nilathra.com/blog',
      'https://www.nilathra.com/llms-full.txt',
    ]).catch(() => {});

    return { id: data.id, slug: data.slug };
  }

  static async uploadBlogImage(file: File): Promise<{ url: string }> {
    if (!file) throw new Error('No image file provided.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Image is too large (max 10 MB).');

    const buffer = Buffer.from(await file.arrayBuffer());
    const lowerName = (file.name || '').toLowerCase();
    let uploadBuffer: Buffer;
    let ext = 'jpg';
    let contentType = 'image/jpeg';

    try {
      uploadBuffer = await sharp(buffer, { failOn: 'none' })
        .rotate()
        .resize({ width: 1600, withoutEnlargement: true })
        .jpeg({ quality: 88, mozjpeg: true })
        .toBuffer();
    } catch {
      // Fallback if an unusual AVIF/WebP variant cannot be transcoded by sharp
      uploadBuffer = buffer;
      if (file.type === 'image/avif' || lowerName.endsWith('.avif')) {
        ext = 'avif';
        contentType = 'image/avif';
      } else if (file.type === 'image/webp' || lowerName.endsWith('.webp')) {
        ext = 'webp';
        contentType = 'image/webp';
      } else if (file.type === 'image/png' || lowerName.endsWith('.png')) {
        ext = 'png';
        contentType = 'image/png';
      }
    }

    const db = createAdminClient();
    const filePath = `blog-images/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;

    const { error: uploadError } = await db.storage
      .from('payment-proofs')
      .upload(filePath, uploadBuffer, {
        contentType,
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadError) throw new Error(uploadError.message);

    const { data: pub } = db.storage.from('payment-proofs').getPublicUrl(filePath);
    return { url: pub.publicUrl };
  }

  /**
   * Downloads an external image URL (e.g., an expiring Facebook CDN photo),
   * optimizes it to JPEG, and stores it permanently in Supabase Storage.
   */
  static async uploadBlogImageFromUrl(sourceUrl: string): Promise<{ url: string }> {
    const cleanUrl = String(sourceUrl || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
      throw new Error('Invalid external image URL.');
    }

    const res = await fetch(cleanUrl, { redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`Failed to download source image (${res.status}).`);
    }

    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 15 * 1024 * 1024) {
      throw new Error('Downloaded image is empty or exceeds 15 MB.');
    }

    const optimizedBuffer = await sharp(Buffer.from(arrayBuf))
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();

    const db = createAdminClient();
    const filePath = `blog-images/fb_${Date.now()}_${Math.random().toString(36).slice(2, 10)}.jpg`;

    const { error: uploadError } = await db.storage
      .from('payment-proofs')
      .upload(filePath, optimizedBuffer, {
        contentType: 'image/jpeg',
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadError) throw new Error(uploadError.message);

    const { data: pub } = db.storage.from('payment-proofs').getPublicUrl(filePath);
    return { url: pub.publicUrl };
  }

  private static async assertAdminAccess(): Promise<void> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized: Please sign in.');
    }
    const roles = await UserService.resolveUserRoles(user.id);
    if (!roles.includes('admin')) {
      throw new Error('Forbidden: Blog management is restricted to Admin users.');
    }
  }

  static async listAdminBlogPosts(): Promise<AdminBlogPostDTO[]> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { data, error } = await db
      .from('blog_posts')
      .select('id, slug, title, excerpt, category, author, image, status, reading_time, published_at, created_at, source_run_id')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(error.message);
    }

    return (data || []).map((row: any): AdminBlogPostDTO => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt || '',
      category: row.category || 'Luxury Travel',
      author: row.author || 'Nilathra Editorial',
      image: row.image || '',
      status: row.status || 'published',
      reading_time: row.reading_time || '8 min read',
      published_at: row.published_at || null,
      created_at: row.created_at || null,
      source_run_id: row.source_run_id || null,
    }));
  }

  static async deleteBlogPost(id: string): Promise<{ slug: string }> {
    await this.assertAdminAccess();
    if (!id) throw new Error('Blog post ID is required.');

    const db = createAdminClient();
    const { data: existing, error: fetchErr } = await db
      .from('blog_posts')
      .select('id, slug')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      throw new Error('Blog post not found.');
    }

    const { error: deleteErr } = await db
      .from('blog_posts')
      .delete()
      .eq('id', id);

    if (deleteErr) {
      throw new Error(deleteErr.message);
    }

    return { slug: existing.slug };
  }

  /**
   * Lists uploaded Blog Media Library images (unused & least-recently-used first)
   * for Aria's Auto-Pilot and manual blog drafting.
   */
  static async listBlogLibraryImages(options?: {
    activeOnly?: boolean;
    skipAuthCheck?: boolean;
  }): Promise<BlogLibraryImageDTO[]> {
    if (!options?.skipAuthCheck) {
      await this.assertAdminAccess();
    }
    const db = createAdminClient();
    let query = db
      .from('blog_image_library')
      .select('*')
      .order('used_count', { ascending: true })
      .order('last_used_at', { ascending: true, nullsFirst: true })
      .order('created_at', { ascending: false });

    if (options?.activeOnly) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (error) {
      if (error.code === '42P01') return [];
      throw new Error(error.message);
    }

    return (data || []).map((row: any): BlogLibraryImageDTO => ({
      id: row.id,
      image_url: row.image_url,
      title: row.title,
      theme_tags: row.theme_tags || '',
      used_count: Number(row.used_count || 0),
      last_used_at: row.last_used_at || null,
      pinterest_published_at: row.pinterest_published_at || null,
      pinterest_pin_url: row.pinterest_pin_url || null,
      is_active: row.is_active !== false,
      created_at: row.created_at,
    }));
  }

  static async addBlogLibraryImage(params: {
    file: File;
    title: string;
    themeTags?: string;
    skipAuthCheck?: boolean;
  }): Promise<BlogLibraryImageDTO> {
    if (!params.skipAuthCheck) {
      await this.assertAdminAccess();
    }
    const { url } = await this.uploadBlogImage(params.file);
    const db = createAdminClient();

    const cleanTitle =
      String(params.title || '').trim() ||
      params.file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() ||
      'Luxury Sri Lanka Photo';

    const { data, error } = await db
      .from('blog_image_library')
      .insert({
        image_url: url,
        title: cleanTitle,
        theme_tags: String(params.themeTags || '').trim(),
        used_count: 0,
        is_active: true,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '42P01') {
        throw new Error('Please run data/migrations/create_blog_image_library.sql in Supabase first.');
      }
      throw new Error(error.message);
    }

    return {
      id: data.id,
      image_url: data.image_url,
      title: data.title,
      theme_tags: data.theme_tags || '',
      used_count: Number(data.used_count || 0),
      last_used_at: data.last_used_at || null,
      is_active: data.is_active !== false,
      created_at: data.created_at,
    };
  }

  static async addBlogLibraryExternalImage(params: {
    imageUrl: string;
    title: string;
    themeTags?: string;
    skipAuthCheck?: boolean;
  }): Promise<BlogLibraryImageDTO> {
    if (!params.skipAuthCheck) {
      await this.assertAdminAccess();
    }
    const cleanUrl = String(params.imageUrl || '').trim();
    if (!cleanUrl) throw new Error('Image URL is required.');
    const cleanTitle = String(params.title || '').trim() || 'Luxury Sri Lanka Photo';

    const db = createAdminClient();
    const { data, error } = await db
      .from('blog_image_library')
      .insert({
        image_url: cleanUrl,
        title: cleanTitle,
        theme_tags: String(params.themeTags || '').trim(),
        used_count: 0,
        is_active: true,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return {
      id: data.id,
      image_url: data.image_url,
      title: data.title,
      theme_tags: data.theme_tags || '',
      used_count: Number(data.used_count || 0),
      last_used_at: data.last_used_at || null,
      pinterest_published_at: data.pinterest_published_at || null,
      pinterest_pin_url: data.pinterest_pin_url || null,
      is_active: data.is_active !== false,
      created_at: data.created_at,
    };
  }

  static async updateBlogLibraryImage(
    id: string,
    updates: { title: string; themeTags: string }
  ): Promise<BlogLibraryImageDTO> {
    await this.assertAdminAccess();
    const cleanTitle = String(updates.title || '').trim();
    if (!cleanTitle) throw new Error('Photo title cannot be empty.');
    const cleanTags = String(updates.themeTags || '').trim();

    const db = createAdminClient();
    const { data, error } = await db
      .from('blog_image_library')
      .update({
        title: cleanTitle,
        theme_tags: cleanTags,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message || 'Failed to update media library image.');

    return {
      id: data.id,
      image_url: data.image_url,
      title: data.title,
      theme_tags: data.theme_tags || '',
      used_count: Number(data.used_count || 0),
      last_used_at: data.last_used_at || null,
      pinterest_published_at: data.pinterest_published_at || null,
      pinterest_pin_url: data.pinterest_pin_url || null,
      is_active: data.is_active !== false,
      created_at: data.created_at,
    };
  }

  static async deleteBlogLibraryImage(id: string): Promise<void> {
    await this.assertAdminAccess();
    const db = createAdminClient();
    const { error } = await db.from('blog_image_library').delete().eq('id', id);
    if (error) throw new Error(error.message);
  }

  static async markLibraryImageUsedByUrl(imageUrl?: string | null): Promise<void> {
    const cleanUrl = String(imageUrl || '').trim();
    if (!cleanUrl || !cleanUrl.startsWith('http')) return;
    const db = createAdminClient();
    const { data: match } = await db
      .from('blog_image_library')
      .select('id, used_count')
      .eq('image_url', cleanUrl)
      .maybeSingle();

    if (!match?.id) return;
    const nowIso = new Date().toISOString();
    await db
      .from('blog_image_library')
      .update({
        used_count: Number(match.used_count || 0) + 1,
        last_used_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', match.id);
  }
}
