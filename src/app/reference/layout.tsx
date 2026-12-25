import type { Metadata } from "next";
import { BASE_URL } from "@/utils/seo-i18n";

export const metadata: Metadata = {
    title: "Sri Lanka Travel Reference, Visa (ETA) & Safety Guide",
    description:
        "Essential pre-arrival reference for luxury travelers to Sri Lanka: official ETA visa portal, customs & immigration tips, health guidance, and 24/7 Nilathra concierge support.",
    alternates: {
        canonical: `${BASE_URL}/reference`,
    },
    openGraph: {
        title: "Sri Lanka Travel Reference & Visa (ETA) Guide | Nilathra Collection",
        description:
            "Official Sri Lanka ETA visa links, entry guidance, travel safety, and concierge resources curated by Nilathra Collection.",
        url: `${BASE_URL}/reference`,
        siteName: "Nilathra Collection",
        locale: "en_US",
        type: "website",
        images: [
            {
                url: `${BASE_URL}/images/luxury_resort_sunset.avif`,
                width: 1200,
                height: 630,
                alt: "Sri Lanka Travel Reference — Nilathra Collection",
            },
        ],
    },
    twitter: {
        card: "summary_large_image",
        title: "Sri Lanka Travel Reference & Visa (ETA) Guide | Nilathra Collection",
        description:
            "Official Sri Lanka ETA visa links, entry guidance, travel safety, and concierge resources curated by Nilathra Collection.",
        images: [`${BASE_URL}/images/luxury_resort_sunset.avif`],
    },
};

export default function ReferenceLayout({ children }: { children: React.ReactNode }) {
    const jsonLd = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            { "@type": "ListItem", position: 1, name: "Home", item: BASE_URL },
            { "@type": "ListItem", position: 2, name: "Travel Reference", item: `${BASE_URL}/reference` },
        ],
    };

    return (
        <>
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />
            {children}
        </>
    );
}
