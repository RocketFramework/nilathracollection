import MainLayout from "@/components/layout/MainLayout";
import React from "react";
import DestinationClient from "./DestinationClient";
import { Metadata } from "next";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";
import {
    BASE_URL,
    getRequestLocale,
    languageAlternates,
    localizedUrl,
    ogLocale,
    SupportedLocale,
} from "@/utils/seo-i18n";

interface DestinationSeoEntry {
    name: string;
    heroImage: string;
    lat: number;
    lng: number;
    touristTypes: string[];
    copy: Record<SupportedLocale, { title: string; description: string }>;
}

const DESTINATION_SEO: Record<string, DestinationSeoEntry> = {
    sigiriya: {
        name: "Sigiriya & Cultural Triangle",
        heroImage: "/images/sigiriya_rock.avif",
        lat: 7.957,
        lng: 80.7603,
        touristTypes: ["Luxury Heritage Travelers", "Private Aviation Guests", "Cultural Connoisseurs"],
        copy: {
            en: {
                title: "Sigiriya Luxury Travel & Private Rock Fortress Tours",
                description:
                    "Rising 200m above the jungle, Sigiriya is Sri Lanka's ancient palace-fortress. Experience sunrise hot air ballooning, private archaeological guides, and 5-star forest sanctuaries.",
            },
            de: {
                title: "Sigiriya Luxusreise & Private Felsenfestung-Touren Sri Lanka",
                description:
                    "Erleben Sie Sigiriyas legendäre Felsenfestung bei privaten Führungen, Heißluftballonfahrten zum Sonnenaufgang und exklusiven Boutique-Resorts im Kulturdreieck.",
            },
            fr: {
                title: "Sigiriya Voyage de Luxe & Visite Privée au Sri Lanka",
                description:
                    "Découvrez la forteresse royale de Sigiriya avec guide archéologue privé, vol en montgolfière à l'aube et sanctuaires 5 étoiles au cœur du Triangle Culturel.",
            },
        },
    },
    galle: {
        name: "Galle Fort & South Coast",
        heroImage: "/images/galle_fort.avif",
        lat: 6.0267,
        lng: 80.217,
        touristTypes: ["Honeymooners", "Private Villa Guests", "Heritage & Gastronomy Travelers"],
        copy: {
            en: {
                title: "Galle Fort Luxury Villas & South Coast Private Tours",
                description:
                    "Discover UNESCO-listed Galle Fort with private Dutch-era manor buyouts, bespoke southern coast villas, and curated culinary walks with Nilathra Collection.",
            },
            de: {
                title: "Galle Fort Luxusvillen & Südküste Privatreisen Sri Lanka",
                description:
                    "Entdecken Sie das UNESCO-Weltkulturerbe Galle Fort, historische Kolonialvillen an der Südküste und maßgeschneiderte Gourmet-Erlebnisse.",
            },
            fr: {
                title: "Galle Fort Villas de Luxe & Côte Sud du Sri Lanka",
                description:
                    "Explorez le fort hollandais de Galle classé à l'UNESCO, ses demeures coloniales privatisées et les plages exclusives de la côte sud.",
            },
        },
    },
    yala: {
        name: "Yala Wildlife Sanctuary",
        heroImage: "/images/yala_hero.avif",
        lat: 6.3728,
        lng: 81.5169,
        touristTypes: ["Luxury Safari Travelers", "Wildlife Photographers", "UHNW Families"],
        copy: {
            en: {
                title: "Yala Luxury Leopard Safaris & Private Tented Lodges",
                description:
                    "Track Sri Lankan leopards and wild elephants in Yala National Park with senior wildlife naturalists, private 4x4 safari vehicles, and ultra-luxury tented camps.",
            },
            de: {
                title: "Yala Luxus-Safari & Private Leoparden-Expeditionen Sri Lanka",
                description:
                    "Beobachten Sie Leoparden und Elefanten im Yala-Nationalpark mit erfahrenen Naturforschern, privatem 4x4-Safari-Jeep und 5-Sterne-Tented-Camps.",
            },
            fr: {
                title: "Safari de Luxe à Yala & Lodges Privés au Sri Lanka",
                description:
                    "Partez sur la piste des léopards et éléphants du parc national de Yala en 4x4 privé avec naturaliste expert et campements de grand luxe.",
            },
        },
    },
    kandy: {
        name: "Kandy Sacred Kingdom",
        heroImage: "/images/kandy_real.avif",
        lat: 7.2906,
        lng: 80.6337,
        touristTypes: ["Cultural Heritage Travelers", "Boutique Luxury Guests"],
        copy: {
            en: {
                title: "Kandy Luxury Heritage Tours & Temple of the Tooth",
                description:
                    "Explore Kandy, the sacred hill capital of Sri Lanka — private Temple of the Tooth visits, royal botanical gardens, and serene highland sanctuary estates.",
            },
            de: {
                title: "Kandy Luxus-Kulturreisen & Zahntempel Sri Lanka",
                description:
                    "Erkunden Sie Kandy, das kulturelle Herz Sri Lankas, mit privaten Besuchen des Zahntempels, königlichen Gärten und ruhigen Boutique-Anwesen.",
            },
            fr: {
                title: "Kandy Séjour de Luxe & Temple de la Dent au Sri Lanka",
                description:
                    "Découvrez Kandy, capitale royale et spirituelle du Sri Lanka : accès privilégié au Temple de la Dent, jardins royaux et retraites boutique.",
            },
        },
    },
    colombo: {
        name: "Colombo Sovereign Capital",
        heroImage: "/images/colombo_morning_drone.avif",
        lat: 6.9271,
        lng: 79.8612,
        touristTypes: ["VIP Aviation Arrivals", "Fine Dining Travelers", "Executive Delegations"],
        copy: {
            en: {
                title: "Colombo VIP Arrivals, Fine Dining & Luxury Stays",
                description:
                    "Begin or conclude your Sri Lanka journey in Colombo with fast-track VIP tarmac airport arrival, colonial architecture walks, and Asia's finest contemporary dining.",
            },
            de: {
                title: "Colombo VIP-Empfang, Fine Dining & Luxushotels Sri Lanka",
                description:
                    "Starten Sie Ihre Sri-Lanka-Reise in Colombo mit VIP-Fast-Track am Flughafen, Kolonialarchitektur und erstklassiger Spitzengastronomie.",
            },
            fr: {
                title: "Colombo Accueil VIP, Gastronomie & Hôtels de Luxe",
                description:
                    "Vivez Colombo dans l'excellence : accueil VIP sur tarmac, architecture coloniale, galeries d'art privées et grandes tables contemporaines.",
            },
        },
    },
    ella: {
        name: "Ella & Central Highlands",
        heroImage: "/images/ella_hero.avif",
        lat: 6.8667,
        lng: 81.0466,
        touristTypes: ["Wellness & Nature Travelers", "Scenic Luxury Couples"],
        copy: {
            en: {
                title: "Ella Luxury Cloud Forest Retreats & Highland Journeys",
                description:
                    "Perched amidst emerald peaks, Ella offers private cliffside suites, misty tea plantation walks, Nine Arch Bridge views, and serene highland luxury.",
            },
            de: {
                title: "Ella Luxus-Retreats & Hochland-Privatreisen Sri Lanka",
                description:
                    "Genießen Sie Ellas Nebelwälder, private Teeplantagen-Wanderungen, Ausblicke auf die Nine Arch Bridge und exklusive Bergresorts.",
            },
            fr: {
                title: "Ella Retraites de Luxe & Hauts Plateaux du Sri Lanka",
                description:
                    "Perché au cœur des montagnes émeraude, Ella dévoile ses suites panoramiques, plantations de thé privées et balades hors des sentiers battus.",
            },
        },
    },
    "weligama-mirissa": {
        name: "Weligama & Mirissa",
        heroImage: "/images/tangalle.avif",
        lat: 5.975,
        lng: 80.4297,
        touristTypes: ["Private Yacht Charter Guests", "Oceanfront Villa Families", "Blue Whale Expeditions"],
        copy: {
            en: {
                title: "Weligama & Mirissa Private Yachts & Luxury Beach Villas",
                description:
                    "Pair private blue-whale yacht charters in Mirissa with cliffside luxury resorts and golden surf beaches in Weligama on Sri Lanka's iconic southern coast.",
            },
            de: {
                title: "Weligama & Mirissa Privatyachten & Luxus-Strandvillen",
                description:
                    "Kombinieren Sie private Blauwal-Yachtcharter ab Mirissa mit exklusiven Strandvillen und Boutique-Resorts in Weligama.",
            },
            fr: {
                title: "Weligama & Mirissa Yachts Privés & Villas en Bord de Mer",
                description:
                    "Associez croisières privées d'observation des baleines bleues à Mirissa et villas de grand luxe face à l'océan à Weligama.",
            },
        },
    },
    "nuwara-eliya": {
        name: "Nuwara Eliya & Ceylon Tea Country",
        heroImage: "/images/nuwara_eliya.avif",
        lat: 6.9497,
        lng: 80.7891,
        touristTypes: ["Tea Estate Buyout Guests", "GCC & European Families", "Relais & Châteaux Enthusiasts"],
        copy: {
            en: {
                title: "Nuwara Eliya & Hatton Luxury Tea Bungalow Stays",
                description:
                    "Escape to Sri Lanka's cool misty tea hills with private colonial planter bungalow buyouts, helicopter transfers, and bespoke Ceylon tea tastings.",
            },
            de: {
                title: "Nuwara Eliya & Hatton Luxus-Teebungalows Sri Lanka",
                description:
                    "Entfliehen Sie ins kühle Teehochland Sri Lankas mit privaten Kolonial-Teebungalows, Helikopter-Transfers und exklusiven Ceylon-Teeverkostungen.",
            },
            fr: {
                title: "Nuwara Eliya & Hatton Demeures de Thé de Luxe au Sri Lanka",
                description:
                    "Évadez-vous dans les collines de thé de Ceylan : privatisation de bungalows coloniaux, transferts en hélicoptère et dégustations exclusives.",
            },
        },
    },
    trincomalee: {
        name: "Trincomalee East Coast",
        heroImage: "/images/trincomalee_hero.avif",
        lat: 8.5874,
        lng: 81.2152,
        touristTypes: ["Summer Sun Luxury Travelers", "Diving & Marine Sanctuary Guests"],
        copy: {
            en: {
                title: "Trincomalee Luxury Beach Escapes & East Coast Sanctuaries",
                description:
                    "Ideal from May to September, Trincomalee offers unspoiled white-sand bays, Pigeon Island snorkeling, sacred coastal temples, and tranquil luxury resorts.",
            },
            de: {
                title: "Trincomalee Luxus-Strandurlaub & Ostküste Sri Lanka",
                description:
                    "Perfekt von Mai bis September: unberührte Sandstrände in Trincomalee, Schnorcheln bei Pigeon Island und ruhige Luxusresorts an der Ostküste.",
            },
            fr: {
                title: "Trincomalee Séjours Balnéaires de Luxe sur la Côte Est",
                description:
                    "Idéal de mai à septembre : baies de sable blanc préservées, récifs de Pigeon Island, temples côtiers et retraites exclusives sur la côte est.",
            },
        },
    },
};

