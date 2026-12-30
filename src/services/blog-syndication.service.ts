import { GoogleGenerativeAI } from '@google/generative-ai';
import { BlogDraftOutputDTO } from '@/dtos/ai-workforce.dto';
import { BloggerPublisherService } from '@/services/blogger-publisher.service';
import { PinterestPublisherService } from '@/services/pinterest-publisher.service';
import { WordPressPublisherService } from '@/services/wordpress-publisher.service';
import { TumblrPublisherService } from '@/services/tumblr-publisher.service';
import { IndexNowService } from '@/services/indexnow.service';
import { createAdminClient } from '@/utils/supabase/admin';

const SITE_ORIGIN = 'https://www.nilathra.com';
const PINTEREST_PINNED_LEDGER_KEY = 'pinterest_published_media_urls';

function normalizeImageUrl(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed.replace(/\/+$/, '');
  return `${SITE_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`.replace(/\/+$/, '');
}

export interface BlogSyndicationResult {
  sent: boolean;
  skipped?: boolean;
  canonicalUrl: string;
  pinterestRssUrl: string;
  bloggerPublished?: boolean;
  bloggerPostUrl?: string;
  bloggerBlogName?: string | null;
  bloggerError?: string;
  wordpressPublished?: boolean;
  wordpressPostUrl?: string;
  wordpressBlogName?: string | null;
  wordpressError?: string;
  tumblrPublished?: boolean;
  tumblrPostUrl?: string;
  tumblrBlogName?: string | null;
  tumblrError?: string;
  pinterestPublished?: boolean;
  pinterestPinUrl?: string;
  pinterestPinUrls?: string[];
  pinterestPinsCount?: number;
  pinterestSkippedReason?: string;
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

interface ChannelVariant {
  title: string;
  introParagraphs: string[];
  bullets?: string[];
  pullQuote?: string;
  ctaLabel: string;
}

export class BlogSyndicationService {
  private static async generateChannelVariants(
    draft: BlogDraftOutputDTO,
    canonicalUrl: string
  ): Promise<{ blogger: ChannelVariant; wordpress: ChannelVariant; tumblr: ChannelVariant }> {
    const cleanTitle = (draft.title || 'Sri Lanka Luxury Travel Guide').trim();
    const cleanExcerpt = (draft.excerpt || '').trim();
    const plainBody = (draft.content || '')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/[#*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2600);

    const h2s = [...(draft.content || '').matchAll(/^##\s+(.+)$/gm)]
      .map((m) => m[1].replace(/[*_`#]/g, '').trim())
      .filter(Boolean)
      .slice(0, 4);

    const fallback: { blogger: ChannelVariant; wordpress: ChannelVariant; tumblr: ChannelVariant } = {
      blogger: {
        title: `${cleanTitle} — Insider Planning Notes`,
        introParagraphs: [
          cleanExcerpt || `Planning a bespoke Sri Lanka escape around ${cleanTitle}? Here is our practical briefing from the ground.`,
        ],
        bullets: h2s.slice(0, 3),
        ctaLabel: 'Explore the complete planning guide on Nilathra Collection',
      },
      wordpress: {
        title: `Sri Lanka Journal: ${cleanTitle}`,
        introParagraphs: [
          cleanExcerpt || `A closer look at ${cleanTitle}, curated by Nilathra Collection's senior travel directors in Sri Lanka.`,
        ],
        pullQuote: h2s[0] || cleanTitle,
        ctaLabel: 'Read the full editorial feature on Nilathra Collection',
      },
      tumblr: {
        title: `Postcard from Sri Lanka — ${cleanTitle}`,
        introParagraphs: [
          cleanExcerpt || `A visual note from Sri Lanka: ${cleanTitle}, curated by Nilathra Collection.`,
        ],
        ctaLabel: 'Read the full Sri Lanka story on Nilathra Collection',
      },
    };

    const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!geminiKey) return fallback;

    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.7,
        },
      });

