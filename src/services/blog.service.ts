import sharp from 'sharp';
import { createAdminClient } from '@/utils/supabase/admin';
import { blogPosts as staticBlogPosts, BlogPost } from '@/data/blog-posts';
import { BlogDraftOutputDTO } from '@/dtos/ai-workforce.dto';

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

    return { id: data.id, slug: data.slug };
  }

  static async uploadBlogImage(file: File): Promise<{ url: string }> {
    if (!file) throw new Error('No image file provided.');
    if (file.size > 10 * 1024 * 1024) throw new Error('Image is too large (max 10 MB).');

    const buffer = Buffer.from(await file.arrayBuffer());
    const optimizedBuffer = await sharp(buffer)
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer();

    const db = createAdminClient();
    const filePath = `blog-images/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.jpg`;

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
}
