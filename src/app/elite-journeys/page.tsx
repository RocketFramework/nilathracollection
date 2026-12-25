import { BASE_URL, withLocalizedCanonical } from "@/utils/seo-i18n";
import MainLayout from "@/components/layout/MainLayout";
import EliteJourneysContent from "./EliteJourneysContent";
import { Metadata } from "next";

const baseMetadata: Metadata = {
    title: "Elite Journeys | Luxury Sri Lanka Itinerary | Nilathra Collection",
    description: "Discover our signature 7-night/8-day luxury Sri Lanka itinerary. Experience Colombo, the Cultural Triangle, Kandy, Nuwara Eliya, and Galle Fort in absolute comfort.",
    alternates: {
        canonical: "https://www.nilathra.com/elite-journeys",
    },
    openGraph: {
        title: "Elite Journeys | Luxury Sri Lanka Itinerary | Nilathra Collection",
        description: "Discover our signature 7-night/8-day luxury Sri Lanka itinerary. Experience Colombo, the Cultural Triangle, Kandy, Nuwara Eliya, and Galle Fort in absolute comfort.",
        url: "https://www.nilathra.com/elite-journeys",
        siteName: "Nilathra Collection",
        images: [
            {
                url: "https://images.unsplash.com/photo-1583037189850-1921be2077e6",
                width: 1200,
                height: 630,
                alt: "Elite Journeys Sri Lanka Itinerary",
            },
        ],
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "Elite Journeys | Luxury Sri Lanka Itinerary | Nilathra Collection",
        description: "Discover our signature 7-night/8-day luxury Sri Lanka itinerary with Nilathra Collection.",
        images: ["https://images.unsplash.com/photo-1583037189850-1921be2077e6"],
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/elite-journeys", baseMetadata);
}

export default function EliteJourneysPage() {
    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "TouristTrip",
                "@id": `${BASE_URL}/elite-journeys#trip`,
                name: "Elite Journeys — 7-Night Signature Luxury Sri Lanka Itinerary",
                description:
                    "Signature 7-night / 8-day private luxury Sri Lanka itinerary through Colombo, the Cultural Triangle, Kandy, Nuwara Eliya tea estates, and Galle Fort.",
                url: `${BASE_URL}/elite-journeys`,
                provider: { "@id": `${BASE_URL}/#organization` },
                touristType: ["Luxury Couples", "Discerning Families", "Boutique Heritage Travelers"],
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
                    { "@type": "ListItem", position: 2, name: "Elite Journeys", item: `${BASE_URL}/elite-journeys` },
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
            <MainLayout>
                <EliteJourneysContent />
            </MainLayout>
        </>
    );
}
