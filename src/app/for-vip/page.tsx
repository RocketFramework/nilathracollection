import { BASE_URL, localizedUrl, SupportedLocale, withLocalizedCanonical } from "@/utils/seo-i18n";
import VIPContent from "./VIPContent";
import { Metadata } from "next";
import MainLayout from "@/components/layout/MainLayout";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";

const baseMetadata: Metadata = {
    title: "VIP Experiences & Luxury Travel Sri Lanka | Nilathra Collection",
    description: "Discover curated VIP travel experiences in Sri Lanka. Tailor-made ultra-luxury itineraries, private aviation, elite wellness, and exclusive villa retreats.",
    alternates: {
        canonical: "https://www.nilathra.com/for-vip",
    },
    openGraph: {
        title: "VIP Experiences & Luxury Travel Sri Lanka | Nilathra Collection",
        description: "Discover curated VIP travel experiences in Sri Lanka. Tailor-made ultra-luxury itineraries, private aviation, elite wellness, and exclusive villa retreats.",
        url: "https://www.nilathra.com/for-vip",
        siteName: "Nilathra Collection",
        type: "website",
        images: [
            {
                url: "https://www.nilathra.com/images/plans/ultra-vip.avif",
                width: 1200,
                height: 630,
                alt: "Ultra-VIP & Private Aviation Travel in Sri Lanka — Nilathra Collection",
            },
        ],
    },
    twitter: {
        card: "summary_large_image",
        title: "VIP Experiences & Luxury Travel Sri Lanka | Nilathra Collection",
        description: "Tailor-made ultra-luxury itineraries, private aviation, sovereign estate buyouts, and 24/7 VIP concierge in Sri Lanka.",
        images: ["https://www.nilathra.com/images/plans/ultra-vip.avif"],
    },
};

export async function generateMetadata(): Promise<Metadata> {
    return withLocalizedCanonical("/for-vip", baseMetadata);
}

export default async function VIPPage() {
    const headersList = await headers();
    const locale = (headersList.get('x-locale') || 'en') as SupportedLocale;
    const dict = await getDictionary(locale);
    const canonical = localizedUrl("/for-vip", locale);

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "Service",
                "@id": `${canonical}#service`,
                name: "Ultra-VIP & UHNW Concierge Travel in Sri Lanka",
                serviceType: "Ultra-Luxury Private Destination Management & VIP Concierge",
                url: canonical,
                provider: { "@id": `${BASE_URL}/#organization` },
                areaServed: [{ "@type": "Country", name: "Sri Lanka" }, { "@type": "Country", name: "Maldives" }],
                description:
                    "Sovereign estate & tea bungalow buyouts, tarmac private jet clearance, private helicopter charters, B6/B7 armored ground transport, NDA privacy protocols, and 24/7 direct director stewardship.",
            },
            {
                "@type": "FAQPage",
                "@id": `${canonical}#faq`,
                mainEntity: [
                    {
                        "@type": "Question",
                        name: "Does Nilathra Collection offer NDA-protected VIP travel and private jet tarmac clearance in Sri Lanka?",
                        acceptedAnswer: {
                            "@type": "Answer",
                            text: "Yes. Every Ultra-VIP itinerary operates under strict Non-Disclosure Agreements with direct private-jet tarmac clearance at Bandaranaike International Airport (CMB), optional armored ground transfers, and full private villa or tea estate buyouts.",
                        },
                    },
                    {
                        "@type": "Question",
                        name: "Can Nilathra Collection arrange private helicopter transfers across Sri Lanka?",
                        acceptedAnswer: {
                            "@type": "Answer",
                            text: "Yes. We arrange private twin-engine helicopter transfers linking Colombo, Hatton tea estates, Sigiriya, Yala, and the southern coast exclusively through certified aviation partners.",
                        },
                    },
                ],
            },
            {
                "@type": "BreadcrumbList",
                "@id": `${canonical}#breadcrumb`,
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: localizedUrl("/", locale) },
                    { "@type": "ListItem", position: 2, name: "For VIP Travelers", item: canonical },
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
                <main className="min-h-screen bg-neutral-900 text-white selection:bg-brand-gold selection:text-black">
                    <VIPContent />
                </main>
            </MainLayout>
        </I18nProvider>
    );
}
