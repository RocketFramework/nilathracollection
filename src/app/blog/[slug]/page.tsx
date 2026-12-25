import { BlogService } from "@/services/blog.service";
import { notFound } from "next/navigation";
import BlogContent from "./BlogContent";
import { Metadata } from "next";
import { BASE_URL, getRequestLocale, languageAlternates, localizedUrl, ogLocale } from "@/utils/seo-i18n";

export const dynamicParams = true;

interface Props {
    params: Promise<{ slug: string }>;
}

function toIsoDate(dateStr: string): string {
    const parsed = new Date(dateStr);
    return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function extractContentImages(content: string): string[] {
    const matches = [
        ...content.matchAll(/(?:src=["']|!\[[^\]]*\]\()((?:https?:\/\/|\/images\/)[^"')\s]+)/gi),
    ].map((m) => (m[1].startsWith("http") ? m[1] : `${BASE_URL}${m[1]}`));
    return Array.from(new Set(matches));
}

function extractYouTubeVideoIds(content: string): string[] {
    const ids: string[] = [];
    const re = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/gi;
    for (const m of content.matchAll(re)) {
        if (m[1]) ids.push(m[1]);
    }
    return Array.from(new Set(ids));
}

function estimateWordCount(content: string): number {
    const plain = content
        .replace(/<[^>]+>/g, " ")
        .replace(/[#*_`>\-[\]()]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    return plain ? plain.split(" ").length : 0;
}

export async function generateStaticParams() {
    const allPosts = await BlogService.getAllPublishedPosts();
    return allPosts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const post = await BlogService.getPostBySlug(slug);

    if (!post) {
        return {
            title: "Post Not Found | Nilathra Collection",
            robots: { index: false, follow: false },
        };
    }

    const locale = await getRequestLocale();
    const relPath = `/blog/${post.slug}`;
    const canonicalUrl = localizedUrl(relPath, locale);
    const absoluteImage = post.image.startsWith("http") ? post.image : `${BASE_URL}${post.image}`;
    const publishedIso = toIsoDate(post.date);

    return {
        title: `${post.title} | Nilathra Collection Sri Lanka`,
        description: post.excerpt,
        keywords: post.keywords ?? [post.category, "Sri Lanka travel", "Nilathra Collection", post.title],
        authors: [{ name: post.author }],
        category: post.category,
        robots: {
            index: true,
            follow: true,
            googleBot: {
                index: true,
                follow: true,
                "max-image-preview": "large",
                "max-snippet": -1,
                "max-video-preview": -1,
            },
        },
        alternates: {
            canonical: canonicalUrl,
            languages: languageAlternates(relPath),
            types: {
                "application/rss+xml": `${BASE_URL}/blog/feed.xml`,
            },
        },
        openGraph: {
            title: post.title,
            description: post.excerpt,
            url: canonicalUrl,
            siteName: "Nilathra Collection",
            locale: ogLocale(locale),
            images: [
                {
                    url: absoluteImage,
                    width: 1200,
                    height: 630,
                    alt: post.title,
                },
            ],
            type: "article",
            publishedTime: publishedIso,
            modifiedTime: publishedIso,
            section: post.category,
            authors: [post.author],
            tags: post.keywords,
        },
        twitter: {
            card: "summary_large_image",
            title: post.title,
            description: post.excerpt,
            images: [absoluteImage],
        },
    };
}

export default async function BlogPostPage({ params }: Props) {
    const { slug } = await params;
    const allPosts = await BlogService.getAllPublishedPosts();
    const post = allPosts.find((p) => p.slug === slug) || null;

    if (!post) {
        notFound();
    }

    const postKwSet = new Set((post.keywords || []).map((k) => k.toLowerCase()));
    const relatedPosts = allPosts
        .filter((p) => p.slug !== post.slug)
        .map((p) => {
            let score = p.category.toLowerCase() === post.category.toLowerCase() ? 5 : 0;
            for (const kw of p.keywords || []) {
                if (postKwSet.has(kw.toLowerCase())) score += 2;
            }
            return { post: p, score };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((x) => x.post);

    const locale = await getRequestLocale();
    const canonicalUrl = localizedUrl(`/blog/${post.slug}`, locale);
    const publishedIso = toIsoDate(post.date);
    const heroImage = post.image.startsWith("http") ? post.image : `${BASE_URL}${post.image}`;
    const allImages = Array.from(new Set([heroImage, ...extractContentImages(post.content)]));
    const youtubeIds = extractYouTubeVideoIds(post.content);
    const wordCount = estimateWordCount(post.content);

    const graph: Record<string, unknown>[] = [
        {
            "@type": "BlogPosting",
            "@id": `${canonicalUrl}#article`,
            headline: post.title,
            description: post.excerpt,
            image: allImages,
            datePublished: publishedIso,
            dateModified: publishedIso,
            articleSection: post.category,
            inLanguage: "en",
            wordCount,
            keywords: post.keywords?.join(", "),
            url: canonicalUrl,
            isAccessibleForFree: true,
            author: {
                "@type": "Organization",
                name: post.author,
                url: BASE_URL,
            },
            publisher: {
                "@type": "Organization",
                name: "Nilathra Collection",
                url: BASE_URL,
                logo: {
                    "@type": "ImageObject",
                    url: `${BASE_URL}/images/nilathra-logo.webp`,
                },
            },
            mainEntityOfPage: {
                "@type": "WebPage",
                "@id": canonicalUrl,
            },
            speakable: {
                "@type": "SpeakableSpecification",
                cssSelector: ["article h1", "article h2", "article h3", "article p"],
            },
            ...(youtubeIds.length > 0
                ? {
                      video: youtubeIds.map((vid) => ({
                          "@type": "VideoObject",
                          name: post.title,
                          description: post.excerpt,
                          thumbnailUrl: `https://img.youtube.com/vi/${vid}/hqdefault.jpg`,
                          embedUrl: `https://www.youtube.com/embed/${vid}`,
                          contentUrl: `https://www.youtube.com/watch?v=${vid}`,
                          uploadDate: publishedIso,
                      })),
                  }
                : {}),
        },
        {
            "@type": "BreadcrumbList",
            "@id": `${canonicalUrl}#breadcrumb`,
            itemListElement: [
                {
                    "@type": "ListItem",
                    position: 1,
                    name: "Home",
                    item: BASE_URL,
                },
                {
                    "@type": "ListItem",
                    position: 2,
                    name: "Blog",
                    item: `${BASE_URL}/blog`,
                },
                {
                    "@type": "ListItem",
                    position: 3,
                    name: post.title,
                    item: canonicalUrl,
                },
            ],
        },
    ];

    if (post.faq && post.faq.length > 0) {
        graph.push({
            "@type": "FAQPage",
            "@id": `${canonicalUrl}#faq`,
            mainEntity: post.faq.map((item) => ({
                "@type": "Question",
                name: item.question,
                acceptedAnswer: {
                    "@type": "Answer",
                    text: item.answer,
                },
            })),
        });
    }

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": graph,
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <BlogContent post={post} relatedPosts={relatedPosts} />
        </>
    );
}