      const prompt = `You are Aria, Senior Travel Editor for Nilathra Collection (${canonicalUrl}).
Create THREE COMPLETELY DIFFERENT human-written syndication teasers for the same Sri Lanka travel article so that Blogger.com, WordPress.com, and Tumblr NEVER share duplicate headlines or duplicate paragraphs.
STRICTLY avoid AI clichés ("nestled", "tapestry", "delve", "unveil", "embark on a journey", "hidden gem", "in conclusion").

Article Title: ${cleanTitle}
Category: ${draft.category || 'Luxury Travel'}
Excerpt: ${cleanExcerpt}
Article Context: ${plainBody}

Return ONLY valid JSON:
{
  "blogger": {
    "title": "Distinct practical/insider headline (different wording from original, WordPress & Tumblr)",
    "introParagraphs": ["Paragraph 1: practical traveler angle, timing or logistics hook (50-80 words)", "Paragraph 2: concrete Sri Lanka tip or seasonal nuance (50-80 words)"],
    "bullets": ["3 concise, useful takeaway bullets"],
    "ctaLabel": "Natural anchor text inviting reader to the full guide on Nilathra Collection"
  },
  "wordpress": {
    "title": "Distinct evocative magazine-style headline (different wording from original, Blogger & Tumblr)",
    "introParagraphs": ["Paragraph 1: vivid sensory scene or storytelling opening (55-85 words)", "Paragraph 2: who this experience fits best & why it stands apart (55-85 words)"],
    "pullQuote": "One memorable, quotable editorial sentence (15-28 words)",
    "ctaLabel": "Natural anchor text inviting reader to read the complete feature on Nilathra Collection"
  },
  "tumblr": {
    "title": "Short, poetic visual-journal headline (different wording from original, Blogger & WordPress)",
    "introParagraphs": ["Paragraph 1: atmospheric, aesthetic travel postcard reflection (40-65 words)", "Paragraph 2: crisp insider spark that makes readers want to save & click through (35-55 words)"],
    "ctaLabel": "Explore the full story on Nilathra Collection"
  }
}`;

      const res = await model.generateContent(prompt);
      const parsed = JSON.parse(res.response.text());

      const b = parsed?.blogger;
      const w = parsed?.wordpress;
      const t = parsed?.tumblr;