export async function generateStaticParams() {
    return Object.keys(DESTINATION_SEO).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
    const { slug } = await params;
    const entry = DESTINATION_SEO[slug] || DESTINATION_SEO.sigiriya;
    const locale = await getRequestLocale();
    const localized = entry.copy[locale] || entry.copy.en;
    const relPath = `/destinations/${slug}`;
    const canonical = localizedUrl(relPath, locale);
    const absoluteImage = `${BASE_URL}${entry.heroImage}`;

    return {
        title: localized.title,
        description: localized.description,
        alternates: {
            canonical,
            languages: languageAlternates(relPath),
        },
        openGraph: {
            title: `${localized.title} | Nilathra Collection`,
            description: localized.description,
            url: canonical,
            siteName: "Nilathra Collection",
            locale: ogLocale(locale),
            type: "website",
            images: [
                {
                    url: absoluteImage,
                    width: 1200,
                    height: 630,
                    alt: `${entry.name} — Nilathra Collection Luxury Travel Sri Lanka`,
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: `${localized.title} | Nilathra Collection`,
            description: localized.description,
            images: [absoluteImage],
        },
    };
}

export default async function DestinationPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const headersList = await headers();
    const locale = (headersList.get("x-locale") || "en") as SupportedLocale;
    const dict = await getDictionary(locale);
    const entry = DESTINATION_SEO[slug] || DESTINATION_SEO.sigiriya;
    const localized = entry.copy[locale] || entry.copy.en;
    const canonical = localizedUrl(`/destinations/${slug}`, locale);

    const jsonLd = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "TouristDestination",
                "@id": `${canonical}#destination`,
                name: entry.name,
                description: localized.description,
                url: canonical,
                image: `${BASE_URL}${entry.heroImage}`,
                touristType: entry.touristTypes,
                geo: {
                    "@type": "GeoCoordinates",
                    latitude: entry.lat,
                    longitude: entry.lng,
                },
                containedInPlace: {
                    "@type": "Country",
                    name: "Sri Lanka",
                },
            },
            {
                "@type": "BreadcrumbList",
                "@id": `${canonical}#breadcrumb`,
                itemListElement: [
                    { "@type": "ListItem", position: 1, name: "Home", item: localizedUrl("/", locale) },
                    { "@type": "ListItem", position: 2, name: "Destinations", item: localizedUrl("/destinations", locale) },
                    { "@type": "ListItem", position: 3, name: entry.name, item: canonical },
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
                <DestinationClient slug={slug} />
            </MainLayout>
        </I18nProvider>
    );
}
