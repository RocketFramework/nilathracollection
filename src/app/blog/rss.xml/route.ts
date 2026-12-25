import { NextResponse } from 'next/server';
import { BlogService } from '@/services/blog.service';

export const dynamic = 'force-dynamic';

const SITE_ORIGIN = 'https://www.nilathra.com';

function escapeXml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toAbsoluteUrl(url?: string | null): string {
  if (!url) return `${SITE_ORIGIN}/images/hero/hatton-tea-estate-v3.webp`;
  if (/^https?:\/\//i.test(url)) return url;
  return `${SITE_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}`;
}

function inferImageMime(url: string): string {
  const lower = url.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/webp';
}

function toRfc822(dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
}

/**
 * Pinterest-compliant RSS 2.0 + Media RSS feed for all published Nilathra Collection journal articles.
 * Connect https://www.nilathra.com/blog/rss.xml inside Pinterest Business -> Settings -> Auto-publish
 * to automatically create Pins whenever Aria publishes a new blog post (zero Make.com required).
 */
export async function GET() {
  const posts = (await BlogService.getAllPublishedPosts()).slice(0, 50);
  const feedUrl = `${SITE_ORIGIN}/blog/rss.xml`;
  const lastBuildDate = posts[0]?.date ? toRfc822(posts[0].date) : new Date().toUTCString();

  const itemsXml = posts
    .map((post) => {
      const slug = String(post.slug || '').replace(/^\/+/, '');
      const link = `${SITE_ORIGIN}/blog/${slug}`;
      const imageUrl = toAbsoluteUrl(post.image);
      const imageMime = inferImageMime(imageUrl);
      const title = (post.title || 'Nilathra Journal').trim();
      const excerpt = (post.excerpt || title).trim();
      const pubDate = toRfc822(post.date);
      const category = (post.category || 'Luxury Travel').trim();

      const htmlDescription = [
        `<p><img src="${escapeXml(imageUrl)}" alt="${escapeXml(title)}" /></p>`,
        `<p>${escapeXml(excerpt)}</p>`,
        `<p><a href="${escapeXml(link)}">Read the full luxury guide on Nilathra Collection</a></p>`,
      ].join('');

      return `    <item>
      <title>${escapeXml(title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <category>${escapeXml(category)}</category>
      <description><![CDATA[${htmlDescription}]]></description>
      <media:content url="${escapeXml(imageUrl)}" medium="image" type="${escapeXml(imageMime)}" />
      <enclosure url="${escapeXml(imageUrl)}" type="${escapeXml(imageMime)}" length="0" />
    </item>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>Nilathra Collection — Sri Lanka Luxury Travel Journal</title>
    <link>${SITE_ORIGIN}/blog</link>
    <description>Bespoke ultra-luxury Sri Lanka travel guides, private estates, wildlife safaris, and curated itineraries by Nilathra Collection.</description>
    <language>en-us</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
    },
  });
}
