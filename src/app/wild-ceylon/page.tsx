import { BASE_URL, withLocalizedCanonical } from "@/utils/seo-i18n";
import MainLayout from "@/components/layout/MainLayout";
import WildCeylonContent from "./WildCeylonContent";
import { Metadata } from "next";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";

const baseMetadata: Metadata = {
    title: "Wild Ceylon Tour | Luxury Sri Lanka Wilderness & Wildlife | Nilathra Collection",
    description: "Explore the wild side of Sri Lanka on our 10-night/11-day luxury tour. From Sigiriya and hot air ballooning to leopards in Yala and a secluded beach villa.",
    alternates: {
        canonical: "https://www.nilathra.com/wild-ceylon",
    },
    openGraph: {
        title: "Wild Ceylon Tour | Luxury Sri Lanka Wilderness & Wildlife | Nilathra Collection",
        description: "Explore the wild side of Sri Lanka on our 10-night/11-day luxury tour. From Sigiriya and hot air ballooning to leopards in Yala and a secluded beach villa.",
        url: "https://www.nilathra.com/wild-ceylon",
        siteName: "Nilathra Collection",
        images: [
            {
                url: "https://images.unsplash.com/photo-1544644181-1484b3fdfc62?q=80",
                width: 1200,
                height: 630,
                alt: "Wild Ceylon Safari Tour",
            },
        ],
        type: "website",
    },
    twitter: {
        card: "summary_large_image",
        title: "Wild Ceylon Tour | Luxury Sri Lanka Wilderness & Wildlife | Nilathra Collection",
        description: "Explore the wild side of Sri Lanka on our 10-night/11-day luxury tour with Nilathra Collection.",
        images: ["https://images.unsplash.com/photo-1544644181-1484b3fdfc62?q=80"],
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/wild-ceylon", baseMetadata);
}

export default async function WildCeylonPage() {
    const headersList = await headers();
    const locale = headersList.get('x-locale') || 'en';
    const dict = await getDictionary(locale);

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "TouristTrip",
                "@id": `${BASE_URL}/wild-ceylon#trip`,
                name: "Wild Ceylon — 10-Night Luxury Wildlife & Safari Expedition in Sri Lanka",
                description:
                    "10-night / 11-day private luxury Sri Lanka wilderness itinerary combining Sigiriya, sunrise hot air ballooning, Yala leopard safaris with specialist naturalists, and a secluded coastal villa.",
                url: `${BASE_URL}/wild-ceylon`,
                provider: { "@id": `${BASE_URL}/#organization` },
                touristType: ["Luxury Wildlife Travelers", "Private Safari Families", "Photographers"],
                itinerary: {
                    "@type": "ItemList",
                    itemListElement: [
                        { "@type": "ListItem", position: 1, name: "Sigiriya & Cultural Triangle" },
                        { "@type": "ListItem", position: 2, name: "Minneriya Elephant Gathering" },
                        { "@type": "ListItem", position: 3, name: "Yala National Park Leopard Safari" },
                        { "@type": "ListItem", position: 4, name: "Southern Coast Private Beach Villa" },
                    ],
                },
            },
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
                    { "@type": "ListItem", position: 2, name: "Wild Ceylon Safari", item: `${BASE_URL}/wild-ceylon` },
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
                <WildCeylonContent />
            </MainLayout>
        </I18nProvider>
    );
}
