import type { Metadata } from "next";
import { headers } from "next/headers";

export type SupportedLocale = "en" | "de" | "fr";

export const BASE_URL = "https://www.nilathra.com";

export async function getRequestLocale(): Promise<SupportedLocale> {
    const h = await headers();
    const raw = (h.get("x-locale") || "en").toLowerCase();
    if (raw === "de" || raw === "fr") return raw;
    return "en";
}

export function localizedUrl(path: string, locale: SupportedLocale): string {
    if (path === "/" || path === "") {
        return locale === "en" ? BASE_URL : `${BASE_URL}/${locale}`;
    }
    const clean = path.startsWith("/") ? path : `/${path}`;
    return locale === "en" ? `${BASE_URL}${clean}` : `${BASE_URL}/${locale}${clean}`;
}

export function ogLocale(locale: SupportedLocale): string {
    if (locale === "de") return "de_DE";
    if (locale === "fr") return "fr_FR";
    return "en_US";
}

export function languageAlternates(path: string) {
    if (path === "/" || path === "") {
        return {
            "x-default": BASE_URL,
            en: BASE_URL,
            de: `${BASE_URL}/de`,
            fr: `${BASE_URL}/fr`,
        };
    }
    const clean = path.startsWith("/") ? path : `/${path}`;
    return {
        "x-default": `${BASE_URL}${clean}`,
        en: `${BASE_URL}${clean}`,
        de: `${BASE_URL}/de${clean}`,
        fr: `${BASE_URL}/fr${clean}`,
    };
}

const ENGLISH_ONLY_PREFIXES = [
    "/about",
    "/activities",
    "/booking-conditions",
    "/careers",
    "/contact/thank-you",
    "/data-deletion",
    "/elite-journeys",
    "/imperial-helicopter",
    "/privacy",
    "/reference",
    "/terms",
    "/testimonials",
    "/wild-ceylon",
];

export function isEnglishOnlyPath(path: string): boolean {
    const clean = path.startsWith("/") ? path : `/${path}`;
    return ENGLISH_ONLY_PREFIXES.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
}

function normalizeBrandTitle(title: Metadata["title"]): Metadata["title"] {
    if (typeof title === "string" && /nilathra/i.test(title)) {
        return { absolute: title };
    }
    return title;
}

export async function withLocalizedCanonical(path: string, base: Metadata): Promise<Metadata> {
    const clean = path.startsWith("/") ? path : `/${path}`;
    const safeTitle = normalizeBrandTitle(base.title);

    // For English-only pages, always point canonical to the single English URL
    // so Google never flags /de/... or /fr/... as "Duplicate, Google chose different canonical than user".
    if (isEnglishOnlyPath(clean)) {
        const canonical = `${BASE_URL}${clean}`;
        return {
            ...base,
            title: safeTitle,
            alternates: {
                ...base.alternates,
                canonical,
                languages: undefined,
            },
            openGraph: base.openGraph
                ? {
                      ...base.openGraph,
                      url: canonical,
                      locale: "en_US",
                  }
                : undefined,
        };
    }

    const locale = await getRequestLocale();
    const canonical = localizedUrl(clean, locale);
    return {
        ...base,
        title: safeTitle,
        alternates: {
            ...base.alternates,
            canonical,
            languages: languageAlternates(clean),
        },
        openGraph: base.openGraph
            ? {
                  ...base.openGraph,
                  url: canonical,
                  locale: ogLocale(locale),
              }
            : undefined,
    };
}

export const NILATHRA_SAME_AS = [
    "https://www.facebook.com/nilathracollection/",
    "https://www.instagram.com/nilathracollection/",
    "https://x.com/nilathraC",
    "https://www.linkedin.com/company/nilathra-travels/",
    "https://www.youtube.com/@nilathratravels",
    "https://tourist.com/vendor/89985?p=144356",
];

export const NILATHRA_ORGANIZATION_SCHEMA = {
    "@type": "TravelAgency",
    "@id": `${BASE_URL}/#organization`,
    name: "Nilathra Collection",
    legalName: "Nilathra Collection (Pvt) Ltd",
    url: BASE_URL,
    telephone: "+94777278282",
    priceRange: "$$$$$",
    logo: {
        "@type": "ImageObject",
        url: `${BASE_URL}/images/nilathra-logo.webp`,
    },
    identifier: [
        {
            "@type": "PropertyValue",
            name: "Sri Lanka Registrar General of Companies Registration No.",
            value: "PV 00367667",
        },
        {
            "@type": "PropertyValue",
            name: "Sri Lanka Tourism Development Authority (SLTDA) License No.",
            value: "SLTDA/SQA/PRO/TA/01274",
        },
    ],
    award: "Tourist.com Tourist Friendly 2026 Verified Partner",
    sameAs: NILATHRA_SAME_AS,
    address: {
        "@type": "PostalAddress",
        streetAddress: "2nd Floor, No, Lotus Tower, 275 Nawala Rd",
        addressLocality: "Sri Jayawardenepura Kotte",
        addressRegion: "Western Province",
        postalCode: "10250",
        addressCountry: "LK",
    },
};

export const NILATHRA_LEADERSHIP_PEOPLE = [
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#nirosh-li`,
        name: "Nirosh Li",
        jobTitle: "Managing Director & Chief Editorial Curator",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/nirosh-li-v2.webp`,
        sameAs: ["https://lk.linkedin.com/in/nirosh"],
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#saliya-vi`,
        name: "Saliya Vi",
        jobTitle: "Head of Marketing & Head of Maldives Office",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/saliya-vi-marketing-v2.webp`,
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#nimali-ra`,
        name: "Nimali Ra",
        jobTitle: "Head of Sales & Bespoke Itinerary Curation",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/nimali-ra-v2.webp`,
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#wajira-di`,
        name: "Wajira Di",
        jobTitle: "Chief Financial Officer",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/wajira-di-cfo-v2.webp`,
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#janaka-cha`,
        name: "Janaka Cha",
        jobTitle: "Manager Operations",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/janaka-cha-ops-v2.webp`,
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
    {
        "@type": "Person",
        "@id": `${BASE_URL}/about/leadership#mahasen-ka`,
        name: "Mahasen Ka",
        jobTitle: "Senior Manager Human Resource",
        url: `${BASE_URL}/about/leadership`,
        image: `${BASE_URL}/images/team/mahasen-ka.webp`,
        worksFor: { "@id": `${BASE_URL}/#organization` },
    },
];

/**
 * Resolves a blog post author string into a Named Person E-E-A-T schema object
 * linked to /about/leadership and the Nilathra Collection organization entity.
 */
export function resolveBlogAuthorSchema(authorName?: string | null) {
    const raw = String(authorName || "").trim();
    const lower = raw.toLowerCase();
    const matched = NILATHRA_LEADERSHIP_PEOPLE.find((p) =>
        lower.includes(p.name.toLowerCase().split(" ")[0])
    );
    if (matched) return matched;

    // Default editorial posts ("Nilathra Editorial", "Aria", etc.) to Chief Editorial Curator (Nirosh Li)
    return {
        ...NILATHRA_LEADERSHIP_PEOPLE[0],
        alternateName: raw || "Nilathra Editorial",
    };
}
