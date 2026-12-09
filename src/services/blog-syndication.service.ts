import { BlogDraftOutputDTO } from '@/dtos/ai-workforce.dto';

const SITE_ORIGIN = 'https://www.nilathra.com';

export interface BlogSyndicationResult {
  sent: boolean;
  skipped?: boolean;
  canonicalUrl: string;
  webhookTarget?: 'BLOG_SYNDICATION_WEBHOOK_URL' | 'LINKEDIN_WEBHOOK_URL';
}

function escapeHtml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class BlogSyndicationService {
  static getWebhookConfig(): {
    url: string;
    target: 'BLOG_SYNDICATION_WEBHOOK_URL' | 'LINKEDIN_WEBHOOK_URL' | null;
  } {
    const dedicated = process.env.BLOG_SYNDICATION_WEBHOOK_URL?.trim();
    if (dedicated) return { url: dedicated, target: 'BLOG_SYNDICATION_WEBHOOK_URL' };
    const shared = process.env.LINKEDIN_WEBHOOK_URL?.trim();
    if (shared) return { url: shared, target: 'LINKEDIN_WEBHOOK_URL' };
    return { url: '', target: null };
  }

  private static toAbsoluteUrl(url?: string | null): string {
    if (!url) return `${SITE_ORIGIN}/images/hero/hatton-tea-estate-v3.webp`;
    if (/^https?:\/\//i.test(url)) return url;
    return `${SITE_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
  }

  private static buildTags(draft: BlogDraftOutputDTO): string[] {
    const raw = [
      ...(Array.isArray(draft.keywords) ? draft.keywords : []),
      draft.category || '',
      'Sri Lanka Luxury Travel',
      'Nilathra Collection',
    ];
    const unique: string[] = [];
    for (const item of raw) {
      const clean = String(item || '').trim().slice(0, 30);
      if (!clean) continue;
      if (!unique.some((u) => u.toLowerCase() === clean.toLowerCase())) {
        unique.push(clean);
      }
      if (unique.length >= 6) break;
    }
    return unique;
  }

  /**
   * Sends a structured `blog_published` event to Make.com (reusing LINKEDIN_WEBHOOK_URL
   * or dedicated BLOG_SYNDICATION_WEBHOOK_URL) for Pinterest, Facebook, Blogger,
   * WordPress.com, and Beehiiv syndication.
   */
  static async syndicateBlogPost(
    draft: BlogDraftOutputDTO,
    slug: string
  ): Promise<BlogSyndicationResult> {
    const canonicalUrl = `${SITE_ORIGIN}/blog/${slug.replace(/^\/+/, '')}`;
    const cfg = this.getWebhookConfig();
    if (!cfg.url || !cfg.target) {
      return { sent: false, skipped: true, canonicalUrl };
    }

    const heroImageUrl = this.toAbsoluteUrl(draft.image);
    const tags = this.buildTags(draft);
    const hashtags = tags
      .slice(0, 5)
      .map((t) => `#${t.replace(/[^a-zA-Z0-9]+/g, '')}`)
      .filter((h) => h.length > 1)
      .join(' ');

    const excerpt = (draft.excerpt || '').trim();
    const socialCaption = [
      excerpt || draft.title,
      `Read the full luxury guide on Nilathra Collection: ${canonicalUrl}`,
      hashtags,
    ]
      .filter(Boolean)
      .join('\n\n')
      .slice(0, 500); // Fits Pinterest's 500-char description limit cleanly

    const teaserHtml = [
      `<p><img src="${escapeHtml(heroImageUrl)}" alt="${escapeHtml(draft.title)}" style="max-width:100%;border-radius:8px;" /></p>`,
      excerpt ? `<p>${escapeHtml(excerpt)}</p>` : '',
      `<p><strong><a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener">Read the full luxury guide on Nilathra Collection &rarr;</a></strong></p>`,
      `<p><em>Curated by <a href="${SITE_ORIGIN}" target="_blank" rel="noopener">Nilathra Collection</a> — Sri Lanka&apos;s independent ultra-luxury DMC &amp; private concierge.</em></p>`,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // Unified Make.com schema (matches LinkedIn webhook fields cleanly with zero redetermination needed)
        target: 'blog_syndication',
        company: 'Nilathra Collection',
        title: draft.title.slice(0, 100), // Fits Pinterest's 100-char title limit cleanly
        commentary: socialCaption,        // Pinterest Description / Facebook Post
        hook: excerpt,
        body: teaserHtml,                 // Blogger / WordPress.com / Beehiiv teaser HTML
        hashtags: tags,
        linkUrl: canonicalUrl,            // Pinterest Link / Facebook Link
        imageUrl: heroImageUrl,           // Pinterest Image URL
        // Extra explicit fields
        eventType: 'blog_published',
        source: 'nilathra-ai-workforce',
        agent: 'aria-blog-writer',
        fullTitle: draft.title,
        slug,
        canonicalUrl,
        heroImageUrl,
        excerpt,
        socialCaption,
        teaserHtml,
        category: draft.category || 'Luxury Travel',
        tags,
        tagsCsv: tags.join(', '),
        publishedAt: new Date().toISOString(),
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Blog syndication webhook failed (${res.status}): ${errBody || res.statusText}`);
    }

    return {
      sent: true,
      canonicalUrl,
      webhookTarget: cfg.target,
    };
  }
}
