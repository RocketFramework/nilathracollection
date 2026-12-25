import BlogListingContent from "./BlogListingContent";
import { BlogService } from "@/services/blog.service";
import { Metadata } from "next";
import { BASE_URL, getRequestLocale, languageAlternates, localizedUrl, ogLocale, SupportedLocale } from "@/utils/seo-i18n";

export const revalidate = 300;

const BLOG_COPY: Record<SupportedLocale, { title: string; description: string; homeLabel: string; blogLabel: string }> = {
    en: {
        title: "Travel Blog | Travel to Sri Lanka Tips, Cuisine & Luxury Guides",
        description: "Discover the secrets of the island, from authentic Sri Lankan cuisine and hidden heritage sites to world-class concierge travel guides from Nilathra Collection.",
        homeLabel: "Home",
        blogLabel: "Blog",
    },
    de: {
        title: "Sri Lanka Reiseblog | Tipps, Kulinarik & Luxus-Reiseführer",
        description: "Entdecken Sie Sri Lankas Geheimnisse – von authentischer sri-lankischer Küche und Kulturstätten bis zu exklusiven Luxusreise-Guides der Nilathra Collection.",
        homeLabel: "Startseite",
        blogLabel: "Blog",
    },
    fr: {
        title: "Blog Voyage Sri Lanka | Conseils, Gastronomie & Guides de Luxe",
        description: "Découvrez les secrets du Sri Lanka, de la gastronomie locale authentique aux sites patrimoniaux cachés et guides de voyage de luxe par Nilathra Collection.",
        homeLabel: "Accueil",
        blogLabel: "Blog",
    },
};

const POSTS_PER_PAGE = 12;

interface BlogPageProps {
    searchParams?: Promise<{ page?: string; category?: string }>;
}

export async function generateMetadata({ searchParams }: BlogPageProps): Promise<Metadata> {
    const locale = await getRequestLocale();
    const copy = BLOG_COPY[locale];
    const sp = (await searchParams) || {};
    const pageNum = Math.max(1, Number.parseInt(sp.page || "1", 10) || 1);
    const activeCat = sp.category && sp.category !== "All" ? sp.category.trim() : "";

    const queryParts: string[] = [];
    if (activeCat) queryParts.push(`category=${encodeURIComponent(activeCat)}`);
    if (pageNum > 1) queryParts.push(`page=${pageNum}`);
    const relWithQuery = queryParts.length > 0 ? `/blog?${queryParts.join("&")}` : "/blog";
    const canonical = localizedUrl(relWithQuery, locale);

    const pageTitle = activeCat
        ? `${activeCat} — ${copy.title}${pageNum > 1 ? ` (Page ${pageNum})` : ""}`
        : pageNum > 1
            ? `${copy.title} — Page ${pageNum}`
            : copy.title;

    return {
        title: pageTitle,
        description: copy.description,
        keywords: [
            "luxury travel blog sri lanka",
            "sri lanka travel guide",
            "local sri lankan food guide",
            "dubai families sri lanka luxury itinerary",
            "michelin three key hotels sri lanka",
            "relais & chateaux sri lanka tea bungalows",
            "sri lanka luxury experiences",
            "best places to visit sri lanka",
            "sri lanka wildlife safari",
            "nilathra collection blog",
            "ayurveda retreats sri lanka",
            "sri lanka tea country",
            "blue whale watching sri lanka",
            "sigiriya rock fortress",
        ],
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
            canonical,
            languages: languageAlternates(relWithQuery),
            types: {
                "application/rss+xml": `${BASE_URL}/blog/feed.xml`,
            },
        },
        openGraph: {
            title: copy.title,
            description: copy.description,
            url: canonical,
            siteName: "Nilathra Collection",
            locale: ogLocale(locale),
            type: "website",
            images: [
                {
                    url: `${BASE_URL}/images/luxury_resort_sunset.avif`,
                    width: 1200,
                    height: 630,
                    alt: "The Nilathra Journal – Luxury Travel Blog Sri Lanka",
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: copy.title,
            description: copy.description,
            images: [`${BASE_URL}/images/luxury_resort_sunset.avif`],
        },
    };
}

export default async function BlogListingPage({ searchParams }: BlogPageProps) {
    const locale = await getRequestLocale();
    const copy = BLOG_COPY[locale];
    const sp = (await searchParams) || {};
    const requestedPage = Math.max(1, Number.parseInt(sp.page || "1", 10) || 1);
    const activeCategory = sp.category && sp.category !== "All" ? sp.category.trim() : "All";

    const allPosts = await BlogService.getAllPublishedPosts();
    const categories = ["All", ...Array.from(new Set(allPosts.map((p) => p.category)))];
    const filteredPosts =
        activeCategory === "All"
            ? allPosts
            : allPosts.filter((p) => p.category.toLowerCase() === activeCategory.toLowerCase());

    const totalPages = Math.max(1, Math.ceil(filteredPosts.length / POSTS_PER_PAGE));
    const currentPage = Math.min(requestedPage, totalPages);
    const startIndex = (currentPage - 1) * POSTS_PER_PAGE;
    const paginatedPosts = filteredPosts.slice(startIndex, startIndex + POSTS_PER_PAGE);

    const canonical = localizedUrl(
        currentPage > 1 ? `/blog?page=${currentPage}` : "/blog",
        locale
    );

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Blog",
                "@id": `${canonical}#blog`,
                name: "The Nilathra Journal",
                description: copy.description,
                url: canonical,
                inLanguage: locale,
                publisher: {
                    "@type": "Organization",
                    name: "Nilathra Collection",
                    url: BASE_URL,
                    logo: {
                        "@type": "ImageObject",
                        url: `${BASE_URL}/images/nilathra-logo.webp`,
                    },
                },
                blogPost: paginatedPosts.map((post) => {
                    const parsed = new Date(post.date);
                    const safeIso = Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
                    return {
                        "@type": "BlogPosting",
                        headline: post.title,
                        description: post.excerpt,
                        url: localizedUrl(`/blog/${post.slug}`, locale),
                        image: post.image.startsWith("http") ? post.image : `${BASE_URL}${post.image}`,
                        datePublished: safeIso,
                        articleSection: post.category,
                        author: {
                            "@type": "Organization",
                            name: post.author,
                        },
                    };
                }),
            },
            {
                "@type": "ItemList",
                "@id": `${canonical}#itemlist`,
                numberOfItems: paginatedPosts.length,
                itemListElement: paginatedPosts.map((post, idx) => ({
                    "@type": "ListItem",
                    position: startIndex + idx + 1,
                    url: localizedUrl(`/blog/${post.slug}`, locale),
                    name: post.title,
                })),
            },
            {
                "@type": "BreadcrumbList",
                "@id": `${canonical}#breadcrumb`,
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: copy.homeLabel, item: localizedUrl("/", locale) },
                    { "@type": "ListItem", position: 2, name: copy.blogLabel, item: localizedUrl("/blog", locale) },
                ],
            },
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <BlogListingContent
                posts={paginatedPosts}
                categories={categories}
                activeCategory={activeCategory}
                currentPage={currentPage}
                totalPages={totalPages}
                totalPosts={filteredPosts.length}
            />
        </>
    );
}
