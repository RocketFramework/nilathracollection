import { BlogDraftOutputDTO } from '@/dtos/ai-workforce.dto';
import { BloggerPublisherService } from '@/services/blogger-publisher.service';
import { PinterestPublisherService } from '@/services/pinterest-publisher.service';
import { IndexNowService } from '@/services/indexnow.service';

const SITE_ORIGIN = 'https://www.nilathra.com';

export interface BlogSyndicationResult {
  sent: boolean;
  skipped?: boolean;
  canonicalUrl: string;
  pinterestRssUrl: string;
  bloggerPublished?: boolean;
  bloggerPostUrl?: string;
  bloggerBlogName?: string | null;
  bloggerError?: string;
  pinterestPublished?: boolean;
  pinterestPinUrl?: string;
  pinterestBoardName?: string | null;
  pinterestError?: string;
  indexNowSubmitted?: boolean;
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
   * Syndicates a newly published Nilathra Journal post directly from Vercel (no Make.com required):
   * 1) Google Blogger API v3 (direct publish with teaser HTML, hero image, canonical backlink & labels)
   * 2) Pinterest native RSS auto-publish via https://www.nilathra.com/blog/rss.xml
   * 3) Optional legacy webhook if BLOG_SYNDICATION_WEBHOOK_URL is still configured.
   */
  static async syndicateBlogPost(
    draft: BlogDraftOutputDTO,
    slug: string
  ): Promise<BlogSyndicationResult> {
    const canonicalUrl = `${SITE_ORIGIN}/blog/${slug.replace(/^\/+/, '')}`;
    const pinterestRssUrl = `${SITE_ORIGIN}/blog/rss.xml`;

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
      .slice(0, 500);

    const inlineImages = Array.from(
      new Set(
        [...(draft.content || '').matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)]
          .map((m) => ({ alt: m[1] || draft.title, url: this.toAbsoluteUrl(m[2]) }))
          .filter((img) => img.url !== heroImageUrl)
      )
    ).slice(0, 2);

    const ytMatch = (draft.content || '').match(
      /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
    );
    const youtubeHtml = ytMatch?.[1]
      ? `<p><iframe width="560" height="315" src="https://www.youtube.com/embed/${escapeHtml(ytMatch[1])}" title="${escapeHtml(draft.title)}" frameborder="0" allowfullscreen style="max-width:100%;border-radius:8px;"></iframe></p>`
      : '';

    const inlineImagesHtml = inlineImages
      .map(
        (img) =>
          `<p><img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.alt)}" style="max-width:100%;border-radius:8px;" /></p>`
      )
      .join('\n');

    const teaserHtml = [
      `<p><img src="${escapeHtml(heroImageUrl)}" alt="${escapeHtml(draft.title)}" style="max-width:100%;border-radius:8px;" /></p>`,
      excerpt ? `<p>${escapeHtml(excerpt)}</p>` : '',
      youtubeHtml,
      inlineImagesHtml,
      `<p><strong><a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener">Read the full luxury guide on Nilathra Collection &rarr;</a></strong></p>`,
      `<p><em>Curated by <a href="${SITE_ORIGIN}" target="_blank" rel="noopener">Nilathra Collection</a> — Sri Lanka&apos;s independent ultra-luxury DMC &amp; private concierge.</em></p>`,
    ]
      .filter(Boolean)
      .join('\n');

    // 1. Direct Google Blogger API v3 publish (when connected) + IndexNow instant ping (Bing / ChatGPT Search)
    let indexNowSubmitted = false;
    try {
      const idxRes = await IndexNowService.submitUrls([
        canonicalUrl,
        `${SITE_ORIGIN}/blog`,
        `${SITE_ORIGIN}/llms-full.txt`,
      ]);
      indexNowSubmitted = idxRes.submitted;
    } catch {
      // non-fatal
    }

    let bloggerPublished = false;
    let bloggerPostUrl: string | undefined;
    let bloggerBlogName: string | null | undefined;
    let bloggerError: string | undefined;

    try {
      const bloggerStatus = await BloggerPublisherService.getConnectionStatus();
      if (bloggerStatus.connected) {
        const bRes = await BloggerPublisherService.publishPost({
          title: draft.title,
          contentHtml: teaserHtml,
          labels: tags,
        });
        bloggerPublished = bRes.published;
        bloggerPostUrl = bRes.postUrl;
        bloggerBlogName = bRes.blogName;
        bloggerError = bRes.error;
      }
    } catch (err: any) {
      bloggerError = err?.message || 'Blogger publish failed';
      console.error('Direct Blogger publish error:', err);
    }

    // 1b. Direct Pinterest API v5 Pin publish (when connected)
    let pinterestPublished = false;
    let pinterestPinUrl: string | undefined;
    let pinterestBoardName: string | null | undefined;
    let pinterestError: string | undefined;

    try {
      const pinterestStatus = await PinterestPublisherService.getConnectionStatus();
      if (pinterestStatus.connected) {
        const pRes = await PinterestPublisherService.createPin({
          title: draft.title.slice(0, 100),
          description: socialCaption,
          link: canonicalUrl,
          imageUrl: heroImageUrl,
          altText: draft.title,
        });
        pinterestPublished = pRes.published;
        pinterestPinUrl = pRes.pinUrl;
        pinterestBoardName = pRes.boardName;
        pinterestError = pRes.error;
      }
    } catch (err: any) {
      pinterestError = err?.message || 'Pinterest publish failed';
      console.error('Direct Pinterest publish error:', err);
    }

    // 2. Optional legacy Make.com webhook (only if BLOG_SYNDICATION_WEBHOOK_URL is explicitly set)
    let webhookSent = false;
    let webhookTarget: 'BLOG_SYNDICATION_WEBHOOK_URL' | 'LINKEDIN_WEBHOOK_URL' | undefined;
    const cfg = this.getWebhookConfig();
    if (cfg.url && cfg.target) {
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'blog_syndication',
          company: 'Nilathra Collection',
          title: draft.title.slice(0, 100),
          commentary: socialCaption,
          hook: excerpt,
          body: teaserHtml,
          hashtags: tags,
          linkUrl: canonicalUrl,
          imageUrl: heroImageUrl,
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
      webhookSent = true;
      webhookTarget = cfg.target;
    }

    // If both direct channels failed and no webhook was sent, surface the error clearly
    if (!bloggerPublished && !pinterestPublished && !webhookSent && (bloggerError || pinterestError)) {
      const errs = [
        bloggerError ? `Blogger: ${bloggerError}` : null,
        pinterestError ? `Pinterest: ${pinterestError}` : null,
      ].filter(Boolean);
      throw new Error(`Blog syndication failed — ${errs.join(' | ')}`);
    }

    return {
      sent: bloggerPublished || pinterestPublished || webhookSent,
      skipped: !bloggerPublished && !pinterestPublished && !webhookSent,
      canonicalUrl,
      pinterestRssUrl,
      bloggerPublished,
      bloggerPostUrl,
      bloggerBlogName,
      bloggerError,
      pinterestPublished,
      pinterestPinUrl,
      pinterestBoardName,
      pinterestError,
      indexNowSubmitted,
      webhookTarget,
    };
  }
}
