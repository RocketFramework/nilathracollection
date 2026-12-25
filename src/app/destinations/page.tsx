import { BASE_URL, localizedUrl, SupportedLocale, withLocalizedCanonical } from "@/utils/seo-i18n";
import MainLayout from "@/components/layout/MainLayout";
import DestinationsContent from "./DestinationsContent";
import { Metadata } from "next";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";

const baseMetadata: Metadata = {
    title: "Luxury Destinations Sri Lanka | Nilathra Collection",
    description: "Explore the most exclusive luxury travel destinations in Sri Lanka. From Colombo and Galle Fort to Sigiriya, Kandy, Nuwara Eliya, and Yala National Park.",
    alternates: {
        canonical: "https://www.nilathra.com/destinations",
    },
    openGraph: {
        title: "Luxury Destinations Sri Lanka | Nilathra Collection",
        description: "Explore the most exclusive luxury travel destinations in Sri Lanka. From Colombo and Galle Fort to Sigiriya, Kandy, Nuwara Eliya, and Yala National Park.",
        url: "https://www.nilathra.com/destinations",
        siteName: "Nilathra Collection",
        images: [
            {
                url: "/images/colombo_morning_drone.avif",
                width: 1200,
                height: 630,
                alt: "Luxury Destinations in Sri Lanka",
            },
        ],
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "Luxury Destinations Sri Lanka | Nilathra Collection",
        description: "Explore the most exclusive luxury travel destinations in Sri Lanka with Nilathra Collection.",
        images: ["/images/colombo_morning_drone.avif"],
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/destinations", baseMetadata);
}

export default async function DestinationsPage() {
    const headersList = await headers();
    const locale = (headersList.get('x-locale') || 'en') as SupportedLocale;
    const dict = await getDictionary(locale);
    const canonical = localizedUrl("/destinations", locale);

    const destinationItems = [
        { slug: "sigiriya", name: "Sigiriya & Cultural Triangle" },
        { slug: "galle", name: "Galle Fort & South Coast" },
        { slug: "yala", name: "Yala Wildlife Sanctuary" },
        { slug: "kandy", name: "Kandy Sacred Kingdom" },
        { slug: "colombo", name: "Colombo Sovereign Capital" },
        { slug: "ella", name: "Ella & Central Highlands" },
        { slug: "weligama-mirissa", name: "Weligama & Mirissa" },
        { slug: "nuwara-eliya", name: "Nuwara Eliya & Ceylon Tea Country" },
        { slug: "trincomalee", name: "Trincomalee East Coast" },
    ];

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "CollectionPage",
                "@id": `${canonical}#collection`,
                name: "Luxury Travel Destinations in Sri Lanka — Nilathra Collection",
                url: canonical,
                description:
                    "Explore Sri Lanka's premier luxury destinations curated by Nilathra Collection: Sigiriya, Galle Fort, Yala, Kandy, Ella, Nuwara Eliya, Weligama & Mirissa, Trincomalee, and Colombo.",
                isPartOf: { "@id": `${BASE_URL}/#website` },
            },
            {
                "@type": "ItemList",
                "@id": `${canonical}#itemlist`,
                numberOfItems: destinationItems.length,
                itemListElement: destinationItems.map((d, idx) => ({
                    "@type": "ListItem",
                    position: idx + 1,
                    name: d.name,
                    url: localizedUrl(`/destinations/${d.slug}`, locale),
                })),
            },
            {
                "@type": "BreadcrumbList",
                "@id": `${canonical}#breadcrumb`,
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: localizedUrl("/", locale) },
                    { "@type": "ListItem", position: 2, name: "Destinations", item: canonical },
                ],
            },
        ],
    };

    return (
        <I18nProvider dictionary={dict}>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            <MainLayout>
                <DestinationsContent />
            </MainLayout>
        </I18nProvider>
    );
}
