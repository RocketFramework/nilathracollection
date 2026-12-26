import { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActivityService } from "@/services/activity.service";
import { ActivityDetailDTO } from "@/dtos/activity.dto";
import ActivityDetailClient from "./ActivityDetailClient";
import { BASE_URL } from "@/utils/seo-i18n";

export const dynamicParams = true;
export const revalidate = 300;

interface Props {
    params: Promise<{ slug: string }>;
}

function toAbsoluteImageUrl(img: string): string {
    return img.startsWith("http") ? img : `${BASE_URL}${img.startsWith("/") ? "" : "/"}${img}`;
}

function buildMetaDescription(activity: ActivityDetailDTO): string {
    if (activity.seo_description && activity.seo_description.trim()) {
        return activity.seo_description.trim();
    }
    const parts: string[] = [];
    if (activity.description) {
        parts.push(activity.description.trim());
    }
    if (activity.rough_cost_per_person) {
        parts.push(`Rough cost: ${activity.rough_cost_per_person}.`);
    }
    if (activity.best_time_of_year) {
        parts.push(`Best time: ${activity.best_time_of_year.slice(0, 80)}.`);
    }
    const combined = parts.join(" ");
    return combined.length > 160 ? `${combined.slice(0, 157)}...` : combined;
}

export async function generateStaticParams() {
    const activities = await ActivityService.getAllActivities();
    return activities.map((activity) => ({ slug: activity.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const { slug } = await params;
    const activity = await ActivityService.getActivityBySlug(slug);

    if (!activity) {
        return {
            title: { absolute: "Activity Not Found | Nilathra Collection" },
            robots: { index: false, follow: false },
        };
    }

    const canonicalUrl = `${BASE_URL}/activities/${activity.slug}`;
    const title =
        activity.seo_title?.trim() ||
        `${activity.activity_name} in ${activity.location_name}, Sri Lanka | Nilathra Collection`;
    const description = buildMetaDescription(activity);
    const heroImage = activity.images[0]
        ? toAbsoluteImageUrl(activity.images[0])
        : `${BASE_URL}/images/ceylon_tea_trails_mansion_suv.webp`;

    const keywords = [
        activity.activity_name,
        `${activity.activity_name} Sri Lanka`,
        `${activity.activity_name} ${activity.location_name}`,
        `${activity.activity_name} cost`,
        `best time for ${activity.activity_name}`,
        activity.category,
        activity.location_name,
        activity.district,
        "Sri Lanka luxury experiences",
        "Nilathra Collection",
    ].filter(Boolean);

    return {
        title: { absolute: title },
        description,
        keywords,
        robots: {
            index: true,
            follow: true,
            googleBot: {
                index: true,
                follow: true,
                "max-image-preview": "large",
                "max-snippet": -1,
                "max-video-preview": -1,
            },
        },
        alternates: {
            canonical: canonicalUrl,
        },
        openGraph: {
            title,
            description,
            url: canonicalUrl,
            siteName: "Nilathra Collection",
            locale: "en_US",
            type: "article",
            images: [
                {
                    url: heroImage,
                    width: 1200,
                    height: 630,
                    alt: `${activity.activity_name} in ${activity.location_name}, Sri Lanka`,
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: [heroImage],
        },
    };
}

function buildStructuredData(activity: ActivityDetailDTO) {
    const canonicalUrl = `${BASE_URL}/activities/${activity.slug}`;
    const absoluteImages = activity.images.map(toAbsoluteImageUrl);

    const touristTypes: string[] = [activity.category];
    if (activity.suitable_for_children) touristTypes.push("Families with Children");
    if (activity.suitable_for_elderly) touristTypes.push("Senior Travelers");
    if (activity.suitable_for_teams) touristTypes.push("Corporate Teams & Groups");

    const attractionSchema: Record<string, any> = {
        "@context": "https://schema.org",
        "@type": "TouristAttraction",
        name: activity.activity_name,
        description: activity.detailed_description || activity.description,
        url: canonicalUrl,
        touristType: touristTypes,
        address: {
            "@type": "PostalAddress",
            addressLocality: activity.location_name,
            addressRegion: activity.district || undefined,
            addressCountry: "LK",
        },
    };

    if (absoluteImages.length > 0) {
        attractionSchema.image = absoluteImages;
    }

    if (activity.lat !== null && activity.lng !== null) {
        attractionSchema.geo = {
            "@type": "GeoCoordinates",
            latitude: activity.lat,
            longitude: activity.lng,
        };
    }

    const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
            {
                "@type": "ListItem",
                position: 1,
                name: "Home",
                item: BASE_URL,
            },
            {
                "@type": "ListItem",
                position: 2,
                name: "Custom Plan & Activities",
                item: `${BASE_URL}/custom-plan`,
            },
            {
                "@type": "ListItem",
                position: 3,
                name: activity.activity_name,
                item: canonicalUrl,
            },
        ],
    };

    const faqEntities: Array<{
        "@type": string;
        name: string;
        acceptedAnswer: { "@type": string; text: string };
    }> = [];

    if (activity.who_can_experience) {
        faqEntities.push({
            "@type": "Question",
            name: `Who can experience ${activity.activity_name} in ${activity.location_name}?`,
            acceptedAnswer: {
                "@type": "Answer",
                text: activity.who_can_experience,
            },
        });
    }

    if (activity.rough_cost_per_person) {
        const costAnswer = activity.cost_notes
            ? `${activity.rough_cost_per_person}. ${activity.cost_notes}`
            : `The rough cost for ${activity.activity_name} is ${activity.rough_cost_per_person}.`;
        faqEntities.push({
            "@type": "Question",
            name: `How much does ${activity.activity_name} cost per person?`,
            acceptedAnswer: {
                "@type": "Answer",
                text: costAnswer,
            },
        });
    }

    if (activity.best_time_of_year) {
        faqEntities.push({
            "@type": "Question",
            name: `When is the best time of the year to do ${activity.activity_name}?`,
            acceptedAnswer: {
                "@type": "Answer",
                text: activity.best_time_of_year,
            },
        });
    }

    const schemas: Record<string, any>[] = [attractionSchema, breadcrumbSchema];
    if (faqEntities.length > 0) {
        schemas.push({
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqEntities,
        });
    }

    return schemas;
}

export default async function ActivityDetailPage({ params }: Props) {
    const { slug } = await params;
    const activity = await ActivityService.getActivityBySlug(slug);

    if (!activity) {
        notFound();
    }

    const relatedActivities = await ActivityService.getRelatedActivities(activity, 3);
    const schemas = buildStructuredData(activity);

    return (
        <>
            {schemas.map((schema, index) => (
                <script
                    key={index}
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
                />
            ))}
            <ActivityDetailClient
                activity={activity}
                relatedActivities={relatedActivities}
            />
        </>
    );
}
