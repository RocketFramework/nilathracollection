import { MetadataRoute } from 'next';
import { BlogService } from '@/services/blog.service';
import { ActivityService } from '@/services/activity.service';

export const revalidate = 300;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const [blogPosts, activities] = await Promise.all([
        BlogService.getAllPublishedPosts(),
        ActivityService.getAllActivities(),
    ]);
    const baseUrl = 'https://www.nilathra.com';
    const locales = ['en', 'de', 'fr'];

    // Static routes: only emit /de and /fr alternates for pages with real DE/FR translations
    const staticRoutesConfig: Array<{
        path: string;
        priority: number;
        changeFreq: 'daily' | 'weekly' | 'monthly';
        localized: boolean;
    }> = [
        { path: '', priority: 1.0, changeFreq: 'daily', localized: true },
        { path: '/for-vip', priority: 0.95, changeFreq: 'weekly', localized: true },
        { path: '/plans/ultra-vip', priority: 0.95, changeFreq: 'weekly', localized: true },
        { path: '/custom-plan', priority: 0.95, changeFreq: 'weekly', localized: true },
        { path: '/destinations', priority: 0.90, changeFreq: 'weekly', localized: true },
        { path: '/plans', priority: 0.90, changeFreq: 'weekly', localized: true },
        { path: '/about', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/about/leadership', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/elite-journeys', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/imperial-helicopter', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/wild-ceylon', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/plans/luxury', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/plans/premium', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/plans/regular', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/plans/compare', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/contact', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/blog', priority: 0.90, changeFreq: 'daily', localized: true },
        { path: '/partner-registration', priority: 0.80, changeFreq: 'monthly', localized: true },
        { path: '/partner-registration/transport-provider', priority: 0.75, changeFreq: 'monthly', localized: true },
        { path: '/partner-registration/activity-vendor', priority: 0.75, changeFreq: 'monthly', localized: true },
        { path: '/partner-registration/chauffeur', priority: 0.75, changeFreq: 'monthly', localized: true },
        { path: '/partner-registration/tour-guide', priority: 0.75, changeFreq: 'monthly', localized: true },
        { path: '/testimonials/david-montgomery', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/testimonials/dr-julian-clara-von-berg', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/testimonials/jean-luc-camille-laurent', priority: 0.85, changeFreq: 'monthly', localized: false },
        { path: '/careers', priority: 0.50, changeFreq: 'monthly', localized: false },
        { path: '/reference', priority: 0.50, changeFreq: 'monthly', localized: false },
        { path: '/booking-conditions', priority: 0.40, changeFreq: 'monthly', localized: false },
        { path: '/privacy', priority: 0.30, changeFreq: 'monthly', localized: false },
        { path: '/terms', priority: 0.30, changeFreq: 'monthly', localized: false },
    ];

    const staticRoutes: MetadataRoute.Sitemap = [];

    staticRoutesConfig.forEach((item) => {
        if (!item.localized) {
            staticRoutes.push({
                url: `${baseUrl}${item.path}`,
                lastModified: new Date(),
                changeFrequency: item.changeFreq,
                priority: item.priority,
            });
            return;
        }
        locales.forEach((lang) => {
            const pathWithLang = lang === 'en' ? item.path : `/${lang}${item.path}`;
            staticRoutes.push({
                url: `${baseUrl}${pathWithLang}`,
                lastModified: new Date(),
                changeFrequency: item.changeFreq,
                priority: item.priority,
                alternates: {
                    languages: {
                        'x-default': `${baseUrl}${item.path}`,
                        en: `${baseUrl}${item.path}`,
                        de: `${baseUrl}/de${item.path}`,
                        fr: `${baseUrl}/fr${item.path}`,
                    },
                },
            });
        });
    });

    // Dynamic destination routes (All 9 Sri Lanka Destinations across all languages)
    const destinationSlugs = [
        "sigiriya", "galle", "ella", "yala", "kandy",
        "weligama-mirissa", "nuwara-eliya", "trincomalee", "colombo"
    ];

    const destinationRoutes: MetadataRoute.Sitemap = [];

    destinationSlugs.forEach((slug) => {
        locales.forEach((lang) => {
            const relPath = `/destinations/${slug}`;
            const pathWithLang = lang === 'en' ? relPath : `/${lang}${relPath}`;
            destinationRoutes.push({
                url: `${baseUrl}${pathWithLang}`,
                lastModified: new Date(),
                changeFrequency: 'weekly',
                priority: 0.85,
                alternates: {
                    languages: {
                        'x-default': `${baseUrl}${relPath}`,
                        en: `${baseUrl}${relPath}`,
                        de: `${baseUrl}/de${relPath}`,
                        fr: `${baseUrl}/fr${relPath}`,
                    },
                },
            });
        });
    });

    // Dynamic blog routes (English-only canonical URLs — no duplicate /de or /fr entries)
    const blogRoutes: MetadataRoute.Sitemap = [];

    blogPosts.forEach((post) => {
        const parsedDate = new Date(post.date);
        const safeDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
        const heroUrl = post.image.startsWith('http') ? post.image : `${baseUrl}${post.image}`;
        const embeddedImages = [
            ...post.content.matchAll(/(?:src=["']|!\[[^\]]*\]\()((?:https?:\/\/|\/images\/)[^"')\s]+)/gi),
        ].map((m) => (m[1].startsWith('http') ? m[1] : `${baseUrl}${m[1]}`));
        const postImages = Array.from(new Set([heroUrl, ...embeddedImages]));

        blogRoutes.push({
            url: `${baseUrl}/blog/${post.slug}`,
            lastModified: safeDate,
            changeFrequency: 'weekly',
            priority: 0.85,
            images: postImages,
        });
    });

    // Dynamic activity detail routes (English-only canonical URLs)
    const activityRoutes: MetadataRoute.Sitemap = activities.map((activity) => ({
        url: `${baseUrl}/activities/${activity.slug}`,
        lastModified: new Date(),
        changeFrequency: 'weekly',
        priority: 0.85,
        images: activity.images.map((img) =>
            img.startsWith('http') ? img : `${baseUrl}${img.startsWith('/') ? '' : '/'}${img}`
        ),
    }));

    return [...staticRoutes, ...destinationRoutes, ...blogRoutes, ...activityRoutes];
}