      return {
        blogger: {
          title: String(b?.title || fallback.blogger.title).trim(),
          introParagraphs:
            Array.isArray(b?.introParagraphs) && b.introParagraphs.length > 0
              ? b.introParagraphs.map((p: any) => String(p).trim()).filter(Boolean).slice(0, 3)
              : fallback.blogger.introParagraphs,
          bullets:
            Array.isArray(b?.bullets) && b.bullets.length > 0
              ? b.bullets.map((x: any) => String(x).trim()).filter(Boolean).slice(0, 4)
              : fallback.blogger.bullets,
          ctaLabel: String(b?.ctaLabel || fallback.blogger.ctaLabel).trim(),
        },
        wordpress: {
          title: String(w?.title || fallback.wordpress.title).trim(),
          introParagraphs:
            Array.isArray(w?.introParagraphs) && w.introParagraphs.length > 0
              ? w.introParagraphs.map((p: any) => String(p).trim()).filter(Boolean).slice(0, 3)
              : fallback.wordpress.introParagraphs,
          pullQuote: String(w?.pullQuote || fallback.wordpress.pullQuote || '').trim() || undefined,
          ctaLabel: String(w?.ctaLabel || fallback.wordpress.ctaLabel).trim(),
        },
        tumblr: {
          title: String(t?.title || fallback.tumblr.title).trim(),
          introParagraphs:
            Array.isArray(t?.introParagraphs) && t.introParagraphs.length > 0
              ? t.introParagraphs.map((p: any) => String(p).trim()).filter(Boolean).slice(0, 2)
              : fallback.tumblr.introParagraphs,
          ctaLabel: String(t?.ctaLabel || fallback.tumblr.ctaLabel).trim(),
        },
      };
    } catch (err) {
      console.warn('BlogSyndicationService.generateChannelVariants fallback used:', err);
      return fallback;
    }
  }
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

    const [bloggerStatus, wpStatus, tumblrStatus] = await Promise.all([
      BloggerPublisherService.getConnectionStatus().catch(() => ({ connected: false })),
      WordPressPublisherService.getConnectionStatus().catch(() => ({ connected: false })),
      TumblrPublisherService.getConnectionStatus().catch(() => ({ connected: false })),
    ]);

    const variants =
      bloggerStatus.connected || wpStatus.connected || tumblrStatus.connected
        ? await this.generateChannelVariants(draft, canonicalUrl)
        : null;

    // Build Blogger-specific HTML (practical insider digest + bullet takeaways)
    const bloggerBulletsHtml = variants?.blogger.bullets?.length
      ? `<ul>${variants.blogger.bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
      : '';
    const bloggerHtml = variants
      ? [
          `<p><img src="${escapeHtml(heroImageUrl)}" alt="${escapeHtml(variants.blogger.title)}" style="max-width:100%;border-radius:8px;" /></p>`,
          ...variants.blogger.introParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
          bloggerBulletsHtml,
          youtubeHtml,
          inlineImages[0]
            ? `<p><img src="${escapeHtml(inlineImages[0].url)}" alt="${escapeHtml(inlineImages[0].alt)}" style="max-width:100%;border-radius:8px;" /></p>`
            : '',
          `<p><strong><a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener">${escapeHtml(variants.blogger.ctaLabel)} &rarr;</a></strong></p>`,
          `<p><em>Published by <a href="${SITE_ORIGIN}" target="_blank" rel="noopener">Nilathra Collection</a> — Sri Lanka&apos;s bespoke luxury travel curator.</em></p>`,
        ]
          .filter(Boolean)
          .join('\n')
      : teaserHtml;

    // Build WordPress-specific HTML (editorial storytelling + pull-quote + alternate inline photo)
    const wpLeadImage = inlineImages[0]?.url || heroImageUrl;
    const wpSecondImage = inlineImages[1]?.url || (wpLeadImage !== heroImageUrl ? heroImageUrl : '');
    const wordpressHtml = variants
      ? [
          `<p><img src="${escapeHtml(wpLeadImage)}" alt="${escapeHtml(variants.wordpress.title)}" style="max-width:100%;border-radius:8px;" /></p>`,
          ...variants.wordpress.introParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`),
          variants.wordpress.pullQuote
            ? `<blockquote style="border-left:3px solid #D4AF37;padding-left:14px;font-style:italic;margin:18px 0;">&ldquo;${escapeHtml(variants.wordpress.pullQuote)}&rdquo;</blockquote>`
            : '',
          wpSecondImage
            ? `<p><img src="${escapeHtml(wpSecondImage)}" alt="${escapeHtml(draft.title)}" style="max-width:100%;border-radius:8px;" /></p>`
            : '',
          youtubeHtml,
          `<p><strong><a href="${escapeHtml(canonicalUrl)}" target="_blank" rel="noopener">${escapeHtml(variants.wordpress.ctaLabel)} &rarr;</a></strong></p>`,
          `<p><em>Curated by <a href="${SITE_ORIGIN}" target="_blank" rel="noopener">Nilathra Collection</a> — Private Sri Lanka &amp; Maldives Journeys.</em></p>`,
        ]
          .filter(Boolean)
          .join('\n')
      : teaserHtml;

    let bloggerPublished = false;
    let bloggerPostUrl: string | undefined;
    let bloggerBlogName: string | null | undefined;
    let bloggerError: string | undefined;

    try {
      if (bloggerStatus.connected) {
        const bRes = await BloggerPublisherService.publishPost({
          title: variants?.blogger.title || draft.title,
          contentHtml: bloggerHtml,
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

    // 1a-2. Direct WordPress.com REST API v1.1 publish (when connected)
    let wordpressPublished = false;
    let wordpressPostUrl: string | undefined;
    let wordpressBlogName: string | null | undefined;
    let wordpressError: string | undefined;

    try {
      if (wpStatus.connected) {
        const wpRes = await WordPressPublisherService.publishPost({
          title: variants?.wordpress.title || draft.title,
          contentHtml: wordpressHtml,
          excerpt: variants?.wordpress.introParagraphs[0] || excerpt || draft.title,
          tags,
          categories: draft.category ? [draft.category] : ['Luxury Travel'],
        });
        wordpressPublished = wpRes.published;
        wordpressPostUrl = wpRes.postUrl;
        wordpressBlogName = wpRes.blogName;
        wordpressError = wpRes.error;
      }
    } catch (err: any) {
      wordpressError = err?.message || 'WordPress.com publish failed';
      console.error('Direct WordPress publish error:', err);
    }

    // 1a-3. Direct Tumblr NPF API v2 publish (when connected — distinct visual-journal variant)
    let tumblrPublished = false;
    let tumblrPostUrl: string | undefined;
    let tumblrBlogName: string | null | undefined;
    let tumblrError: string | undefined;

    try {
      if (tumblrStatus.connected) {
        const tumblrImage = inlineImages[1]?.url || inlineImages[0]?.url || heroImageUrl;
        const tRes = await TumblrPublisherService.publishPost({
          title: variants?.tumblr.title || draft.title,
          paragraphs: variants?.tumblr.introParagraphs || [excerpt || draft.title],
          imageUrl: tumblrImage,
          linkUrl: canonicalUrl,
          ctaLabel: variants?.tumblr.ctaLabel || 'Explore the full story on Nilathra Collection',
          tags,
        });
        tumblrPublished = tRes.published;
        tumblrPostUrl = tRes.postUrl;
        tumblrBlogName = tRes.blogName;
        tumblrError = tRes.error;
      }
    } catch (err: any) {
      tumblrError = err?.message || 'Tumblr publish failed';
      console.error('Direct Tumblr publish error:', err);
    }

    // 1b. Direct Pinterest API v5 Multi-Pin publish (when connected)
    // STRICT RULE: ONLY publish images that belong to Aria's Media Library (`blog_image_library`)
    // AND have NEVER been published to Pinterest before. Web/stock images are never pinned,
    // and each eligible unpinned Media Library image gets its own DIFFERENT quote.
    let pinterestPublished = false;
    let pinterestPinUrl: string | undefined;
    const pinterestPinUrls: string[] = [];
    let pinterestBoardName: string | null | undefined;
    let pinterestSkippedReason: string | undefined;
    let pinterestError: string | undefined;

    try {
      const pinterestStatus = await PinterestPublisherService.getConnectionStatus();
      if (pinterestStatus.connected) {
        const db = createAdminClient();

        // Load Media Library rows + fallback ledger of previously pinned URLs
        const [{ data: libraryRows }, { data: ledgerRow }] = await Promise.all([
          db.from('blog_image_library').select('*').eq('is_active', true),
          db
            .from('app_settings')
            .select('setting_value')
            .eq('setting_key', PINTEREST_PINNED_LEDGER_KEY)
            .maybeSingle(),
        ]);

        const pinnedLedger = new Set<string>();
        if (ledgerRow?.setting_value) {
          try {
            const parsedLedger = JSON.parse(String(ledgerRow.setting_value));
            if (Array.isArray(parsedLedger)) {
              for (const u of parsedLedger) pinnedLedger.add(normalizeImageUrl(String(u)));
            }
          } catch {
            // ignore malformed ledger
          }
        }

        const libraryByNormalizedUrl = new Map<string, any>();
        for (const row of libraryRows || []) {
          const norm = normalizeImageUrl(row.image_url);
          if (norm) libraryByNormalizedUrl.set(norm, row);
        }

        // Collect all unique images from the post (hero + inline markdown images)
        const allPostImages: Array<{ url: string; alt: string }> = [
          { url: heroImageUrl, alt: draft.title },
        ];
        for (const m of (draft.content || '').matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)/g)) {
          const absUrl = this.toAbsoluteUrl(m[2]);
          if (!allPostImages.some((i) => normalizeImageUrl(i.url) === normalizeImageUrl(absUrl))) {
            allPostImages.push({ url: absUrl, alt: m[1] || draft.title });
          }
        }

        // Filter STRICTLY to Media Library images that have NOT been published to Pinterest before
        const eligibleLibraryImages = allPostImages
          .map((img) => {
            const norm = normalizeImageUrl(img.url);
            const libRow = libraryByNormalizedUrl.get(norm);
            if (!libRow) return null; // Not from Media Library (e.g., web/stock/fallback) -> NEVER pin
            const alreadyPinned = Boolean(libRow.pinterest_published_at) || pinnedLedger.has(norm);
            if (alreadyPinned) return null; // Already pinned to Pinterest before -> SKIP
            return { ...img, norm, libRow };
          })
          .filter((x): x is { url: string; alt: string; norm: string; libRow: any } => Boolean(x))
          .slice(0, 4);

        if (eligibleLibraryImages.length === 0) {
          pinterestSkippedReason =
            'Skipped Pinterest: no unpinned Media Library images in this post (web images and previously pinned library images are excluded).';
        } else {
          const generatedQuotes = Array.isArray(draft.pinterestQuotes)
            ? draft.pinterestQuotes
                .map((q) => ({
                  title: (q?.title || '').trim(),
                  quote: (q?.quote || '').trim(),
                }))
                .filter((q) => q.quote.length > 0)
            : [];

          const h2Headings = [...(draft.content || '').matchAll(/^##\s+(.+)$/gm)]
            .map((m) => m[1].replace(/[*_`#]/g, '').trim())
            .filter(Boolean);

          const pinErrors: string[] = [];
          let ledgerChanged = false;

          for (let idx = 0; idx < eligibleLibraryImages.length; idx++) {
            const img = eligibleLibraryImages[idx];
            const quoteEntry = generatedQuotes[idx];
            const fallbackQuote =
              idx === 0
                ? excerpt || draft.title
                : h2Headings[idx - 1]
                  ? `"${h2Headings[idx - 1]}" — ${img.alt || draft.title}`
                  : `${img.alt || draft.title} — Discover Sri Lanka with Nilathra Collection.`;

            const pinTitle = (
              quoteEntry?.title ||
              (idx === 0 ? draft.title : `${img.alt || draft.title} | Nilathra`)
            ).slice(0, 100);

            const pinDescription = [
              quoteEntry?.quote ? `"${quoteEntry.quote.replace(/^["“]|["”]$/g, '')}"` : fallbackQuote,
              `Read the full guide: ${canonicalUrl}`,
              hashtags,
            ]
              .filter(Boolean)
              .join('\n\n')
              .slice(0, 500);

            try {
              const pRes = await PinterestPublisherService.createPin({
                title: pinTitle,
                description: pinDescription,
                link: canonicalUrl,
                imageUrl: img.url,
                altText: img.alt || draft.title,
              });
              if (pRes.published) {
                pinterestPublished = true;
                if (pRes.pinUrl) {
                  if (!pinterestPinUrl) pinterestPinUrl = pRes.pinUrl;
                  pinterestPinUrls.push(pRes.pinUrl);
                }
                if (pRes.boardName) pinterestBoardName = pRes.boardName;

                // Mark this Media Library image as published to Pinterest so it is NEVER pinned again
                pinnedLedger.add(img.norm);
                ledgerChanged = true;
                try {
                  await db
                    .from('blog_image_library')
                    .update({
                      pinterest_published_at: new Date().toISOString(),
                      pinterest_pin_url: pRes.pinUrl || null,
                      updated_at: new Date().toISOString(),
                    })
                    .eq('id', img.libRow.id);
                } catch {
                  // Column migration may not be run yet; app_settings ledger still protects against duplicates
                }
              } else if (pRes.error) {
                pinErrors.push(`Pin ${idx + 1}: ${pRes.error}`);
              }
            } catch (singlePinErr: any) {
              pinErrors.push(`Pin ${idx + 1}: ${singlePinErr?.message || 'failed'}`);
            }
          }

          if (ledgerChanged) {
            await db
              .from('app_settings')
              .upsert(
                {
                  setting_key: PINTEREST_PINNED_LEDGER_KEY,
                  setting_value: JSON.stringify(Array.from(pinnedLedger)),
                },
                { onConflict: 'setting_key' }
              );
          }

          if (!pinterestPublished && pinErrors.length > 0) {
            pinterestError = pinErrors.join(' | ');
          }
        }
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

    // If all connected direct channels failed and no webhook was sent, surface the error clearly
    if (
      !bloggerPublished &&
      !wordpressPublished &&
      !tumblrPublished &&
      !pinterestPublished &&
      !webhookSent &&
      (bloggerError || wordpressError || tumblrError || pinterestError)
    ) {
      const errs = [
        bloggerError ? `Blogger: ${bloggerError}` : null,
        wordpressError ? `WordPress: ${wordpressError}` : null,
        tumblrError ? `Tumblr: ${tumblrError}` : null,
        pinterestError ? `Pinterest: ${pinterestError}` : null,
      ].filter(Boolean);
      throw new Error(`Blog syndication failed — ${errs.join(' | ')}`);
    }

    return {
      sent: bloggerPublished || wordpressPublished || tumblrPublished || pinterestPublished || webhookSent,
      skipped: !bloggerPublished && !wordpressPublished && !tumblrPublished && !pinterestPublished && !webhookSent,
      canonicalUrl,
      pinterestRssUrl,
      bloggerPublished,
      bloggerPostUrl,
      bloggerBlogName,
      bloggerError,
      wordpressPublished,
      wordpressPostUrl,
      wordpressBlogName,
      wordpressError,
      tumblrPublished,
      tumblrPostUrl,
      tumblrBlogName,
      tumblrError,
      pinterestPublished,
      pinterestPinUrl,
      pinterestPinUrls,
      pinterestPinsCount: pinterestPinUrls.length || (pinterestPublished ? 1 : 0),
      pinterestSkippedReason,
      pinterestBoardName,
      pinterestError,
      indexNowSubmitted,
      webhookTarget,
    };
  }
}
