import { BASE_URL, withLocalizedCanonical } from "@/utils/seo-i18n";
import MainLayout from "@/components/layout/MainLayout";
import ImperialHelicopterContent from "./ImperialHelicopterContent";
import { Metadata } from "next";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";

const baseMetadata: Metadata = {
    title: "Imperial Helicopter Tour | Luxury Sri Lanka Itinerary | Nilathra Collection",
    description: "Experience Sri Lanka from above with our exclusive 5-night/6-day Imperial Helicopter Tour. Travel seamlessly between Colombo, Kandy, Tea Country, and Weligama.",
    alternates: {
        canonical: "https://www.nilathra.com/imperial-helicopter",
    },
    openGraph: {
        title: "Imperial Helicopter Tour | Luxury Sri Lanka Itinerary | Nilathra Collection",
        description: "Experience Sri Lanka from above with our exclusive 5-night/6-day Imperial Helicopter Tour. Travel seamlessly between Colombo, Kandy, Tea Country, and Weligama.",
        url: "https://www.nilathra.com/imperial-helicopter",
        siteName: "Nilathra Collection",
        images: [
            {
                url: "https://images.unsplash.com/photo-1580915411954-282cb1b0d780?q=80",
                width: 1200,
                height: 630,
                alt: "Imperial Helicopter Tour in Sri Lanka",
            },
        ],
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "Imperial Helicopter Tour | Luxury Sri Lanka Itinerary | Nilathra Collection",
        description: "Experience Sri Lanka from above with our exclusive 5-night/6-day Imperial Helicopter Tour with Nilathra Collection.",
        images: ["https://images.unsplash.com/photo-1580915411954-282cb1b0d780?q=80"],
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/imperial-helicopter", baseMetadata);
}

export default async function ImperialHelicopterPage() {
    const headersList = await headers();
    const locale = headersList.get('x-locale') || 'en';
    const dict = await getDictionary(locale);

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "TouristTrip",
                "@id": `${BASE_URL}/imperial-helicopter#trip`,
                name: "Imperial Helicopter Tour — 5-Night Private Aviation Journey in Sri Lanka",
                description:
                    "Exclusive 5-night / 6-day private helicopter itinerary seamlessly linking Colombo, Kandy, Ceylon Tea Country, and Weligama with helipad-to-resort transfers.",
                url: `${BASE_URL}/imperial-helicopter`,
                provider: { "@id": `${BASE_URL}/#organization` },
                touristType: ["Private Aviation Travelers", "UHNW Families", "VIP Delegations"],
                itinerary: {
                    "@type": "ItemList",
                    itemListElement: [
                        { "@type": "ListItem", position: 1, name: "Colombo VIP Tarmac Arrival" },
                        { "@type": "ListItem", position: 2, name: "Kandy Sacred Kingdom by Helicopter" },
                        { "@type": "ListItem", position: 3, name: "Ceylon Tea Country Estate Helipad Landing" },
                        { "@type": "ListItem", position: 4, name: "Weligama Southern Coast Luxury Sanctuary" },
                    ],
                },
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
                    { "@type": "ListItem", position: 2, name: "Imperial Helicopter Tour", item: `${BASE_URL}/imperial-helicopter` },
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
                <ImperialHelicopterContent />
            </MainLayout>
        </I18nProvider>
    );
}
