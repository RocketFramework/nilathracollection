import {
    BASE_URL,
    getRequestLocale,
    languageAlternates,
    localizedUrl,
    ogLocale,
} from "@/utils/seo-i18n";
import CustomPlanContent from "./CustomPlanContent";
import { ActivityService } from "@/services/activity.service";
import { Metadata } from "next";

export const revalidate = 300;

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export async function generateMetadata({
    searchParams,
}: {
    searchParams?: SearchParams;
}): Promise<Metadata> {
    const params = (await searchParams) || {};
    const hasParams = Object.keys(params).length > 0;
    const locale = await getRequestLocale();
    const canonical = localizedUrl("/custom-plan", locale);
    const ogImage = `${BASE_URL}/images/hero_ella_bridge.avif`;

    return {
        title: "Tailor Your Journey | Bespoke Sri Lanka Itineraries",
        description:
            "Use our intelligent AI trip planner to design your perfect Sri Lankan escape. Select your favorite activities and let us architect your bespoke itinerary.",
        alternates: {
            canonical,
            // Never emit hreflang on parameterized URLs (?concierge=..., ?plan=...) so crawlers never flag non-self-referencing hreflang
            ...(hasParams ? {} : { languages: languageAlternates("/custom-plan") }),
        },
        robots: {
            index: !hasParams,
            follow: true,
        },
        openGraph: {
            title: "Tailor Your Journey | Nilathra Collection",
            description: "Design your bespoke Sri Lankan journey with our AI-powered luxury planner.",
            url: canonical,
            siteName: "Nilathra Collection",
            locale: ogLocale(locale),
            type: "website",
            images: [
                {
                    url: ogImage,
                    width: 1200,
                    height: 630,
                    alt: "Tailor Your Luxury Sri Lanka Journey — Nilathra Collection",
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: "Tailor Your Journey | Nilathra Collection",
            description: "Design your bespoke Sri Lankan journey with our AI-powered luxury planner.",
            images: [ogImage],
        },
    };
}

export default async function CustomPlanPage() {
    const allActivities = await ActivityService.getAllActivities();
    // Pass only lightweight card/routing fields into /custom-plan so SSR HTML stays compact for Bing/Google
    const initialActivities = allActivities.map((a) => ({
        id: a.id,
        slug: a.slug,
        category: a.category,
        activity_name: a.activity_name,
        location_name: a.location_name,
        district: a.district,
        lat: a.lat,
        lng: a.lng,
        description: a.description,
        duration_hours: a.duration_hours,
        optimal_start_time: a.optimal_start_time,
        optimal_end_time: a.optimal_end_time,
        time_flexible: a.time_flexible,
        images: a.images.slice(0, 1),
    }));

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Service",
                "@id": `${BASE_URL}/custom-plan#service`,
                name: "Bespoke Sri Lanka Luxury Itinerary Architect",
                serviceType: "Tailor-Made Luxury Travel Planning",
                url: `${BASE_URL}/custom-plan`,
                provider: { "@id": `${BASE_URL}/#organization` },
                areaServed: [{ "@type": "Country", name: "Sri Lanka" }, { "@type": "Country", name: "Maldives" }],
                description:
                    "Design a custom private luxury tour of Sri Lanka with Nilathra Collection's senior travel directors — tailored accommodations, private chauffeur-guides, wildlife safaris, and aviation logistics.",
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
                    { "@type": "ListItem", position: 2, name: "Tailor Your Journey", item: `${BASE_URL}/custom-plan` },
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
            <CustomPlanContent initialActivities={initialActivities} />
        </>
    );
}
